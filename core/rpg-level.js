/**
 * SubLite MapleStory-inspired Per-Language RPG Level & EXP Engine.
 *
 * Pure immersion rule: ONLY real video watching time grants EXP.
 *   1 minute watched = 10 EXP  (1 EXP every 6 seconds)
 *
 * Hardcore MapleStory × Real Language Fluency Milestones (exact):
 *   Lv.1 -> Lv.2   :    15 min  (     150 EXP)  — quick starter dopamine
 *   Lv.10  (一轉)  :     5 hrs  (   3,000 EXP)  — 語感見習生
 *   Lv.30  (二轉)  :    50 hrs  (  30,000 EXP)  — 字幕獵人
 *   Lv.70  (三轉)  :   300 hrs  ( 180,000 EXP)  — 雙語遊俠
 *   Lv.120 (四轉)  : 1,000 hrs  ( 600,000 EXP)  — 母語大法師
 *   Lv.200 (滿等)  : 2,500 hrs  (1,500,000 EXP) — 傳說冒險家 MAX
 */

export const MAX_LEVEL = 200;
export const EXP_PER_MINUTE = 10; // 1 EXP per 6 seconds of real playback

export const JOB_TIERS = [
  {
    tier: 0,
    minLevel: 1,
    rankLabel: '初心者',
    title: '新手初心者',
    badge: '🍁',
    color: '#68C894',
    accentBg: 'rgba(104, 200, 148, 0.16)',
    milestoneHours: 0,
  },
  {
    tier: 1,
    minLevel: 10,
    rankLabel: '一轉',
    title: '語感見習生',
    badge: '⚔️',
    color: '#62B6FF',
    accentBg: 'rgba(98, 182, 255, 0.16)',
    milestoneHours: 5,
  },
  {
    tier: 2,
    minLevel: 30,
    rankLabel: '二轉',
    title: '字幕獵人',
    badge: '🏹',
    color: '#B68CFF',
    accentBg: 'rgba(182, 140, 255, 0.16)',
    milestoneHours: 50,
  },
  {
    tier: 3,
    minLevel: 70,
    rankLabel: '三轉',
    title: '雙語遊俠',
    badge: '🔥',
    color: '#E9B44C',
    accentBg: 'rgba(233, 180, 76, 0.18)',
    milestoneHours: 300,
  },
  {
    tier: 4,
    minLevel: 120,
    rankLabel: '四轉',
    title: '母語大法師',
    badge: '👑',
    color: '#FF7B54',
    accentBg: 'rgba(255, 123, 84, 0.18)',
    milestoneHours: 1000,
  },
  {
    tier: 5,
    minLevel: 200,
    rankLabel: '滿等',
    title: '傳說冒險家',
    badge: '✨',
    color: '#FFE082',
    accentBg: 'rgba(255, 224, 130, 0.22)',
    milestoneHours: 2500,
  },
];

/**
 * Generates an exact, strictly monotonic integer array of per-level minute requirements
 * for `count` transitions summing strictly to `totalMinutes`, ramping linearly from `startMin` to `endMin`.
 */
function buildLinearRampMinutes(count, startMin, endMin, totalMinutes) {
  const arr = [];
  if (count <= 0) return arr;
  if (count === 1) return [totalMinutes];
  let sum = 0;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const val = Math.round(startMin + (endMin - startMin) * t);
    arr.push(val);
    sum += val;
  }
  // Distribute any tiny rounding residual cleanly from the middle outward without breaking monotonicity
  let diff = totalMinutes - sum;
  let cursor = Math.floor(count / 2);
  let step = 0;
  while (diff !== 0 && step < count * 4) {
    const idx = Math.max(0, Math.min(count - 1, cursor));
    if (diff > 0) {
      arr[idx] += 1;
      diff -= 1;
    } else if (arr[idx] > 1) {
      arr[idx] -= 1;
      diff += 1;
    }
    step++;
    cursor = (cursor + 1) % count;
  }
  return arr;
}

/**
 * Precomputed cumulative EXP required to reach each level (1-indexed: CUMULATIVE_EXP[1] = 0 ... CUMULATIVE_EXP[200] = 1,500,000).
 */
export const CUMULATIVE_EXP = (() => {
  const deltasMin = [
    15, // Lv.1 -> Lv.2: 15 min
    ...buildLinearRampMinutes(8, 20, 51, 285), // Lv.2 -> Lv.10: +285 min (total 300 min = 5h)
    ...buildLinearRampMinutes(20, 60, 210, 2700), // Lv.10 -> Lv.30: +2,700 min (total 3,000 min = 50h)
    ...buildLinearRampMinutes(40, 225, 525, 15000), // Lv.30 -> Lv.70: +15,000 min (total 18,000 min = 300h)
    ...buildLinearRampMinutes(50, 600, 1080, 42000), // Lv.70 -> Lv.120: +42,000 min (total 60,000 min = 1,000h)
    ...buildLinearRampMinutes(80, 1095, 1155, 90000), // Lv.120 -> Lv.200: +90,000 min (total 150,000 min = 2,500h)
  ];

  const table = new Array(MAX_LEVEL + 1).fill(0);
  table[1] = 0;
  for (let lv = 1; lv < MAX_LEVEL; lv++) {
    table[lv + 1] = table[lv] + deltasMin[lv - 1] * EXP_PER_MINUTE;
  }
  return table;
})();

function toSafeNonNegNumber(n) {
  const num = Number(n);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

export function secondsToExp(totalSec) {
  const s = toSafeNonNegNumber(totalSec);
  // 10 EXP per minute = 1 EXP per 6 seconds
  return Math.floor((s * EXP_PER_MINUTE) / 60);
}

export function getJobTierForLevel(level) {
  const raw = Number(level);
  const lv = Number.isFinite(raw) ? Math.max(1, Math.min(MAX_LEVEL, Math.floor(raw))) : 1;
  let current = JOB_TIERS[0];
  for (const job of JOB_TIERS) {
    if (lv >= job.minLevel) current = job;
  }
  return current;
}

export function getNextJobTierForLevel(level) {
  const raw = Number(level);
  const lv = Number.isFinite(raw) ? Math.max(1, Math.min(MAX_LEVEL, Math.floor(raw))) : 1;
  for (const job of JOB_TIERS) {
    if (job.minLevel > lv) return job;
  }
  return null;
}

/**
 * Computes the complete MapleStory-style character RPG profile for a single language
 * given its cumulative watched seconds.
 */
export function computeLanguageRpgProfile(totalSec) {
  const sec = Math.floor(toSafeNonNegNumber(totalSec));
  const totalExp = secondsToExp(sec);

  // Binary search highest level whose CUMULATIVE_EXP[lv] <= totalExp
  let lo = 1;
  let hi = MAX_LEVEL;
  let level = 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (CUMULATIVE_EXP[mid] <= totalExp) {
      level = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  const isMaxLevel = level >= MAX_LEVEL;
  const currentFloorExp = CUMULATIVE_EXP[level];
  const nextFloorExp = isMaxLevel ? CUMULATIVE_EXP[MAX_LEVEL] : CUMULATIVE_EXP[level + 1];
  const levelSpanExp = isMaxLevel ? 0 : Math.max(1, nextFloorExp - currentFloorExp);
  const expInLevel = isMaxLevel ? 0 : Math.max(0, totalExp - currentFloorExp);
  const expRemaining = isMaxLevel ? 0 : Math.max(0, nextFloorExp - totalExp);
  const progressPct = isMaxLevel
    ? 100
    : Math.min(99.99, Math.max(0, Number(((expInLevel / levelSpanExp) * 100).toFixed(2))));

  // Remaining seconds to next level (accurate to the second!)
  const nextLevelTotalSec = isMaxLevel ? sec : Math.ceil((nextFloorExp * 60) / EXP_PER_MINUTE);
  const secToNextLevel = isMaxLevel ? 0 : Math.max(0, nextLevelTotalSec - sec);

  const job = getJobTierForLevel(level);
  const nextJob = getNextJobTierForLevel(level);
  const nextJobExp = nextJob ? CUMULATIVE_EXP[nextJob.minLevel] : CUMULATIVE_EXP[MAX_LEVEL];
  const nextJobTotalSec = Math.ceil((nextJobExp * 60) / EXP_PER_MINUTE);
  const secToNextJob = nextJob ? Math.max(0, nextJobTotalSec - sec) : 0;

  return {
    level,
    isMaxLevel,
    totalSec: sec,
    totalExp,
    expInLevel,
    expForNextLevel: isMaxLevel ? 0 : levelSpanExp,
    expRemaining,
    progressPct,
    secToNextLevel,
    job,
    nextJob,
    secToNextJob,
  };
}

/**
 * Checks if adding playback seconds crossed one or more levels (and whether a Maple job advancement happened!).
 */
export function detectLevelUp(prevSec, nextSec) {
  const before = computeLanguageRpgProfile(prevSec);
  const after = computeLanguageRpgProfile(nextSec);
  if (after.level <= before.level) return null;
  const jobAdvanced = after.job.tier > before.job.tier;
  return {
    prevLevel: before.level,
    newLevel: after.level,
    jobAdvanced,
    job: after.job,
    profile: after,
  };
}

export function formatExpNumber(n) {
  return Math.floor(toSafeNonNegNumber(n)).toLocaleString('en-US');
}
