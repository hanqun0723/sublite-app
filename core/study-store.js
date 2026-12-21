const DAY_MS = 86400 * 1000;
const MAX_SESSIONS = 250;

export const LANG_DISPLAY_NAMES = {
  ko: '韓文',
  ja: '日文',
  en: '英文',
  zh: '中文',
  es: '西班牙文',
  fr: '法文',
  de: '德文',
  id: '印尼文',
  th: '泰文',
  vi: '越南文',
  iw: '希伯來文',
  he: '希伯來文',
  ar: '阿拉伯文',
  hi: '印地文',
  ru: '俄文',
  pt: '葡萄牙文',
  it: '義大利文',
  tr: '土耳其文',
  nl: '荷蘭文',
  pl: '波蘭文',
  uk: '烏克蘭文',
  sv: '瑞典文',
  ms: '馬來文',
  tl: '菲律賓文',
  fil: '菲律賓文',
  el: '希臘文',
  cs: '捷克文',
  ro: '羅馬尼亞文',
  hu: '匈牙利文',
  da: '丹麥文',
  fi: '芬蘭文',
  no: '挪威文',
  bn: '孟加拉文',
  ta: '坦米爾文',
  fa: '波斯文',
  ur: '烏爾都文',
};

const MAX_DELETED_IDS = 2000;

function pruneDeletedIds(deletedIds, maxEntries = MAX_DELETED_IDS) {
  if (!deletedIds || typeof deletedIds !== 'object') return;
  const keys = Object.keys(deletedIds);
  if (keys.length <= maxEntries) return;
  keys
    .sort((a, b) => (Number(deletedIds[a]) || 0) - (Number(deletedIds[b]) || 0))
    .slice(0, keys.length - maxEntries)
    .forEach((k) => delete deletedIds[k]);
}

export function normalizeLangCode(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s || s === 'auto') return 'unknown';
  if (s.startsWith('zh') || s.startsWith('cmn') || s.startsWith('yue') || s.startsWith('nan')) return 'zh';
  return s.split(/[-_]/)[0] || 'unknown';
}

export function getLangDisplayName(code) {
  const norm = normalizeLangCode(code);
  return LANG_DISPLAY_NAMES[norm] || (norm === 'unknown' ? '其他語言' : norm.toUpperCase());
}

export function toLocalDateKey(ts = Date.now()) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const DEFAULT_DAILY_GOAL_MIN = 30;
const MIN_DAILY_GOAL_MIN = 1;
const MAX_DAILY_GOAL_MIN = 480;

function normalizeDailyGoalsMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    const langKey = k === 'all' ? 'all' : normalizeLangCode(k);
    if (!langKey || (langKey === 'unknown' && k !== 'unknown')) continue;
    const rawMin = typeof v === 'number' ? v : Number(v?.minutes);
    if (!Number.isFinite(rawMin) || rawMin < MIN_DAILY_GOAL_MIN) continue;
    const minutes = Math.max(MIN_DAILY_GOAL_MIN, Math.min(MAX_DAILY_GOAL_MIN, Math.round(rawMin)));
    const updatedAt = typeof v === 'object' && v ? Math.max(0, Number(v.updatedAt) || 0) : 0;
    out[langKey] = { minutes, updatedAt };
  }
  return out;
}

export function getDailyGoalMinutes(rawStore, lang = 'all') {
  const store = ensureStudyStore(rawStore);
  const goals = store.dailyGoals || {};
  const key = !lang || lang === 'all' ? 'all' : normalizeLangCode(lang);
  if (key !== 'all' && goals[key]?.minutes >= MIN_DAILY_GOAL_MIN) {
    return goals[key].minutes;
  }
  if (goals.all?.minutes >= MIN_DAILY_GOAL_MIN) {
    return goals.all.minutes;
  }
  return DEFAULT_DAILY_GOAL_MIN;
}

export function setDailyGoalMinutes(rawStore, lang = 'all', minutes = DEFAULT_DAILY_GOAL_MIN, now = Date.now()) {
  const store = ensureStudyStore(rawStore);
  const key = !lang || lang === 'all' ? 'all' : normalizeLangCode(lang);
  const parsed = Number(minutes);
  const clamped = Number.isFinite(parsed)
    ? Math.max(MIN_DAILY_GOAL_MIN, Math.min(MAX_DAILY_GOAL_MIN, Math.round(parsed)))
    : DEFAULT_DAILY_GOAL_MIN;
  store.dailyGoals = {
    ...(store.dailyGoals || {}),
    [key]: { minutes: clamped, updatedAt: now },
  };
  store.updatedAt = Math.max(Number(store.updatedAt) || 0, now);
  return { store, lang: key, minutes: clamped };
}

export function createEmptyStudyStore() {
  return {
    version: 1,
    days: {},
    videos: {},
    sessions: [],
    items: [],
    deletedIds: {},
    purgedLangs: {},
    dailyGoals: {},
    updatedAt: 0,
  };
}

export function ensureStudyStore(raw) {
  const base = createEmptyStudyStore();
  if (!raw || typeof raw !== 'object') return base;
  return {
    version: 1,
    days: raw.days && typeof raw.days === 'object' ? raw.days : {},
    videos: raw.videos && typeof raw.videos === 'object' ? raw.videos : {},
    sessions: Array.isArray(raw.sessions) ? raw.sessions : [],
    items: Array.isArray(raw.items) ? raw.items : [],
    deletedIds: raw.deletedIds && typeof raw.deletedIds === 'object' ? raw.deletedIds : {},
    purgedLangs: raw.purgedLangs && typeof raw.purgedLangs === 'object' ? raw.purgedLangs : {},
    dailyGoals: normalizeDailyGoalsMap(raw.dailyGoals),
    updatedAt: Number(raw.updatedAt) || 0,
  };
}

export function makeVideoKey(platform, videoId) {
  return `${platform || 'youtube'}::${videoId || 'unknown'}`;
}

export function buildVideoJumpUrl(platform, videoId, timestampSec = 0) {
  const vid = String(videoId ?? '').trim();
  if (!vid) return '';
  const sec = Math.max(0, Math.floor(Number(timestampSec) || 0));
  if (platform === 'netflix') {
    return sec > 0
      ? `https://www.netflix.com/watch/${encodeURIComponent(vid)}?t=${sec}`
      : `https://www.netflix.com/watch/${encodeURIComponent(vid)}`;
  }
  return sec > 0
    ? `https://www.youtube.com/watch?v=${encodeURIComponent(vid)}&t=${sec}s`
    : `https://www.youtube.com/watch?v=${encodeURIComponent(vid)}`;
}

/**
 * Records an active playback study heartbeat.
 * Mutates and returns the normalized store object.
 */
export function recordStudyHeartbeat(rawStore, event) {
  const store = ensureStudyStore(rawStore);
  const seconds = Math.max(0, Math.min(120, Math.round(Number(event?.seconds) || 0)));
  if (seconds <= 0) return store;

  const now = typeof event?.timestamp === 'number' ? event.timestamp : Date.now();
  const d = new Date(now);
  const dateKey = event?.dateKey || toLocalDateKey(now);
  const hour = typeof event?.hour === 'number' ? Math.max(0, Math.min(23, Math.floor(event.hour))) : d.getHours();
  const hourKey = String(hour);
  const lang = normalizeLangCode(event?.lang);
  const platform = event?.platform === 'netflix' ? 'netflix' : 'youtube';
  const videoId = String(event?.videoId || '').trim();
  const title = String(event?.title || '').trim() || (videoId ? `${platform} ${videoId}` : '未命名影片');
  const videoUrl = event?.url || (videoId ? buildVideoJumpUrl(platform, videoId, 0) : '');
  const positionSec = Math.max(0, Math.floor(Number(event?.positionSec) || 0));

  // 1. Daily & hourly buckets
  const day = store.days[dateKey] || {
    totalSec: 0,
    byLang: {},
    byHour: {},
    byLangHour: {},
  };
  if (!day.byLang || typeof day.byLang !== 'object') day.byLang = {};
  if (!day.byHour || typeof day.byHour !== 'object') day.byHour = {};
  if (!day.byLangHour || typeof day.byLangHour !== 'object') day.byLangHour = {};
  day.totalSec = (Number(day.totalSec) || 0) + seconds;
  day.byLang[lang] = (Number(day.byLang[lang]) || 0) + seconds;
  day.byHour[hourKey] = (Number(day.byHour[hourKey]) || 0) + seconds;
  day.byLangHour[lang] = day.byLangHour[lang] || {};
  day.byLangHour[lang][hourKey] = (Number(day.byLangHour[lang][hourKey]) || 0) + seconds;
  store.days[dateKey] = day;

  // 2. Video record
  if (videoId) {
    const vKey = makeVideoKey(platform, videoId);
    const prev = store.videos[vKey] || {
      key: vKey,
      platform,
      videoId,
      title,
      url: videoUrl,
      lang,
      totalSec: 0,
      firstWatchedAt: now,
      lastWatchedAt: now,
      lastPositionSec: positionSec,
    };
    prev.title = title || prev.title;
    prev.url = videoUrl || prev.url;
    if (lang !== 'unknown') prev.lang = lang;
    prev.totalSec = (prev.totalSec || 0) + seconds;
    prev.lastWatchedAt = now;
    if (positionSec > 0) prev.lastPositionSec = positionSec;
    store.videos[vKey] = prev;
  }

  // 3. Merge into recent session if same video & language within 25 minutes and same hour/day
  const latest = store.sessions[0];
  const deltaMs = latest ? now - (Number(latest.updatedAt) || 0) : Infinity;
  const canMerge =
    latest &&
    latest.platform === platform &&
    latest.videoId === videoId &&
    latest.lang === lang &&
    latest.dateKey === dateKey &&
    latest.hour === hour &&
    deltaMs >= 0 &&
    deltaMs <= 25 * 60 * 1000;

  if (canMerge) {
    latest.seconds = (latest.seconds || 0) + seconds;
    latest.updatedAt = now;
    if (title) latest.title = title;
  } else {
    store.sessions.unshift({
      id: `sess_${now}_${Math.random().toString(36).slice(2, 7)}`,
      dateKey,
      hour,
      startedAt: now - seconds * 1000,
      updatedAt: now,
      platform,
      videoId,
      title,
      url: videoUrl,
      lang,
      seconds,
    });
    if (store.sessions.length > MAX_SESSIONS) {
      store.sessions.length = MAX_SESSIONS;
    }
  }

  store.updatedAt = now;
  if (rawStore && typeof rawStore === 'object') rawStore.updatedAt = now;
  return store;
}

/**
 * Automatically migrates early opening seconds logged under `fromLang` on a video
 * into `toLang` when the user switches subtitle tracks / runs AI transcription shortly
 * after opening a video. Zero manual cleanup required.
 */
export function reassignRecentVideoLang(rawStore, options = {}) {
  const store = ensureStudyStore(rawStore);
  const platform = options.platform === 'netflix' ? 'netflix' : 'youtube';
  const videoId = String(options.videoId || '').trim();
  const fromLang = normalizeLangCode(options.fromLang);
  const toLang = normalizeLangCode(options.toLang);
  const now = typeof options.now === 'number' ? options.now : Date.now();
  const maxAgeMs = Number(options.maxAgeMs) || 15 * 60 * 1000;
  const maxMoveSec = Number(options.maxMoveSec) || 300;

  if (!videoId || !fromLang || !toLang || fromLang === toLang || toLang === 'unknown') {
    return { store, movedSec: 0 };
  }

  const candidates = [];
  let candidateTotal = 0;
  for (const s of store.sessions) {
    if (
      s.platform === platform &&
      s.videoId === videoId &&
      normalizeLangCode(s.lang) === fromLang &&
      now - (s.updatedAt || s.startedAt || 0) <= maxAgeMs
    ) {
      candidates.push(s);
      candidateTotal += Number(s.seconds) || 0;
    }
  }

  if (candidates.length === 0 || candidateTotal <= 0 || candidateTotal > maxMoveSec) {
    return { store, movedSec: 0 };
  }

  let movedSec = 0;
  for (const s of candidates) {
    const sec = Math.max(0, Number(s.seconds) || 0);
    if (sec <= 0) continue;
    const dateKey = s.dateKey || toLocalDateKey(s.startedAt || s.updatedAt || now);
    const hourKey = String(
      typeof s.hour === 'number' ? s.hour : new Date(s.startedAt || now).getHours()
    );
    const day = store.days[dateKey];
    if (day) {
      day.byLang = day.byLang || {};
      const prevFrom = Number(day.byLang[fromLang]) || 0;
      const actualMove = Math.min(sec, prevFrom);
      if (actualMove > 0) {
        const rem = prevFrom - actualMove;
        if (rem <= 0) delete day.byLang[fromLang];
        else day.byLang[fromLang] = rem;
        day.byLang[toLang] = (Number(day.byLang[toLang]) || 0) + actualMove;

        day.byLangHour = day.byLangHour || {};
        if (day.byLangHour[fromLang]) {
          const prevHr = Number(day.byLangHour[fromLang][hourKey]) || 0;
          const hrMove = Math.min(actualMove, prevHr);
          if (hrMove > 0) {
            const hrRem = prevHr - hrMove;
            if (hrRem <= 0) delete day.byLangHour[fromLang][hourKey];
            else day.byLangHour[fromLang][hourKey] = hrRem;
          }
          if (Object.keys(day.byLangHour[fromLang]).length === 0) {
            delete day.byLangHour[fromLang];
          }
        }
        day.byLangHour[toLang] = day.byLangHour[toLang] || {};
        day.byLangHour[toLang][hourKey] =
          (Number(day.byLangHour[toLang][hourKey]) || 0) + actualMove;
      }
    }
    const oldId = s.id;
    if (oldId) {
      store.deletedIds[oldId] = now;
    }
    let nextId = `sess_${now}_${Math.random().toString(36).slice(2, 7)}`;
    while (nextId === oldId) {
      nextId = `sess_${now}_${Math.random().toString(36).slice(2, 7)}`;
    }
    s.id = nextId;
    s.lang = toLang;
    s.updatedAt = now;
    movedSec += sec;
  }

  pruneDeletedIds(store.deletedIds);

  const vKey = makeVideoKey(platform, videoId);
  if (store.videos[vKey]) {
    store.videos[vKey].lang = toLang;
    store.videos[vKey].lastWatchedAt = Math.max(Number(store.videos[vKey].lastWatchedAt) || 0, now);
  }

  if (movedSec > 0) {
    store.updatedAt = now;
    if (rawStore && typeof rawStore === 'object') rawStore.updatedAt = now;
  }

  return { store, movedSec };
}

/**
 * Removes all study timing records (daily/hourly buckets, sessions, and unwatched/unsaved video records)
 * for a given language (e.g., user's mother tongue `zh`), while preserving any saved flashcards/items.
 */
export function purgeLangStudyTime(rawStore, targetLang, now = Date.now()) {
  const store = ensureStudyStore(rawStore);
  const lang = normalizeLangCode(targetLang);
  if (!lang || lang === 'unknown') {
    return { store, removedSec: 0, removedSessions: 0 };
  }

  let removedSec = 0;

  for (const [dateKey, day] of Object.entries(store.days || {})) {
    if (!day || typeof day !== 'object') continue;
    const langSec = Number(day.byLang?.[lang]) || 0;
    const hasLangHour = Boolean(day.byLangHour && day.byLangHour[lang]);
    if (langSec <= 0 && !hasLangHour) continue;

    removedSec += langSec;
    if (day.byLang) delete day.byLang[lang];
    if (day.byLangHour) delete day.byLangHour[lang];

    // Recompute day.byHour and day.totalSec from remaining languages cleanly
    const nextByHour = {};
    if (day.byLangHour && Object.keys(day.byLangHour).length > 0) {
      for (const hrMap of Object.values(day.byLangHour)) {
        for (const [hr, sec] of Object.entries(hrMap || {})) {
          const v = Math.max(0, Number(sec) || 0);
          if (v > 0) nextByHour[hr] = (nextByHour[hr] || 0) + v;
        }
      }
    }
    day.byHour = nextByHour;
    const remainingTotal = Object.values(day.byLang || {}).reduce(
      (acc, v) => acc + Math.max(0, Number(v) || 0),
      0
    );
    day.totalSec = remainingTotal;
    if (day.totalSec <= 0) {
      delete store.days[dateKey];
    }
  }

  const prevSessCount = store.sessions.length;
  const keptSessions = [];
  for (const s of store.sessions) {
    if (normalizeLangCode(s?.lang) === lang) {
      if (s?.id) store.deletedIds[s.id] = now;
    } else {
      keptSessions.push(s);
    }
  }
  store.sessions = keptSessions;
  const removedSessions = prevSessCount - store.sessions.length;

  const savedVideoKeys = new Set(
    (store.items || []).map((it) => it?.videoKey || makeVideoKey(it?.platform, it?.videoId))
  );
  for (const [vKey, v] of Object.entries(store.videos || {})) {
    if (normalizeLangCode(v?.lang) !== lang) continue;
    if (savedVideoKeys.has(vKey)) {
      v.totalSec = 0;
    } else {
      delete store.videos[vKey];
    }
  }

  // Record a per-language purge watermark so cross-device sync (Gist / local server) never resurrects pre-purge time
  store.purgedLangs[lang] = Math.max(Number(store.purgedLangs[lang]) || 0, now);
  pruneDeletedIds(store.deletedIds);
  store.updatedAt = now;

  return { store, removedSec, removedSessions };
}

/**
 * Deletes a single study session from history, subtracts its seconds from daily/hourly/video totals,
 * and writes a deletion tombstone so cross-device sync never resurrects it.
 */
export function removeStudySession(rawStore, sessionId, now = Date.now()) {
  const store = ensureStudyStore(rawStore);
  const id = String(sessionId || '').trim();
  if (!id) return { store, removed: false, removedSec: 0 };

  const idx = store.sessions.findIndex((s) => s && s.id === id);
  if (idx === -1) return { store, removed: false, removedSec: 0 };

  const target = store.sessions[idx];
  store.sessions.splice(idx, 1);

  store.deletedIds[id] = now;
  pruneDeletedIds(store.deletedIds);

  const sec = Math.max(0, Number(target.seconds) || 0);
  const lang = normalizeLangCode(target.lang);
  const dateKey = target.dateKey || toLocalDateKey(target.startedAt || target.updatedAt || now);
  const hourKey = String(
    typeof target.hour === 'number'
      ? target.hour
      : new Date(target.startedAt || target.updatedAt || now).getHours()
  );

  if (sec > 0 && store.days[dateKey]) {
    const day = store.days[dateKey];
    if (day.byLang && lang in day.byLang) {
      const rem = (Number(day.byLang[lang]) || 0) - sec;
      if (rem <= 0) delete day.byLang[lang];
      else day.byLang[lang] = rem;
    }
    if (day.byLangHour?.[lang]) {
      const hrRem = (Number(day.byLangHour[lang][hourKey]) || 0) - sec;
      if (hrRem <= 0) delete day.byLangHour[lang][hourKey];
      else day.byLangHour[lang][hourKey] = hrRem;
      if (Object.keys(day.byLangHour[lang]).length === 0) {
        delete day.byLangHour[lang];
      }
    }
    const nextByHour = {};
    for (const hrMap of Object.values(day.byLangHour || {})) {
      for (const [hr, val] of Object.entries(hrMap || {})) {
        const n = Math.max(0, Number(val) || 0);
        if (n > 0) nextByHour[hr] = (nextByHour[hr] || 0) + n;
      }
    }
    day.byHour = nextByHour;
    day.totalSec = Object.values(day.byLang || {}).reduce(
      (acc, v) => acc + Math.max(0, Number(v) || 0),
      0
    );
    if (day.totalSec <= 0) {
      delete store.days[dateKey];
    }
  }

  if (target.videoId) {
    const vKey = makeVideoKey(target.platform, target.videoId);
    const v = store.videos[vKey];
    if (v) {
      v.totalSec = Math.max(0, (Number(v.totalSec) || 0) - sec);
      const hasSaved = (store.items || []).some(
        (it) => (it?.videoKey || makeVideoKey(it?.platform, it?.videoId)) === vKey
      );
      if (v.totalSec <= 0 && !hasSaved) {
        delete store.videos[vKey];
      }
    }
  }

  store.updatedAt = now;
  return { store, removed: true, removedSec: sec };
}

export function computeStreakDays(daysMap, now = Date.now()) {
  if (!daysMap || typeof daysMap !== 'object') return 0;
  let streak = 0;
  let cursor = new Date(now);
  cursor.setHours(12, 0, 0, 0);

  const todayKey = toLocalDateKey(cursor.getTime());
  // If user hasn't studied today yet, start checking from yesterday so streak isn't prematurely zeroed at 8am
  if (!daysMap[todayKey] || (daysMap[todayKey].totalSec || 0) < 30) {
    cursor.setDate(cursor.getDate() - 1);
  }

  while (true) {
    const key = toLocalDateKey(cursor.getTime());
    const entry = daysMap[key];
    if (entry && (entry.totalSec || 0) >= 30) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

export function computeStudyAnalytics(rawStore, options = {}) {
  const store = ensureStudyStore(rawStore);
  const now = typeof options.now === 'number' ? options.now : Date.now();
  const langFilter = options.langFilter && options.langFilter !== 'all'
    ? normalizeLangCode(options.langFilter)
    : 'all';
  const daysCount = Math.max(7, Math.min(60, Number(options.daysCount) || 14));

  const todayKey = toLocalDateKey(now);
  const langTotals = {};
  let totalAllLangsSec = 0;
  let filteredTotalSec = 0;
  let todaySec = 0;
  let weekSec = 0;
  let activeDaysCount = 0;

  const weekCutoffKeys = new Set();
  for (let i = 0; i < 7; i++) {
    const dObj = new Date(now);
    dObj.setHours(12, 0, 0, 0);
    dObj.setDate(dObj.getDate() - i);
    weekCutoffKeys.add(toLocalDateKey(dObj.getTime()));
  }

  const hourlyTotals = new Array(24).fill(0);

  for (const [dateKey, day] of Object.entries(store.days)) {
    if (!day) continue;
    const dayByLang = day.byLang || {};
    for (const [l, sec] of Object.entries(dayByLang)) {
      const s = Number(sec) || 0;
      if (s <= 0) continue;
      langTotals[l] = (langTotals[l] || 0) + s;
      totalAllLangsSec += s;
    }

    const daySec =
      langFilter === 'all' ? Number(day.totalSec) || 0 : Number(dayByLang[langFilter]) || 0;

    if (daySec > 0) {
      filteredTotalSec += daySec;
      activeDaysCount++;
      if (dateKey === todayKey) todaySec += daySec;
      if (weekCutoffKeys.has(dateKey)) weekSec += daySec;
    }

    const hourMap =
      langFilter === 'all' ? day.byHour || {} : day.byLangHour?.[langFilter] || {};
    for (let h = 0; h < 24; h++) {
      hourlyTotals[h] += Number(hourMap[String(h)]) || 0;
    }
  }

  const byLang = Object.entries(langTotals)
    .filter(([, sec]) => sec > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([lang, seconds]) => ({
      lang,
      label: getLangDisplayName(lang),
      seconds,
      pct: totalAllLangsSec > 0 ? Math.round((seconds / totalAllLangsSec) * 100) : 0,
    }));

  // Build continuous daily series: either custom [startDate..endDate] (max 90 days) or last `daysCount` days (DST-safe local noon)
  const parseLocalDateKey = (str) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || '').trim());
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const da = Number(m[3]);
    const dt = new Date(y, mo - 1, da, 12, 0, 0, 0);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== da) return null;
    return dt;
  };

  let customStart = parseLocalDateKey(options.startDate);
  let customEnd = parseLocalDateKey(options.endDate);
  const isCustomRange = Boolean(customStart && customEnd);

  const dailySeries = [];
  if (isCustomRange) {
    if (customStart.getTime() > customEnd.getTime()) {
      const tmp = customStart;
      customStart = customEnd;
      customEnd = tmp;
    }
    const maxSpanDays = 90;
    const spanDays = Math.round((customEnd.getTime() - customStart.getTime()) / 86400000) + 1;
    if (spanDays > maxSpanDays) {
      const clampedStart = new Date(customEnd.getTime());
      clampedStart.setHours(12, 0, 0, 0);
      clampedStart.setDate(clampedStart.getDate() - (maxSpanDays - 1));
      customStart = clampedStart;
    }
    const cursor = new Date(customStart.getTime());
    cursor.setHours(12, 0, 0, 0);
    while (cursor.getTime() <= customEnd.getTime() && dailySeries.length < maxSpanDays) {
      const key = toLocalDateKey(cursor.getTime());
      const day = store.days[key];
      const sec =
        !day
          ? 0
          : langFilter === 'all'
            ? Number(day.totalSec) || 0
            : Number(day.byLang?.[langFilter]) || 0;
      dailySeries.push({
        dateKey: key,
        shortLabel: `${cursor.getMonth() + 1}/${cursor.getDate()}`,
        seconds: sec,
        isToday: key === todayKey,
      });
      cursor.setDate(cursor.getDate() + 1);
    }
  } else {
    for (let offset = daysCount - 1; offset >= 0; offset--) {
      const dObj = new Date(now);
      dObj.setHours(12, 0, 0, 0);
      dObj.setDate(dObj.getDate() - offset);
      const key = toLocalDateKey(dObj.getTime());
      const day = store.days[key];
      const sec =
        !day
          ? 0
          : langFilter === 'all'
            ? Number(day.totalSec) || 0
            : Number(day.byLang?.[langFilter]) || 0;
      dailySeries.push({
        dateKey: key,
        shortLabel: `${dObj.getMonth() + 1}/${dObj.getDate()}`,
        seconds: sec,
        isToday: key === todayKey,
      });
    }
  }

  const rangeTotalSec = dailySeries.reduce((acc, d) => acc + (d.seconds || 0), 0);
  const rangeActiveDays = dailySeries.filter((d) => (d.seconds || 0) > 0).length;
  const rangeStartKey = dailySeries[0]?.dateKey || '';
  const rangeEndKey = dailySeries[dailySeries.length - 1]?.dateKey || '';

  // 24-hour distribution + peak study window
  const maxHourSec = Math.max(0, ...hourlyTotals);
  let peakHour = -1;
  for (let h = 0; h < 24; h++) {
    if (hourlyTotals[h] > 0 && (peakHour === -1 || hourlyTotals[h] > hourlyTotals[peakHour])) {
      peakHour = h;
    }
  }

  const hourlySeries = hourlyTotals.map((seconds, hour) => ({
    hour,
    label: `${String(hour).padStart(2, '0')}:00`,
    seconds,
    pctOfMax: maxHourSec > 0 ? Math.round((seconds / maxHourSec) * 100) : 0,
  }));

  // Time-of-day buckets (清晨 / 上午 / 下午 / 晚上 / 深夜)
  const periods = [
    { name: '清晨 (05–08)', hours: [5, 6, 7, 8] },
    { name: '上午 (09–11)', hours: [9, 10, 11] },
    { name: '下午 (12–17)', hours: [12, 13, 14, 15, 16, 17] },
    { name: '晚上 (18–22)', hours: [18, 19, 20, 21, 22] },
    { name: '深夜 (23–04)', hours: [23, 0, 1, 2, 3, 4] },
  ].map((p) => ({
    name: p.name,
    seconds: p.hours.reduce((acc, h) => acc + hourlyTotals[h], 0),
  }));
  const topPeriod = [...periods].sort((a, b) => b.seconds - a.seconds)[0];

  const recentSessions = store.sessions
    .filter((s) => langFilter === 'all' || normalizeLangCode(s.lang) === langFilter)
    .slice(0, 40);

  return {
    langFilter,
    totalSec: filteredTotalSec,
    totalAllLangsSec,
    todaySec,
    weekSec,
    activeDaysCount,
    streakDays: computeStreakDays(store.days, now),
    byLang,
    dailySeries,
    rangeTotalSec,
    rangeActiveDays,
    rangeStartKey,
    rangeEndKey,
    isCustomRange,
    hourlySeries,
    peakHour,
    peakPeriodLabel: topPeriod && topPeriod.seconds > 0 ? topPeriod.name : '尚無紀錄',
    recentSessions,
  };
}

// --- Saved Library (Words & Sentence Patterns grouped by Video) ---

export function createInitialSrs(now = Date.now()) {
  return {
    reps: 0,
    intervalDays: 0,
    ease: 2.5,
    nextReviewAt: now,
    lastReviewAt: 0,
    lapses: 0,
  };
}

export function reviewItemSrs(prevSrs, grade, now = Date.now()) {
  const safeNow = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const normalizedGrade = String(grade || 'good').trim().toLowerCase();
  const curr = {
    ...createInitialSrs(safeNow),
    ...(prevSrs && typeof prevSrs === 'object' ? prevSrs : {}),
  };
  let reps = Number.isFinite(Number(curr.reps)) ? Math.max(0, Math.floor(Number(curr.reps))) : 0;
  let intervalDays = Number.isFinite(Number(curr.intervalDays))
    ? Math.max(0, Number(curr.intervalDays))
    : 0;
  let ease = Number.isFinite(Number(curr.ease))
    ? Math.max(1.3, Math.min(2.8, Number(curr.ease)))
    : 2.5;
  let lapses = Number.isFinite(Number(curr.lapses))
    ? Math.max(0, Math.floor(Number(curr.lapses)))
    : 0;

  if (normalizedGrade === 'master') {
    const masteredReps = Math.max(3, reps);
    const masteredInterval = Math.max(14, intervalDays);
    return {
      reps: masteredReps,
      intervalDays: masteredInterval,
      ease: Math.max(2.5, ease),
      lapses,
      lastReviewAt: safeNow,
      nextReviewAt: safeNow + masteredInterval * DAY_MS,
    };
  }

  if (normalizedGrade === 'unmaster') {
    return {
      reps: 0,
      intervalDays: 0,
      ease,
      lapses,
      lastReviewAt: safeNow,
      nextReviewAt: safeNow,
    };
  }

  if (normalizedGrade === 'again') {
    reps = 0;
    intervalDays = 0;
    ease = Math.max(1.3, Number((ease - 0.2).toFixed(2)));
    lapses += 1;
    return {
      reps,
      intervalDays,
      ease,
      lapses,
      lastReviewAt: safeNow,
      nextReviewAt: safeNow + 10 * 60 * 1000, // Re-queue in 10 minutes
    };
  }

  let goodInterval;
  if (reps === 0) goodInterval = 1;
  else if (reps === 1) goodInterval = 3;
  else if (reps === 2) goodInterval = 7;
  else goodInterval = Math.min(90, Math.max(intervalDays + 1, Math.round(intervalDays * ease)));

  if (normalizedGrade === 'hard') {
    reps = Math.max(1, reps);
    intervalDays =
      intervalDays <= 0
        ? 1
        : Math.min(90, goodInterval, Math.max(1, Math.round(intervalDays * 1.2)));
    ease = Math.max(1.3, Number((ease - 0.08).toFixed(2)));
    return {
      reps,
      intervalDays,
      ease,
      lapses,
      lastReviewAt: safeNow,
      nextReviewAt: safeNow + intervalDays * DAY_MS,
    };
  }

  // 'good'
  intervalDays = goodInterval;
  reps += 1;
  ease = Math.min(2.8, Number((ease + 0.08).toFixed(2)));
  return {
    reps,
    intervalDays,
    ease,
    lapses,
    lastReviewAt: safeNow,
    nextReviewAt: safeNow + intervalDays * DAY_MS,
  };
}

export const GRAMMAR_CATEGORIES = [
  { id: 'tense', label: '時態', hint: '現在進行、過去、未來、完成式' },
  { id: 'modal', label: '語氣助詞', hint: '助動詞、推測、應該、敬語' },
  { id: 'conditional', label: '假設條件', hint: '如果、假設語氣、條件句' },
  { id: 'clause', label: '連接子句', hint: '關係子句、轉折、因果連接' },
  { id: 'passive', label: '被動使役', hint: '被動語態、讓／叫別人做' },
  { id: 'structure', label: '口語結構', hint: '高頻固定句型、片語搭配' },
];

const GRAMMAR_CATEGORY_MAP = new Map(GRAMMAR_CATEGORIES.map((c) => [c.id, c]));

export function normalizeGrammarCategory(raw) {
  const s = String(raw || '').trim().toLowerCase();
  return GRAMMAR_CATEGORY_MAP.has(s) ? s : '';
}

export function getGrammarCategoryLabel(catId) {
  return GRAMMAR_CATEGORY_MAP.get(normalizeGrammarCategory(catId))?.label || '口語結構';
}

export function inferGrammarCategory({
  category = '',
  pattern = '',
  formula = '',
  meaning = '',
  nuance = '',
  grammarTopic = '',
} = {}) {
  const direct = normalizeGrammarCategory(category);
  const patFormulaLower = `${pattern} ${formula}`.toLowerCase();
  const isBeGetUsedTo = /\b(?:be|get|am|is|are|was|were)\s+used\s+to\b/i.test(patFormulaLower);
  const isPastHabitUsedTo = !isBeGetUsedTo && /\bused\s+to\b/i.test(patFormulaLower);

  // Auto-correct legacy or AI misclassifications where "used to" (semi-modal past habit) was tagged as "tense"
  if (direct) {
    if (direct === 'tense' && isPastHabitUsedTo) return 'modal';
    if (direct === 'tense' && isBeGetUsedTo) return 'structure';
    return direct;
  }

  if (isBeGetUsedTo) return 'structure';
  if (isPastHabitUsedTo) return 'modal';

  const hay = `${pattern} ${formula} ${grammarTopic} ${meaning} ${nuance}`.toLowerCase();
  if (
    /\b(if|unless|wish|would have|could have|should have|even if|as long as)\b|假設|條件|如果|要是|萬一|倘若|只要|(?:으)?면\b|たら|ば\b|なら/.test(
      hay
    )
  ) {
    return 'conditional';
  }
  if (
    /\b(have been|has been|had been|have\s*\/\s*has|have \+\s*p\.?p|has \+\s*p\.?p|had \+\s*p\.?p|will be|be going to|be \+\s*v-?ing|am\/is\/are \+|was\/were \+|present |past simple|past continuous|past perfect|future |perfect|continuous|progressive)\b|時態|進行式|完成式|過去式|未來式|正在|已經|고 있|았\/었|았었|ている|てきた|ていく/.test(
      hay
    )
  ) {
    return 'tense';
  }
  if (
    /\b(get \+\s*p\.?p|be \+\s*p\.?p|make sb|let sb|have sb|get sb to|passive|causative)\b|被動|使役|讓人|叫人|被\b|させて|られる|게 하/.test(
      hay
    )
  ) {
    return 'passive';
  }
  if (
    /\b(which|who|whom|whose|whether|although|even though|though|because|since|so that|in order to|relative clause|noun clause)\b|子句|關係代名詞|連接詞|雖然|儘管|因為|所以|無論|不管|는데|지만|기 때문|のに|けど|ので|けれど/.test(
      hay
    )
  ) {
    return 'clause';
  }
  if (
    /\b(supposed to|used to|should|must|might|may|could|would|ought to|have to|need to|had better|can't help|would rather|modal)\b|助動詞|語氣|過去習慣|應該|照理|必須|一定|推測|可能|好像|敬語|半語|委婉|것 같|야 되|야 하|べき|はず|そう|よう/.test(
      hay
    )
  ) {
    return 'modal';
  }
  return 'structure';
}

export function countGrammarCategories(codexList = []) {
  const counts = { all: 0 };
  for (const cat of GRAMMAR_CATEGORIES) counts[cat.id] = 0;
  for (const entry of Array.isArray(codexList) ? codexList : []) {
    counts.all++;
    const cid = normalizeGrammarCategory(entry?.category) || 'structure';
    counts[cid] = (counts[cid] || 0) + 1;
  }
  return counts;
}

export function normalizeItemType(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'sentence') return 'sentence';
  if (s === 'grammar') return 'grammar';
  return 'word';
}

export function normalizeGrammarKey(pattern, lang = 'unknown') {
  const normLang = normalizeLangCode(lang);
  const raw = String(pattern || '').normalize('NFC').trim().toLowerCase();
  if (!raw) return '';
  const cleaned = raw
    // Strip leading subject placeholders like "S + " / "主詞 + "
    .replace(/^(?:s(?:ubject)?|主詞|主語|주어)\s*\+\s*/iu, '')
    // Normalize common auxiliary slash variants before stripping punctuation
    .replace(/\b(?:have\s*\/\s*has|has\s*\/\s*have)\b/gi, 'have')
    .replace(/\b(?:am\s*\/\s*is\s*\/\s*are|is\s*\/\s*are|was\s*\/\s*were)\b/gi, 'be')
    // Strip optional parenthetical modifiers such as (not), (sb), (sth), (vibes)
    .replace(/[（(]\s*(?:not|n't|never|sb\.?|sth\.?|someone|something|a|an|the|s|v|n|optional)\s*[)）]/giu, ' ')
    // Strip "+ placeholder" tokens including slash-chained ones like "+ N / V-ing" or "+ 原形動詞 / 名詞"
    .replace(
      /(?:\+|\/)\s*(?:v(?:-?ing|-?ed|pp|\.?p\.?p\.?|erb|\.)?|p\.?p\.?|n(?:\.|oun)?|adj(?:\.)?|adv(?:\.)?|s(?:\+v)?|sb\.?|sth\.?|someone|something|clause|infinitive|base\s+verb)(?=$|[\s+/),.;:])/giu,
      ' '
    )
    .replace(
      /(?:\+|\/)\s*(?:原形動詞|動詞原形|過去分詞|現在分詞|動名詞|動詞|名詞|形容詞|副詞|句子|子句|片語|人|事|物|동사|명사|형용사|문장|辞書形|て形|た形|ない形)/gu,
      ' '
    )
    .replace(/[()（）\[\]【】~～…+]/g, ' ')
    .replace(/\.{2,}/g, ' ')
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = cleaned || raw.replace(/\s+/g, ' ').trim();
  return `${normLang}::${base}`;
}

export function isPlainVocabularyWord(pattern, category = 'structure') {
  const raw = String(pattern || '').trim();
  if (!raw) return true;
  // Keep patterns that explicitly show a grammar formula connector or affix
  if (/[+~～\-/()]/.test(raw)) return false;
  // Single plain ASCII word without spaces/affixes (e.g. "lowkey", "vibes", "literally")
  if (/^[a-zA-Z']+$/.test(raw)) {
    const cat = normalizeGrammarCategory(category);
    // Only allow genuine single-word grammatical function words in clause/conditional/modal
    if (cat === 'clause' || cat === 'conditional' || cat === 'modal') {
      return !/^(?:although|though|unless|whether|whereas|whenever|wherever|whatever|whoever|however|because|since|while|should|would|could|might|must|ought)$/i.test(
        raw
      );
    }
    return true;
  }
  return false;
}

export function dedupeExtractedGrammarPatterns(rawList = [], sourceLang = 'auto') {
  const seenKeys = new Set();
  const seenFormulas = new Set();
  const out = [];

  for (const p of Array.isArray(rawList) ? rawList : []) {
    if (!p) continue;
    const pattern = String(p.pattern || '').trim();
    if (!pattern) continue;
    const formula = String(p.formula || pattern).trim();
    const grammarTopic = String(p.grammarTopic || '').trim();
    const meaning = String(p.meaning || '').trim();
    const nuance = String(p.nuance || '').trim();
    const category = inferGrammarCategory({
      category: p.category || '',
      pattern,
      formula,
      meaning,
      nuance,
      grammarTopic,
    });

    if (isPlainVocabularyWord(pattern, category)) continue;

    const normKey = normalizeGrammarKey(pattern, sourceLang);
    const bareKey = normKey.replace(/::be\s+/, '::');
    const formulaKey = normalizeGrammarKey(formula, sourceLang);
    if (!normKey || seenKeys.has(normKey) || seenKeys.has(bareKey)) continue;
    if (formulaKey && seenFormulas.has(formulaKey)) continue;

    seenKeys.add(normKey);
    seenKeys.add(bareKey);
    if (formulaKey) seenFormulas.add(formulaKey);

    out.push({
      pattern,
      formula,
      category,
      grammarTopic,
      meaning,
      nuance,
      cueId: Number.isFinite(Number(p.cueId)) ? Number(p.cueId) : -1,
      timestampSec: Math.max(0, Math.floor(Number(p.timestampSec) || 0)),
      sentence: String(p.sentence || '').trim(),
      sentenceTranslation: String(p.sentenceTranslation || '').trim(),
      exampleOriginal: String(p.exampleOriginal || '').trim(),
      exampleTranslation: String(p.exampleTranslation || '').trim(),
      level: String(p.level || '實用句型').trim(),
    });
    if (out.length >= 5) break;
  }

  return out;
}

export function makeItemDedupKey(item) {
  const type = normalizeItemType(item?.type);
  const vKey = item.videoKey || makeVideoKey(item.platform, item.videoId);
  if (type === 'grammar') {
    const gKey = normalizeGrammarKey(item.text, item.lang) || item.grammarKey;
    const sent = String(item.sentence || '')
      .replace(/(?:^|\s)>>+\s*/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    return `grammar::${vKey}::${gKey}::${sent}`;
  }
  const text = String(item.text || '').trim().toLowerCase();
  const sent = String(item.sentence || '').trim().toLowerCase();
  return `${type}::${vKey}::${text}::${sent}`;
}

export function upsertSavedItem(rawStore, payload, now = Date.now()) {
  const store = ensureStudyStore(rawStore);
  const platform = payload?.platform === 'netflix' ? 'netflix' : 'youtube';
  const videoId = String(payload?.videoId || '').trim();
  const videoKey = payload?.videoKey || makeVideoKey(platform, videoId);
  const lang = normalizeLangCode(payload?.lang);
  const timestampSec = Math.max(0, Math.floor(Number(payload?.timestampSec) || 0));
  const videoTitle = String(payload?.videoTitle || '').trim() || `${platform} ${videoId}`;
  const videoUrl = payload?.videoUrl || (videoId ? buildVideoJumpUrl(platform, videoId, 0) : '');

  // Ensure the parent video exists in store.videos
  if (videoId) {
    const prevVid = store.videos[videoKey] || {
      key: videoKey,
      platform,
      videoId,
      title: videoTitle,
      url: videoUrl,
      lang,
      totalSec: 0,
      firstWatchedAt: now,
      lastWatchedAt: now,
      lastPositionSec: timestampSec,
    };
    prevVid.title = videoTitle || prevVid.title;
    prevVid.url = videoUrl || prevVid.url;
    if (lang !== 'unknown') prevVid.lang = lang;
    prevVid.lastWatchedAt = Math.max(prevVid.lastWatchedAt || 0, now);
    store.videos[videoKey] = prevVid;
  }

  const itemType = normalizeItemType(payload?.type);
  const itemText = String(payload?.text || '').trim();
  const itemFormula = String(payload?.formula || '').trim();
  const itemGrammarKey =
    itemType === 'grammar'
      ? String(payload?.grammarKey || '').trim() || normalizeGrammarKey(itemText, lang)
      : String(payload?.grammarKey || '').trim();
  const itemGrammarTopic = String(payload?.grammarTopic || '').trim();
  const itemGrammarCategory =
    itemType === 'grammar'
      ? inferGrammarCategory({
          category: payload?.grammarCategory || payload?.category || '',
          pattern: itemText,
          formula: itemFormula,
          meaning: payload?.meaning || '',
          nuance: payload?.nuance || '',
          grammarTopic: itemGrammarTopic,
        })
      : normalizeGrammarCategory(payload?.grammarCategory || payload?.category || '');

  const normalized = {
    id: payload?.id || `item_${now}_${Math.random().toString(36).slice(2, 7)}`,
    type: itemType,
    videoKey,
    platform,
    videoId,
    videoTitle,
    videoUrl,
    timestampSec,
    lang,
    targetLang: payload?.targetLang || 'zh-Hant',
    text: itemText,
    formula: itemFormula,
    grammarKey: itemGrammarKey,
    grammarCategory: itemGrammarCategory,
    grammarTopic: itemGrammarTopic,
    lemma: String(payload?.lemma || '').trim(),
    phonetic: String(payload?.phonetic || '').trim(),
    pos: String(payload?.pos || '').trim(),
    meaning: String(payload?.meaning || '').trim(),
    nuance: String(payload?.nuance || '').trim(),
    sentence: String(payload?.sentence || '').trim(),
    sentenceTranslation: String(payload?.sentenceTranslation || '').trim(),
    examples: Array.isArray(payload?.examples) ? payload.examples.slice(0, 3) : [],
    grammarPoints: Array.isArray(payload?.grammarPoints) ? payload.grammarPoints.slice(0, 4) : [],
    phrases: Array.isArray(payload?.phrases) ? payload.phrases.slice(0, 4) : [],
    note: String(payload?.note || '').trim(),
    createdAt: payload?.createdAt || now,
    updatedAt: payload?.updatedAt || now,
    srs: payload?.srs || createInitialSrs(now),
  };

  if (!normalized.text) return { store, item: null, created: false };

  const dedupKey = makeItemDedupKey(normalized);
  const existingIdx = store.items.findIndex((x) => makeItemDedupKey(x) === dedupKey);
  if (existingIdx !== -1) {
    const prev = store.items[existingIdx];
    const merged = {
      ...prev,
      ...normalized,
      id: prev.id,
      createdAt: prev.createdAt,
      updatedAt: now,
      formula: normalized.formula || prev.formula || '',
      grammarKey: normalized.grammarKey || prev.grammarKey || '',
      grammarCategory: normalized.grammarCategory || prev.grammarCategory || '',
      grammarTopic: normalized.grammarTopic || prev.grammarTopic || '',
      lemma: normalized.lemma || prev.lemma || '',
      phonetic: normalized.phonetic || prev.phonetic || '',
      pos: normalized.pos || prev.pos || '',
      meaning: normalized.meaning || prev.meaning || '',
      nuance: normalized.nuance || prev.nuance || '',
      sentence: normalized.sentence || prev.sentence || '',
      sentenceTranslation: normalized.sentenceTranslation || prev.sentenceTranslation || '',
      examples: normalized.examples.length > 0 ? normalized.examples : prev.examples || [],
      grammarPoints:
        normalized.grammarPoints.length > 0 ? normalized.grammarPoints : prev.grammarPoints || [],
      phrases: normalized.phrases.length > 0 ? normalized.phrases : prev.phrases || [],
      note: normalized.note || prev.note || '',
      srs: prev.srs || normalized.srs,
    };
    store.items[existingIdx] = merged;
    if (store.deletedIds[merged.id]) delete store.deletedIds[merged.id];
    store.updatedAt = now;
    return { store, item: merged, created: false };
  }

  store.items.unshift(normalized);
  if (store.deletedIds[normalized.id]) delete store.deletedIds[normalized.id];
  store.updatedAt = now;
  return { store, item: normalized, created: true };
}

export function removeSavedItem(rawStore, itemId, now = Date.now()) {
  const store = ensureStudyStore(rawStore);
  const before = store.items.length;
  store.items = store.items.filter((x) => x.id !== itemId);
  const removed = store.items.length < before;
  if (removed && itemId) {
    store.deletedIds[itemId] = now;
    pruneDeletedIds(store.deletedIds);
    store.updatedAt = now;
  }
  return { store, removed };
}

export function removeSavedItems(rawStore, itemIds, now = Date.now()) {
  const store = ensureStudyStore(rawStore);
  const idSet = new Set(
    Array.isArray(itemIds) ? itemIds.map((id) => String(id || '').trim()).filter(Boolean) : []
  );
  if (idSet.size === 0) return { store, removedCount: 0, removedIds: [] };

  const removedIds = [];
  const kept = [];
  for (const item of store.items) {
    if (idSet.has(item.id)) {
      removedIds.push(item.id);
      store.deletedIds[item.id] = now;
    } else {
      kept.push(item);
    }
  }
  if (removedIds.length > 0) {
    store.items = kept;
    pruneDeletedIds(store.deletedIds);
    store.updatedAt = now;
  }
  return { store, removedCount: removedIds.length, removedIds };
}

export function updateSavedItemNote(rawStore, itemId, note, now = Date.now()) {
  const store = ensureStudyStore(rawStore);
  const target = store.items.find((x) => x.id === itemId);
  if (!target) return { store, item: null };
  target.note = String(note || '').trim();
  target.updatedAt = now;
  store.updatedAt = now;
  return { store, item: target };
}

/**
 * Conflict-free two-way merge between two SubLite StudyStores (e.g. Mac Extension <-> iPhone PWA).
 * - Deduplicates sessions by id without double counting, while summing independent sessions.
 * - Preserves historical days, merges videos cleanly, and merges saved items honoring tombstones & newest SRS.
 */
export function mergeStudyStores(localRaw, remoteRaw) {
  const a = ensureStudyStore(localRaw);
  const b = ensureStudyStore(remoteRaw);
  const merged = createEmptyStudyStore();

  // 1. Merge deletion tombstones & per-language purge watermarks (keep latest timestamp)
  const deletedIds = { ...a.deletedIds };
  for (const [id, ts] of Object.entries(b.deletedIds || {})) {
    const t = Number(ts) || 0;
    if (t > (Number(deletedIds[id]) || 0)) deletedIds[id] = t;
  }
  pruneDeletedIds(deletedIds);
  merged.deletedIds = deletedIds;

  const purgedLangs = {};
  for (const [l, ts] of Object.entries(a.purgedLangs || {})) {
    const norm = normalizeLangCode(l);
    const t = Number(ts);
    if (norm && norm !== 'unknown' && Number.isFinite(t) && t > (purgedLangs[norm] || 0)) {
      purgedLangs[norm] = t;
    }
  }
  for (const [l, ts] of Object.entries(b.purgedLangs || {})) {
    const norm = normalizeLangCode(l);
    const t = Number(ts);
    if (norm && norm !== 'unknown' && Number.isFinite(t) && t > (purgedLangs[norm] || 0)) {
      purgedLangs[norm] = t;
    }
  }
  merged.purgedLangs = purgedLangs;

  const isSessionPurged = (s) => {
    const sLang = normalizeLangCode(s?.lang);
    const purgeTs = Number(purgedLangs[sLang]) || 0;
    if (purgeTs <= 0) return false;
    const sTime = Number(s?.updatedAt || s?.startedAt) || 0;
    return sTime <= purgeTs;
  };

  // 2. Merge sessions by id (keep richer duration / latest update), honoring deletion tombstones
  //    Track tombstoned session seconds per side so a deleted session never resurrects old day/video totals.
  const subDayLangHourA = {};
  const subDayLangHourB = {};
  const subDayLangA = {};
  const subDayLangB = {};
  const subVideoA = {};
  const subVideoB = {};
  const recordTombstoneSub = (s, dayHrMap, dayLangMap, vidMap) => {
    const sec = Math.max(0, Number(s.seconds) || 0);
    if (sec <= 0) return;
    const dk = s.dateKey || toLocalDateKey(s.startedAt || s.updatedAt || Date.now());
    const lang = normalizeLangCode(s.lang);
    const hr = String(
      typeof s.hour === 'number' ? s.hour : new Date(s.startedAt || Date.now()).getHours()
    );
    dayHrMap[dk] = dayHrMap[dk] || {};
    dayHrMap[dk][lang] = dayHrMap[dk][lang] || {};
    dayHrMap[dk][lang][hr] = (dayHrMap[dk][lang][hr] || 0) + sec;
    dayLangMap[dk] = dayLangMap[dk] || {};
    dayLangMap[dk][lang] = (dayLangMap[dk][lang] || 0) + sec;
    if (s.videoId) {
      const vk = makeVideoKey(s.platform, s.videoId);
      vidMap[vk] = (vidMap[vk] || 0) + sec;
    }
  };

  const sessMap = new Map();
  for (const s of a.sessions) {
    if (!s || !s.id) continue;
    if (deletedIds[s.id] || isSessionPurged(s)) {
      recordTombstoneSub(s, subDayLangHourA, subDayLangA, subVideoA);
      continue;
    }
    sessMap.set(s.id, { ...s });
  }
  for (const s of b.sessions) {
    if (!s || !s.id) continue;
    if (deletedIds[s.id] || isSessionPurged(s)) {
      recordTombstoneSub(s, subDayLangHourB, subDayLangB, subVideoB);
      continue;
    }
    const prev = sessMap.get(s.id);
    if (!prev || (Number(s.updatedAt) || 0) >= (Number(prev.updatedAt) || 0)) {
      sessMap.set(s.id, {
        ...(prev || {}),
        ...s,
        seconds: Math.max(Number(prev?.seconds) || 0, Number(s.seconds) || 0),
      });
    }
  }
  merged.sessions = Array.from(sessMap.values())
    .sort((x, y) => (y.updatedAt || y.startedAt || 0) - (x.updatedAt || x.startedAt || 0))
    .slice(0, MAX_SESSIONS);

  // Sum session durations per (dateKey, lang, hour) so two different sessions in the same hour add up cleanly
  const sessBucket = {};
  const sessVideoTotals = {};
  for (const s of merged.sessions) {
    const sec = Math.max(0, Number(s.seconds) || 0);
    if (sec <= 0) continue;
    const dk = s.dateKey || toLocalDateKey(s.startedAt || s.updatedAt || Date.now());
    const lang = normalizeLangCode(s.lang);
    const hr = String(
      typeof s.hour === 'number' ? s.hour : new Date(s.startedAt || Date.now()).getHours()
    );
    sessBucket[dk] = sessBucket[dk] || {};
    sessBucket[dk][lang] = sessBucket[dk][lang] || {};
    sessBucket[dk][lang][hr] = (sessBucket[dk][lang][hr] || 0) + sec;

    if (s.videoId) {
      const vk = makeVideoKey(s.platform, s.videoId);
      sessVideoTotals[vk] = (sessVideoTotals[vk] || 0) + sec;
    }
  }

  // 3. Merge days per (dateKey, lang, hour): max(sessionSum, a, b) -> zero double counting, zero lost minutes
  const allDates = new Set([
    ...Object.keys(a.days || {}),
    ...Object.keys(b.days || {}),
    ...Object.keys(sessBucket),
  ]);
  for (const dk of allDates) {
    const da = a.days?.[dk] || {};
    const db = b.days?.[dk] || {};
    const ds = sessBucket[dk] || {};

    const langs = new Set([
      ...Object.keys(da.byLangHour || {}),
      ...Object.keys(db.byLangHour || {}),
      ...Object.keys(da.byLang || {}),
      ...Object.keys(db.byLang || {}),
      ...Object.keys(ds),
    ]);

    const byLang = {};
    const byHour = {};
    const byLangHour = {};
    let totalSec = 0;

    for (const lang of langs) {
      const purgeTs = Number(purgedLangs[lang]) || 0;
      const purgeDateKey = purgeTs > 0 ? toLocalDateKey(purgeTs) : '';
      const aPurgedCurrent = purgeTs === 0 || (Number(a.purgedLangs?.[lang]) || 0) >= purgeTs;
      const bPurgedCurrent = purgeTs === 0 || (Number(b.purgedLangs?.[lang]) || 0) >= purgeTs;
      const sideAStaleForLang =
        purgeTs > 0 && (dk < purgeDateKey || (dk === purgeDateKey && !aPurgedCurrent));
      const sideBStaleForLang =
        purgeTs > 0 && (dk < purgeDateKey || (dk === purgeDateKey && !bPurgedCurrent));

      const hours = new Set([
        ...Object.keys(da.byLangHour?.[lang] || {}),
        ...Object.keys(db.byLangHour?.[lang] || {}),
        ...Object.keys(ds[lang] || {}),
      ]);

      let langHourSum = 0;
      for (const hr of hours) {
        const adjA = sideAStaleForLang
          ? 0
          : Math.max(
              0,
              (Number(da.byLangHour?.[lang]?.[hr]) || 0) - (Number(subDayLangHourA[dk]?.[lang]?.[hr]) || 0)
            );
        const adjB = sideBStaleForLang
          ? 0
          : Math.max(
              0,
              (Number(db.byLangHour?.[lang]?.[hr]) || 0) - (Number(subDayLangHourB[dk]?.[lang]?.[hr]) || 0)
            );
        const val = Math.max(Number(ds[lang]?.[hr]) || 0, adjA, adjB);
        if (val <= 0) continue;
        byLangHour[lang] = byLangHour[lang] || {};
        byLangHour[lang][hr] = val;
        byHour[hr] = (byHour[hr] || 0) + val;
        langHourSum += val;
      }

      const adjLangA = sideAStaleForLang
        ? 0
        : Math.max(
            0,
            (Number(da.byLang?.[lang]) || 0) - (Number(subDayLangA[dk]?.[lang]) || 0)
          );
      const adjLangB = sideBStaleForLang
        ? 0
        : Math.max(
            0,
            (Number(db.byLang?.[lang]) || 0) - (Number(subDayLangB[dk]?.[lang]) || 0)
          );
      const langTotal = Math.max(langHourSum, adjLangA, adjLangB);
      if (langTotal > 0) {
        byLang[lang] = langTotal;
        totalSec += langTotal;
      }
    }

    if (totalSec > 0) {
      merged.days[dk] = { totalSec, byLang, byHour, byLangHour };
    }
  }

  // 4. Merge videos (adjusting for tombstoned sessions & purged languages)
  const allVideoKeys = new Set([...Object.keys(a.videos || {}), ...Object.keys(b.videos || {})]);
  for (const vk of allVideoKeys) {
    const va = a.videos?.[vk];
    const vb = b.videos?.[vk];
    const vLangA = normalizeLangCode(va?.lang);
    const vLangB = normalizeLangCode(vb?.lang);
    const purgeTsA = Number(purgedLangs[vLangA]) || 0;
    const purgeTsB = Number(purgedLangs[vLangB]) || 0;
    const staleA = purgeTsA > 0 && (Number(a.purgedLangs?.[vLangA]) || 0) < purgeTsA;
    const staleB = purgeTsB > 0 && (Number(b.purgedLangs?.[vLangB]) || 0) < purgeTsB;
    const adjSecA = va && !staleA ? Math.max(0, (Number(va.totalSec) || 0) - (Number(subVideoA[vk]) || 0)) : 0;
    const adjSecB = vb && !staleB ? Math.max(0, (Number(vb.totalSec) || 0) - (Number(subVideoB[vk]) || 0)) : 0;
    const mergedSec = Math.max(adjSecA, adjSecB, Number(sessVideoTotals[vk]) || 0);
    if (mergedSec <= 0 && (staleA || staleB)) {
      const hasAnyItem =
        (a.items || []).some((it) => !deletedIds[it?.id] && (it?.videoKey || makeVideoKey(it?.platform, it?.videoId)) === vk) ||
        (b.items || []).some((it) => !deletedIds[it?.id] && (it?.videoKey || makeVideoKey(it?.platform, it?.videoId)) === vk);
      if (!hasAnyItem) continue;
    }
    if (va && !vb) {
      merged.videos[vk] = { ...va, totalSec: mergedSec };
    } else if (!va && vb) {
      merged.videos[vk] = { ...vb, totalSec: mergedSec };
    } else if (va && vb) {
      const newer = (vb.lastWatchedAt || 0) >= (va.lastWatchedAt || 0) ? vb : va;
      const older = newer === vb ? va : vb;
      merged.videos[vk] = {
        ...older,
        ...newer,
        title: newer.title || older.title,
        url: newer.url || older.url,
        lang: newer.lang && newer.lang !== 'unknown' ? newer.lang : older.lang,
        firstWatchedAt: Math.min(va.firstWatchedAt || Infinity, vb.firstWatchedAt || Infinity),
        lastWatchedAt: Math.max(va.lastWatchedAt || 0, vb.lastWatchedAt || 0),
        totalSec: mergedSec,
      };
      if (!Number.isFinite(merged.videos[vk].firstWatchedAt)) {
        merged.videos[vk].firstWatchedAt = merged.videos[vk].lastWatchedAt;
      }
    }
  }

  // 5. Merge saved items (by id, then deduplicate by dedupKey), respecting tombstones & newest SRS
  const itemById = new Map();
  const mergeTwoItems = (x, y) => {
    const xUp = Number(x.updatedAt || x.createdAt || 0);
    const yUp = Number(y.updatedAt || y.createdAt || 0);
    const newer = yUp >= xUp ? y : x;
    const older = newer === y ? x : y;

    const xSrs = x.srs || createInitialSrs(x.createdAt || 0);
    const ySrs = y.srs || createInitialSrs(y.createdAt || 0);
    const xRev = Number(xSrs.lastReviewAt || 0);
    const yRev = Number(ySrs.lastReviewAt || 0);
    const bestSrs =
      yRev > xRev
        ? ySrs
        : xRev > yRev
          ? xSrs
          : (ySrs.reps || 0) + (ySrs.lapses || 0) >= (xSrs.reps || 0) + (xSrs.lapses || 0)
            ? ySrs
            : xSrs;

    const validCreated = [Number(older.createdAt), Number(newer.createdAt)].filter(
      (t) => Number.isFinite(t) && t > 0
    );
    const mergedCreatedAt = validCreated.length > 0 ? Math.min(...validCreated) : 0;

    let mergedNote;
    if (yUp !== xUp) {
      mergedNote = newer.note !== undefined ? String(newer.note) : String(older.note || '');
    } else {
      mergedNote = newer.note ? String(newer.note) : String(older.note || '');
    }

    return {
      ...older,
      ...newer,
      id: older.id || newer.id,
      createdAt: mergedCreatedAt,
      updatedAt: Math.max(xUp, yUp, Number(bestSrs.lastReviewAt) || 0),
      note: mergedNote,
      formula: newer.formula || older.formula || '',
      grammarKey: newer.grammarKey || older.grammarKey || '',
      grammarCategory: newer.grammarCategory || older.grammarCategory || '',
      grammarTopic: newer.grammarTopic || older.grammarTopic || '',
      meaning: newer.meaning || older.meaning || '',
      nuance: newer.nuance || older.nuance || '',
      examples:
        Array.isArray(newer.examples) && newer.examples.length > 0
          ? newer.examples
          : older.examples || [],
      grammarPoints:
        Array.isArray(newer.grammarPoints) && newer.grammarPoints.length > 0
          ? newer.grammarPoints
          : older.grammarPoints || [],
      phrases:
        Array.isArray(newer.phrases) && newer.phrases.length > 0
          ? newer.phrases
          : older.phrases || [],
      srs: bestSrs,
    };
  };

  for (const it of [...a.items, ...b.items]) {
    if (!it || !it.id || !it.text) continue;
    const itemTs = Math.max(
      Number(it.updatedAt || it.createdAt || 0),
      Number(it.srs?.lastReviewAt || 0)
    );
    if (deletedIds[it.id] && deletedIds[it.id] >= itemTs) continue;
    const prev = itemById.get(it.id);
    itemById.set(it.id, prev ? mergeTwoItems(prev, it) : { ...it });
  }

  // Secondary dedup across devices that independently saved the same word+sentence
  const byDedup = new Map();
  for (const it of itemById.values()) {
    const dk = makeItemDedupKey(it);
    const prev = byDedup.get(dk);
    byDedup.set(dk, prev ? mergeTwoItems(prev, it) : it);
  }

  merged.items = Array.from(byDedup.values()).sort(
    (x, y) => (y.createdAt || 0) - (x.createdAt || 0)
  );

  // Drop 0-second video ghosts (e.g. after deleting a mistaken session) that have zero saved items
  const savedVideoKeys = new Set(
    merged.items.map((it) => it?.videoKey || makeVideoKey(it?.platform, it?.videoId))
  );
  for (const [vk, v] of Object.entries(merged.videos)) {
    if ((Number(v?.totalSec) || 0) <= 0 && !savedVideoKeys.has(vk)) {
      delete merged.videos[vk];
    }
  }

  // 6. Merge per-language daily immersion goals (LWW per language key)
  const mergedGoals = {};
  const goalKeys = new Set([
    ...Object.keys(a.dailyGoals || {}),
    ...Object.keys(b.dailyGoals || {}),
  ]);
  for (const gk of goalKeys) {
    const ga = a.dailyGoals?.[gk];
    const gb = b.dailyGoals?.[gk];
    if (ga && !gb) {
      mergedGoals[gk] = { ...ga };
    } else if (!ga && gb) {
      mergedGoals[gk] = { ...gb };
    } else if (ga && gb) {
      mergedGoals[gk] = (Number(gb.updatedAt) || 0) >= (Number(ga.updatedAt) || 0) ? { ...gb } : { ...ga };
    }
  }
  merged.dailyGoals = mergedGoals;

  merged.updatedAt = Math.max(Number(a.updatedAt) || 0, Number(b.updatedAt) || 0);
  return merged;
}

export function getDueReviewItems(rawStore, options = {}) {
  const store = ensureStudyStore(rawStore);
  const now = typeof options.now === 'number' ? options.now : Date.now();
  const langFilter = options.langFilter && options.langFilter !== 'all'
    ? normalizeLangCode(options.langFilter)
    : 'all';
  const videoKey = options.videoKey || '';
  const includeAll = Boolean(options.includeAll);

  return store.items
    .filter((item) => {
      if (langFilter !== 'all' && normalizeLangCode(item.lang) !== langFilter) return false;
      if (videoKey && item.videoKey !== videoKey) return false;
      if (includeAll) return true;
      const dueAt = Number(item.srs?.nextReviewAt || 0);
      return dueAt <= now;
    })
    .sort((a, b) => (a.srs?.nextReviewAt || 0) - (b.srs?.nextReviewAt || 0));
}

export function groupLibraryByVideo(rawStore, options = {}) {
  const store = ensureStudyStore(rawStore);
  const now = typeof options.now === 'number' ? options.now : Date.now();
  const langFilter = options.langFilter && options.langFilter !== 'all'
    ? normalizeLangCode(options.langFilter)
    : 'all';
  const query = String(options.query || '').trim().toLowerCase();

  const map = new Map();

  for (const v of Object.values(store.videos)) {
    if (!v || !v.key) continue;
    map.set(v.key, {
      ...v,
      lang: normalizeLangCode(v.lang),
      items: [],
      wordCount: 0,
      sentenceCount: 0,
      grammarCount: 0,
      dueCount: 0,
      lastActivityAt: v.lastWatchedAt || v.firstWatchedAt || 0,
    });
  }

  for (const item of store.items) {
    const vKey = item.videoKey || makeVideoKey(item.platform, item.videoId);
    let group = map.get(vKey);
    if (!group) {
      group = {
        key: vKey,
        platform: item.platform || 'youtube',
        videoId: item.videoId || '',
        title: item.videoTitle || '未命名影片',
        url: item.videoUrl || '',
        lang: normalizeLangCode(item.lang),
        totalSec: 0,
        lastWatchedAt: item.createdAt || 0,
        items: [],
        wordCount: 0,
        sentenceCount: 0,
        grammarCount: 0,
        dueCount: 0,
        lastActivityAt: item.createdAt || 0,
      };
      map.set(vKey, group);
    }
    group.items.push(item);
    if (item.type === 'sentence') group.sentenceCount++;
    else if (item.type === 'grammar') group.grammarCount++;
    else group.wordCount++;
    if ((item.srs?.nextReviewAt || 0) <= now) group.dueCount++;
    group.lastActivityAt = Math.max(group.lastActivityAt, item.createdAt || 0);
  }

  const recountGroup = (g, items) => {
    let wordCount = 0;
    let sentenceCount = 0;
    let grammarCount = 0;
    let dueCount = 0;
    for (const it of items) {
      if (it.type === 'sentence') sentenceCount++;
      else if (it.type === 'grammar') grammarCount++;
      else wordCount++;
      if ((Number(it.srs?.nextReviewAt) || 0) <= now) dueCount++;
    }
    return {
      ...g,
      items,
      wordCount,
      sentenceCount,
      grammarCount,
      dueCount,
    };
  };

  let list = Array.from(map.values());

  if (langFilter !== 'all') {
    list = list
      .map((g) => {
        const filteredItems = g.items.filter((i) => normalizeLangCode(i.lang) === langFilter);
        if (g.lang !== langFilter && filteredItems.length === 0) return null;
        return recountGroup(g, filteredItems);
      })
      .filter(Boolean);
  }

  if (query) {
    list = list
      .map((g) => {
        const titleMatch = (g.title || '').toLowerCase().includes(query);
        const matchingItems = g.items.filter(
          (i) =>
            (i.text || '').toLowerCase().includes(query) ||
            (i.formula || '').toLowerCase().includes(query) ||
            (i.grammarKey || '').toLowerCase().includes(query) ||
            (i.lemma || '').toLowerCase().includes(query) ||
            (i.meaning || '').toLowerCase().includes(query) ||
            (i.nuance || '').toLowerCase().includes(query) ||
            (i.sentence || '').toLowerCase().includes(query) ||
            (i.sentenceTranslation || '').toLowerCase().includes(query) ||
            (i.note || '').toLowerCase().includes(query)
        );
        if (!titleMatch && matchingItems.length === 0) return null;
        return recountGroup(g, titleMatch ? g.items : matchingItems);
      })
      .filter(Boolean);
  }

  list.sort((a, b) => (b.lastActivityAt || 0) - (a.lastActivityAt || 0));
  return list;
}

/**
 * Groups saved grammar cards (and sentences with extracted grammarPoints) across ALL videos
 * into a unified cross-video Grammar Codex keyed by normalized (lang, grammarKey).
 */
export function groupLibraryByGrammar(rawStore, options = {}) {
  const store = ensureStudyStore(rawStore);
  const now = typeof options.now === 'number' ? options.now : Date.now();
  const langFilter =
    options.langFilter && options.langFilter !== 'all'
      ? normalizeLangCode(options.langFilter)
      : 'all';
  const query = String(options.query || '').trim().toLowerCase();
  const statusFilter = options.statusFilter || 'all';
  const categoryFilter =
    options.categoryFilter && options.categoryFilter !== 'all'
      ? normalizeGrammarCategory(options.categoryFilter) || 'all'
      : 'all';

  const groups = new Map();

  const addEntry = ({
    gKey,
    lang,
    pattern,
    formula,
    category,
    grammarTopic,
    meaning,
    nuance,
    item,
    sentence,
    sentenceTranslation,
    examples,
  }) => {
    if (!gKey || !pattern) return;
    if (langFilter !== 'all' && lang !== langFilter) return;

    const resolvedCat = inferGrammarCategory({
      category,
      pattern,
      formula,
      meaning,
      nuance,
      grammarTopic,
    });

    let entry = groups.get(gKey);
    if (!entry) {
      entry = {
        key: gKey,
        lang,
        pattern,
        formula: formula || '',
        category: resolvedCat,
        grammarTopic: grammarTopic || '',
        meaning: meaning || '',
        nuance: nuance || '',
        items: [],
        itemIdSet: new Set(),
        videoKeySet: new Set(),
        occurrences: [],
        occurrenceKeys: new Set(),
        examples: [],
        exampleKeys: new Set(),
        dueCount: 0,
        masteredCount: 0,
        lastSeenAt: 0,
      };
      groups.set(gKey, entry);
    }

    if (!entry.formula && formula) entry.formula = formula;
    if (!entry.grammarTopic && grammarTopic) entry.grammarTopic = grammarTopic;
    if (!entry.meaning && meaning) entry.meaning = meaning;
    if (!entry.nuance && nuance) entry.nuance = nuance;
    if (normalizeGrammarCategory(category)) {
      entry.category = resolvedCat;
    }
    if (item.type === 'grammar' && pattern.length > 0) {
      entry.pattern = pattern;
      if (formula) entry.formula = formula;
      if (grammarTopic) entry.grammarTopic = grammarTopic;
      if (meaning) entry.meaning = meaning;
      if (nuance) entry.nuance = nuance;
      if (normalizeGrammarCategory(category)) {
        entry.category = resolvedCat;
      }
    }

    if (item.id && !entry.itemIdSet.has(item.id)) {
      entry.itemIdSet.add(item.id);
      entry.items.push(item);
      const dueNow = Number(item.srs?.nextReviewAt || 0) <= now;
      const reps = Number(item.srs?.reps || 0);
      if (dueNow) entry.dueCount++;
      else if (reps >= 3) entry.masteredCount++;
    }

    const vKey = item.videoKey || makeVideoKey(item.platform, item.videoId);
    if (vKey) entry.videoKeySet.add(vKey);

    const occSentence = String(sentence || item.sentence || (item.type === 'sentence' ? item.text : ''))
      .replace(/(?:^|\s)>>+\s*/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const occKey = `${vKey}::${occSentence.toLowerCase()}::${Math.floor(Number(item.timestampSec) || 0)}`;
    if (occSentence && !entry.occurrenceKeys.has(occKey)) {
      entry.occurrenceKeys.add(occKey);
      entry.occurrences.push({
        itemId: item.id,
        itemType: item.type,
        platform: item.platform || 'youtube',
        videoId: item.videoId || '',
        videoTitle: item.videoTitle || item.videoId || '未命名影片',
        timestampSec: Math.max(0, Math.floor(Number(item.timestampSec) || 0)),
        sentence: occSentence,
        sentenceTranslation: String(
          sentenceTranslation || item.sentenceTranslation || (item.type === 'sentence' ? item.meaning : '')
        ).trim(),
        jumpUrl: buildVideoJumpUrl(item.platform, item.videoId, item.timestampSec),
        note: item.note || '',
        createdAt: Number(item.createdAt) || 0,
      });
    }

    for (const ex of Array.isArray(examples) ? examples : []) {
      const orig = String(ex?.original || '').trim();
      if (!orig) continue;
      const ek = orig.toLowerCase();
      if (!entry.exampleKeys.has(ek) && entry.examples.length < 4) {
        entry.exampleKeys.add(ek);
        entry.examples.push({
          original: orig,
          translation: String(ex?.translation || '').trim(),
        });
      }
    }

    entry.lastSeenAt = Math.max(entry.lastSeenAt, Number(item.updatedAt || item.createdAt) || 0);
  };

  for (const item of store.items) {
    if (!item) continue;
    const lang = normalizeLangCode(item.lang);
    if (item.type === 'grammar') {
      const gKey = normalizeGrammarKey(item.text, lang) || item.grammarKey;
      addEntry({
        gKey,
        lang,
        pattern: item.text,
        formula: item.formula || item.lemma || '',
        category: item.grammarCategory || '',
        grammarTopic: item.grammarTopic || '',
        meaning: item.meaning || '',
        nuance: item.nuance || '',
        item,
        sentence: item.sentence,
        sentenceTranslation: item.sentenceTranslation,
        examples: item.examples,
      });
    } else if (item.type === 'sentence' && Array.isArray(item.grammarPoints) && item.grammarPoints.length > 0) {
      for (const gp of item.grammarPoints) {
        const pat = String(gp?.pattern || '').trim();
        if (!pat) continue;
        const gKey = normalizeGrammarKey(pat, lang);
        addEntry({
          gKey,
          lang,
          pattern: pat,
          formula: gp.formula || pat,
          category: gp.category || '',
          grammarTopic: gp.grammarTopic || '',
          meaning: String(gp?.explanation || '').trim(),
          nuance: '',
          item,
          sentence: item.text,
          sentenceTranslation: item.meaning || item.sentenceTranslation,
          examples: [],
        });
      }
    }
  }

  let list = Array.from(groups.values()).map((e) => {
    e.occurrences.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const catId = normalizeGrammarCategory(e.category) || 'structure';
    return {
      key: e.key,
      lang: e.lang,
      pattern: e.pattern,
      formula: e.formula,
      category: catId,
      categoryLabel: getGrammarCategoryLabel(catId),
      grammarTopic: e.grammarTopic || '',
      meaning: e.meaning,
      nuance: e.nuance,
      items: e.items,
      itemIds: Array.from(e.itemIdSet),
      occurrences: e.occurrences,
      examples: e.examples,
      videoCount: e.videoKeySet.size,
      dueCount: e.dueCount,
      masteredCount: e.masteredCount,
      lastSeenAt: e.lastSeenAt,
    };
  });

  if (categoryFilter && categoryFilter !== 'all') {
    list = list.filter((g) => g.category === categoryFilter);
  }

  if (statusFilter && statusFilter !== 'all') {
    list = list.filter((g) => {
      if (statusFilter === 'due') return g.dueCount > 0;
      if (statusFilter === 'mastered') return g.dueCount === 0 && g.masteredCount >= g.items.length && g.items.length > 0;
      if (statusFilter === 'learning') return g.dueCount === 0 && g.masteredCount < g.items.length;
      return true;
    });
  }

  if (query) {
    list = list.filter(
      (g) =>
        g.pattern.toLowerCase().includes(query) ||
        g.formula.toLowerCase().includes(query) ||
        g.categoryLabel.toLowerCase().includes(query) ||
        g.grammarTopic.toLowerCase().includes(query) ||
        g.meaning.toLowerCase().includes(query) ||
        g.nuance.toLowerCase().includes(query) ||
        g.occurrences.some(
          (o) =>
            o.sentence.toLowerCase().includes(query) ||
            o.sentenceTranslation.toLowerCase().includes(query) ||
            o.videoTitle.toLowerCase().includes(query)
        )
    );
  }

  list.sort((a, b) => {
    if (b.occurrences.length !== a.occurrences.length) {
      return b.occurrences.length - a.occurrences.length;
    }
    return (b.lastSeenAt || 0) - (a.lastSeenAt || 0);
  });

  return list;
}

const SPACELESS_CHAR_RE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const WORD_CHAR_EDGE_RE = /[\p{L}\p{N}\p{M}]/u;

export function buildClozeSentence(sentence, targetWord) {
  const s = String(sentence || '').normalize('NFC').trim();
  const w = String(targetWord || '').normalize('NFC').trim();
  if (!s || !w) return s;
  const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const chars = Array.from(w);
  const firstChar = chars[0] || '';
  const lastChar = chars[chars.length - 1] || '';
  const useLeadingBoundary =
    WORD_CHAR_EDGE_RE.test(firstChar) && !SPACELESS_CHAR_RE.test(firstChar);
  const useTrailingBoundary =
    WORD_CHAR_EDGE_RE.test(lastChar) && !SPACELESS_CHAR_RE.test(lastChar);

  if (useLeadingBoundary || useTrailingBoundary) {
    const prefix = useLeadingBoundary ? '(?<![\\p{L}\\p{N}\\p{M}])' : '';
    const suffix = useTrailingBoundary ? '(?![\\p{L}\\p{N}\\p{M}])' : '';
    const boundaryRe = new RegExp(`${prefix}${escaped}${suffix}`, 'giu');
    const replaced = s.replace(boundaryRe, '______');
    if (replaced !== s) return replaced;
  }

  const fallbackRe = new RegExp(escaped, 'giu');
  const replaced = s.replace(fallbackRe, '______');
  return replaced;
}

export function formatDurationZh(totalSec) {
  const sec = Math.max(0, Math.round(Number(totalSec) || 0));
  if (sec < 60) return `${sec} 秒`;
  const totalMin = Math.floor(sec / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} 分鐘`;
  return m > 0 ? `${h} 小時 ${m} 分` : `${h} 小時`;
}

export function formatCompactDuration(totalSec) {
  const sec = Math.max(0, Math.round(Number(totalSec) || 0));
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return h > 0 ? `${h}h${rem > 0 ? `${rem}m` : ''}` : `${m}m`;
}

// --- Exporters (Anki CSV, Markdown Notes, JSON Backup) ---

function escapeHtmlForAnki(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function csvCell(val) {
  let raw = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(raw)) {
    raw = `'${raw}`;
  }
  const str = escapeHtmlForAnki(raw).replace(/\r?\n/g, '<br>');
  return `"${str.replace(/"/g, '""')}"`;
}

export function exportItemsToAnkiCsv(items) {
  const header = ['Front', 'Back', 'Context', 'Source', 'Tags'].map(csvCell).join(',');
  const rows = (Array.isArray(items) ? items : []).map((it) => {
    const front =
      it.type === 'word'
        ? `${it.text}${it.phonetic ? ` [${it.phonetic}]` : ''}`
        : it.type === 'grammar'
          ? `${it.text}${it.formula && it.formula !== it.text ? ` (${it.formula})` : ''}`
          : it.text;
    const backParts = [
      it.meaning,
      it.nuance ? `說明：${it.nuance}` : '',
      it.note ? `筆記：${it.note}` : '',
    ].filter(Boolean);
    const context =
      (it.type === 'word' || it.type === 'grammar') && it.sentence
        ? `${it.sentence}\n${it.sentenceTranslation || ''}`.trim()
        : it.sentenceTranslation || '';
    const jumpUrl = buildVideoJumpUrl(it.platform, it.videoId, it.timestampSec);
    const source = jumpUrl
      ? `${it.videoTitle || ''} (${jumpUrl})`.trim()
      : String(it.videoTitle || '').trim();
    const tags = `sublite ${it.lang || 'lang'} ${it.type || 'word'}`;
    return [front, backParts.join('\n'), context, source, tags].map(csvCell).join(',');
  });
  return '\uFEFF' + [header, ...rows].join('\n');
}

function mdOneLine(val) {
  return String(val ?? '').replace(/\r?\n+/g, ' ').trim();
}

export function exportLibraryToMarkdown(rawStore) {
  const groups = groupLibraryByVideo(rawStore).filter((g) => g.items.length > 0);
  const lines = ['# SubLite 語言學習筆記', ''];
  if (groups.length === 0) {
    lines.push('尚無收藏的單字或句型。');
    return lines.join('\n');
  }

  for (const g of groups) {
    const platformLabel = g.platform === 'netflix' ? 'Netflix' : 'YouTube';
    lines.push(`## ${mdOneLine(g.title)} (${platformLabel} · ${getLangDisplayName(g.lang)})`);
    const safeGroupUrl = mdOneLine(g.url);
    if (/^https?:\/\//i.test(safeGroupUrl)) lines.push(`- 影片連結：${safeGroupUrl}`);
    if (g.totalSec > 0) lines.push(`- 累計學習：${formatDurationZh(g.totalSec)}`);
    lines.push('');

    const words = g.items.filter((i) => i.type === 'word');
    const grammars = g.items.filter((i) => i.type === 'grammar');
    const sentences = g.items.filter((i) => i.type === 'sentence');

    if (grammars.length > 0) {
      lines.push('### 實用文法句型');
      for (const gm of grammars) {
        const jump = buildVideoJumpUrl(gm.platform, gm.videoId, gm.timestampSec);
        const jumpSuffix = /^https?:\/\//i.test(jump) ? ` ([跳轉](${jump}))` : '';
        const formulaPart = gm.formula && gm.formula !== gm.text ? ` \`${mdOneLine(gm.formula)}\`` : '';
        lines.push(`- **${mdOneLine(gm.text)}**${formulaPart}：${mdOneLine(gm.meaning)}`);
        if (gm.nuance) lines.push(`  - 用法：${mdOneLine(gm.nuance)}`);
        if (gm.sentence) {
          const gTrans = mdOneLine(gm.sentenceTranslation);
          lines.push(`  - 原片例句：${mdOneLine(gm.sentence)}${gTrans ? ` / ${gTrans}` : ''}${jumpSuffix}`);
        }
        if (gm.note) lines.push(`  - 筆記：${mdOneLine(gm.note)}`);
      }
      lines.push('');
    }

    if (words.length > 0) {
      lines.push('### 收藏單字');
      for (const w of words) {
        const jump = buildVideoJumpUrl(w.platform, w.videoId, w.timestampSec);
        const jumpSuffix = /^https?:\/\//i.test(jump) ? ` ([跳轉](${jump}))` : '';
        const wPos = mdOneLine(w.pos);
        const wNuance = mdOneLine(w.nuance);
        lines.push(
          `- **${mdOneLine(w.text)}**${wPos ? `（${wPos}）` : ''}：${mdOneLine(w.meaning)}${
            wNuance ? ` — ${wNuance}` : ''
          }`
        );
        const wSentence = mdOneLine(w.sentence);
        if (wSentence) {
          const wTrans = mdOneLine(w.sentenceTranslation);
          lines.push(`  - 原句：${wSentence}${wTrans ? ` / ${wTrans}` : ''}${jumpSuffix}`);
        }
        const wNote = mdOneLine(w.note);
        if (wNote) lines.push(`  - 筆記：${wNote}`);
      }
      lines.push('');
    }

    if (sentences.length > 0) {
      lines.push('### 收藏句型');
      for (const s of sentences) {
        const jump = buildVideoJumpUrl(s.platform, s.videoId, s.timestampSec);
        const jumpSuffix = /^https?:\/\//i.test(jump) ? ` ([跳轉](${jump}))` : '';
        lines.push(`- **${mdOneLine(s.text)}**${jumpSuffix}`);
        const sMeaning = mdOneLine(s.meaning);
        if (sMeaning) lines.push(`  - 翻譯：${sMeaning}`);
        for (const gp of s.grammarPoints || []) {
          lines.push(`  - 文法 **${mdOneLine(gp.pattern)}**：${mdOneLine(gp.explanation)}`);
        }
        const sNote = mdOneLine(s.note);
        if (sNote) lines.push(`  - 筆記：${sNote}`);
      }
      lines.push('');
    }
  }
  return lines.join('\n');
}

const NOVELTY_OR_ROBOTIC_VOICE_RE =
  /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|kathy|ralph|princess|agnes|bruce|vicki|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|eloquence|espeak)\b/i;

const PREMIUM_VOICE_RE = /\b(premium|enhanced|neural|natural|online|siri)\b/i;

const PREFERRED_VOICE_NAMES_BY_LANG = {
  en: /\b(samantha|alex|ava|allison|nicky|aaron|daniel|karen|moira|tessa|zoe|serena|susan|tom|evan)\b/i,
  ko: /\b(yuna|sora|min-?seo|sun-?hi|ji-?min|in-?joon)\b/i,
  ja: /\b(kyoko|otoya|hattori|o-?ren|nanami|keita|haruka)\b/i,
  zh: /\b(mei-?jia|ting-?ting|sin-?ji|hsiao-?chen|yun-?jhe|shanshan)\b/i,
  es: /\b(monica|paulina|jorge|marisol|lucia|elena)\b/i,
  fr: /\b(thomas|amelie|audrey|aurelie|denise|henri)\b/i,
  de: /\b(anna|helena|martin|petra|katja|conrad)\b/i,
  it: /\b(alice|federica|luca|elsa|diego)\b/i,
  pt: /\b(luciana|joana|francisca|antonio)\b/i,
};

/**
 * Selects the clearest, most natural human TTS voice for a locale,
 * strictly avoiding macOS novelty/comedy/Eloquence voices (Albert, Bad News, Boing, Eddy, etc.).
 */
export function pickBestTtsVoice(voices, locale = 'en-US') {
  const list = Array.isArray(voices) ? voices : [];
  if (list.length === 0) return null;

  const lowerLocale = String(locale || 'en-US').trim().toLowerCase().replace(/_/g, '-');
  const base = lowerLocale.split('-')[0];

  const candidates = list.filter((v) => {
    const vl = String(v?.lang || '').trim().toLowerCase().replace(/_/g, '-');
    return vl === lowerLocale || vl.startsWith(`${base}-`) || vl === base;
  });
  if (candidates.length === 0) return null;

  const langPrefRe = PREFERRED_VOICE_NAMES_BY_LANG[base] || null;
  let best = null;
  let bestScore = -Infinity;

  for (const v of candidates) {
    const vl = String(v?.lang || '').trim().toLowerCase().replace(/_/g, '-');
    const name = String(v?.name || '').trim();
    let score = 0;

    if (vl === lowerLocale) score += 40;
    else if (vl.startsWith(`${base}-`)) score += 18;
    else score += 10;

    if (NOVELTY_OR_ROBOTIC_VOICE_RE.test(name)) {
      score -= 220;
    } else {
      if (PREMIUM_VOICE_RE.test(name)) score += 60;
      if (/^google\b/i.test(name) || /microsoft\b.*\bonline\b/i.test(name)) score += 55;
      if (langPrefRe && langPrefRe.test(name)) score += 45;
      if (v.default) score += 8;
      if (v.localService) score += 2;
    }

    if (score > bestScore) {
      bestScore = score;
      best = v;
    }
  }

  return best;
}

/**
 * Returns natural speakable text for a saved item or Grammar Codex entry
 * (avoids reading grammar formula symbols like "+ V-ing" or "-(으)ㄹ" literally).
 */
export function getSpeakableItemText(itemOrGroup) {
  if (!itemOrGroup || typeof itemOrGroup !== 'object') return '';
  const clean = (s) =>
    String(s || '')
      .replace(/(?:^|\s)>>+\s*/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  // Grammar Codex group object
  if (Array.isArray(itemOrGroup.occurrences)) {
    const exOrig = clean(itemOrGroup.examples?.[0]?.original);
    if (exOrig) return exOrig;
    const occSent = clean(itemOrGroup.occurrences[0]?.sentence);
    if (occSent) return occSent;
    return clean(itemOrGroup.pattern);
  }

  // Grammar item
  if (itemOrGroup.type === 'grammar') {
    const exOrig = clean(itemOrGroup.examples?.[0]?.original);
    if (exOrig) return exOrig;
    const sent = clean(itemOrGroup.sentence);
    if (sent) return sent;
    return clean(itemOrGroup.text)
      .replace(/\+\s*(?:v(?:-?ing|pp|\.?)|p\.?p\.?|原形動詞|動詞|名詞|形容詞)/giu, '')
      .replace(/[()（）~～+]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  return clean(itemOrGroup.text);
}

/**
 * Picks a clean AI-generated everyday example sentence for Flashcard / Cloze review.
 * Never falls back to raw video ASR captions (`card.sentence`), keeping review cards crisp and complete.
 */
export function pickReviewExample(card, preferredIndex = 0, { forCloze = false } = {}) {
  if (!card || typeof card !== 'object') return null;
  const rawList = Array.isArray(card.examples) ? card.examples : [];
  const valid = rawList
    .filter((ex) => ex && typeof ex.original === 'string' && ex.original.trim().length > 0)
    .map((ex) => ({
      original: String(ex.original).replace(/\s+/g, ' ').trim(),
      translation: String(ex.translation || '').replace(/\s+/g, ' ').trim(),
    }));
  if (valid.length === 0) return null;

  const targetText = String(card.text || '').trim();
  const targetLemma = String(card.lemma || '').trim();
  const safeIdx = Number.isFinite(Number(preferredIndex)) ? Math.max(0, Math.floor(Number(preferredIndex))) : 0;

  if (forCloze && card.type !== 'sentence' && targetText) {
    const candidates = [targetText];
    if (targetLemma && targetLemma.toLowerCase() !== targetText.toLowerCase()) {
      candidates.push(targetLemma);
    }
    if (card.type === 'grammar') {
      const anchor = targetText
        .replace(/\+\s*(?:v(?:-?ing|pp|\.?)|p\.?p\.?|n\.?|adj\.?|adv\.?|原形動詞|動詞|名詞|形容詞|子句|句子)/giu, '')
        .replace(/[()（）~～+\/]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (anchor.length >= 3 && !candidates.includes(anchor)) {
        candidates.push(anchor);
      }
    }

    const clozeMatches = [];
    for (let i = 0; i < valid.length; i++) {
      const ex = valid[i];
      let clozed = ex.original;
      for (const cand of candidates) {
        const attempt = buildClozeSentence(ex.original, cand);
        if (attempt !== ex.original) {
          clozed = attempt;
          break;
        }
      }
      if (clozed !== ex.original) {
        clozeMatches.push({ ...ex, clozed, index: i });
      }
    }
    if (clozeMatches.length > 0) {
      const pick = clozeMatches[safeIdx % clozeMatches.length];
      return {
        original: pick.original,
        translation: pick.translation,
        clozed: pick.clozed,
        index: pick.index,
        total: valid.length,
        clozeCount: clozeMatches.length,
      };
    }
    return null;
  }

  const pickIdx = safeIdx % valid.length;
  const pick = valid[pickIdx];
  return {
    original: pick.original,
    translation: pick.translation,
    clozed: targetText ? buildClozeSentence(pick.original, targetText) : pick.original,
    index: pickIdx,
    total: valid.length,
    clozeCount: valid.length,
  };
}

/**
 * Single source of truth for whether a saved SRS item is currently Mastered ("已熟練").
 */
export function isItemMastered(item, now = Date.now()) {
  const reps = Number(item?.srs?.reps || 0);
  const nextReviewAt = Number(item?.srs?.nextReviewAt || 0);
  return reps >= 3 && nextReviewAt > now;
}

/**
 * Normalizes a subtitle sentence for cross-video matching (strips speaker chevrons,
 * extra spaces, and outer punctuation, lowercases).
 */
export function normalizeSentenceKeyForMatch(text) {
  return String(text || '')
    .replace(/(?:^|\s)>>+\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[「『"“”'‘’(\[（【]+|[.!?。！？,，…~「『"“”'‘’)\]）】]+$/g, '')
    .trim()
    .toLowerCase();
}

/**
 * Builds a lightweight cross-video vocabulary & sentence index from ALL saved items
 * so words/phrases/sentences learned in Video A automatically highlight in Video B.
 */
export function buildCrossVideoKnownIndex(rawStore, { lang = '', now = Date.now() } = {}) {
  const store = ensureStudyStore(rawStore);
  const filterLang = lang && lang !== 'all' ? normalizeLangCode(lang) : '';
  const useLangFilter = Boolean(filterLang && filterLang !== 'unknown');

  const wordMap = new Map();
  const sentMap = new Map();

  const registerWordTerm = (rawTerm, item) => {
    const term = String(rawTerm || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!term) return;
    // Ignore 1-char ASCII noise (e.g. "a", "i") unless non-ASCII (e.g. single CJK/Kana/Hangul word)
    if (term.length < 2 && /^[\x00-\x7F]+$/.test(term)) return;

    const status = isItemMastered(item, now) ? 'mastered' : 'learning';
    const meaning = String(item.meaning || '').replace(/\s+/g, ' ').trim();
    const freshness = Math.max(
      Number(item.srs?.lastReviewAt || 0),
      Number(item.updatedAt || item.createdAt || 0)
    );
    const prev = wordMap.get(term);
    if (!prev) {
      wordMap.set(term, { term, status, meaning, freshness });
      return;
    }
    if (freshness >= prev.freshness) {
      wordMap.set(term, {
        term,
        status,
        meaning: meaning || prev.meaning,
        freshness,
      });
    } else if (!prev.meaning && meaning) {
      prev.meaning = meaning;
    }
  };

  for (const item of store.items) {
    if (!item || !item.text) continue;
    if (useLangFilter) {
      const itemLang = normalizeLangCode(item.lang);
      if (itemLang && itemLang !== 'unknown' && itemLang !== filterLang) continue;
    }

    if (item.type === 'word') {
      registerWordTerm(item.text, item);
      if (item.lemma && String(item.lemma).trim().toLowerCase() !== String(item.text).trim().toLowerCase()) {
        registerWordTerm(item.lemma, item);
      }
    } else if (item.type === 'sentence') {
      const key = normalizeSentenceKeyForMatch(item.text);
      if (!key) continue;
      const status = isItemMastered(item, now) ? 'mastered' : 'learning';
      const meaning = String(item.meaning || item.sentenceTranslation || '').replace(/\s+/g, ' ').trim();
      const freshness = Math.max(
        Number(item.srs?.lastReviewAt || 0),
        Number(item.updatedAt || item.createdAt || 0)
      );
      const prev = sentMap.get(key);
      if (!prev || freshness >= prev.freshness) {
        sentMap.set(key, { key, status, meaning: meaning || prev?.meaning || '', freshness });
      }
    }
  }

  return {
    words: Array.from(wordMap.values()).map(({ term, status, meaning }) => ({
      term,
      status,
      meaning,
    })),
    sentences: Array.from(sentMap.values()).map(({ key, status, meaning }) => ({
      key,
      status,
      meaning,
    })),
  };
}

/**
 * Resolves a single lowercased token against a Map<term, entry>, with safe English
 * inflection fallback (plural -s/-es/-ies, past -ed/-ied, progressive -ing).
 */
export function resolveKnownWordEntry(wordLower, singleMap) {
  const w = String(wordLower || '').trim().toLowerCase();
  if (!w || !singleMap || singleMap.size === 0) return null;
  const direct = singleMap.get(w);
  if (direct) return direct;

  if (!/^[a-z]{4,}$/.test(w)) return null;
  const len = w.length;
  const candidates = [];
  if (len >= 5 && w.endsWith('ies')) candidates.push(w.slice(0, -3) + 'y');
  if (len >= 5 && w.endsWith('ied')) candidates.push(w.slice(0, -3) + 'y');
  if (len >= 5 && w.endsWith('es')) {
    candidates.push(w.slice(0, -2));
    candidates.push(w.slice(0, -1));
  }
  if (len >= 4 && w.endsWith('s') && !w.endsWith('ss')) {
    candidates.push(w.slice(0, -1));
  }
  if (len >= 5 && w.endsWith('ed')) {
    candidates.push(w.slice(0, -2));
    candidates.push(w.slice(0, -1));
    if (len >= 6 && w[len - 3] === w[len - 4]) candidates.push(w.slice(0, -3));
  }
  if (len >= 6 && w.endsWith('ing')) {
    candidates.push(w.slice(0, -3));
    candidates.push(w.slice(0, -3) + 'e');
    if (len >= 7 && w[len - 4] === w[len - 5]) candidates.push(w.slice(0, -4));
  }

  for (const cand of candidates) {
    if (cand.length < 3) continue;
    const hit = singleMap.get(cand);
    if (hit) return hit;
  }
  return null;
}
