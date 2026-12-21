import {
  ensureStudyStore,
  mergeStudyStores,
  recordStudyHeartbeat,
  reassignRecentVideoLang,
  purgeLangStudyTime,
  removeStudySession,
  getDailyGoalMinutes,
  setDailyGoalMinutes,
  upsertSavedItem,
  removeSavedItem,
  removeSavedItems,
  updateSavedItemNote,
  reviewItemSrs,
  getDueReviewItems,
  groupLibraryByVideo,
  groupLibraryByGrammar,
  normalizeGrammarKey,
  GRAMMAR_CATEGORIES,
  getGrammarCategoryLabel,
  inferGrammarCategory,
  countGrammarCategories,
  dedupeExtractedGrammarPatterns,
  pickBestTtsVoice,
  getSpeakableItemText,
  pickReviewExample,
  buildCrossVideoKnownIndex,
  resolveKnownWordEntry,
  normalizeSentenceKeyForMatch,
  computeStudyAnalytics,
  computeStreakDays,
  buildVideoJumpUrl,
  buildClozeSentence,
  formatDurationZh,
  getLangDisplayName,
  exportItemsToAnkiCsv,
  exportLibraryToMarkdown,
  toLocalDateKey,
  normalizeLangCode,
} from './core/study-store.js';
import {
  JOB_TIERS,
  computeLanguageRpgProfile,
  detectLevelUp,
} from './core/rpg-level.js';
import {
  syncWithGist,
  pushToGist,
  syncWithLocalServer,
  buildPairingUrl,
  parsePairingHash,
} from './core/cloud-sync.js';
import {
  buildReviewReminderMessage,
  sendExternalNotification,
} from './core/notifier.js';
import {
  DEFAULT_MODEL,
  DEFAULT_GROQ_MODEL,
  getLowLatencyThinkingConfig,
  applyGroqModelToRequest,
  buildAiFallbackPlan,
  classifyFallbackAction,
  createAiRouteHealthTracker,
  buildBatchTranslateRequest,
  validateBatchTranslations,
  buildWordLookupRequest,
  buildSentenceExplainRequest,
  buildContextChatRequest,
  buildReviewQuizRequest,
  buildReviewExamplesRequest,
  buildVideoGrammarExtractRequest,
  buildGrammarDrillRequest,
  buildTranscribeVideoChunkRequest,
  normalizeTranscribedChunk,
  parseGeminiJsonResponse,
  parseGeminiTextResponse,
  classifyGeminiError,
  buildGroqBatchTranslateRequest,
  buildGroqWordLookupRequest,
  buildGroqSentenceExplainRequest,
  buildGroqContextChatRequest,
  buildGroqReviewQuizRequest,
  buildGroqReviewExamplesRequest,
  buildGroqVideoGrammarExtractRequest,
  buildGroqGrammarDrillRequest,
  parseGroqResponse,
  classifyGroqError,
} from './core/gemini-protocol.js';

const {
  parseTimedText,
  alignTranslationCues,
  planTranslationBatches,
  planTranscribeChunks,
  mergeTranscriptChunks,
  formatTimestamp,
} = globalThis.SubLite.SubtitleParser;
const { tokenizeText } = globalThis.SubLite.Tokenizer;
const { PlaybackController } = globalThis.SubLite.PlaybackController;

const CONFIG_KEY = 'sublite_pwa_config_v1';
const THEME_KEY = 'sublite_ui_theme';
const ACCENT_KEY = 'sublite_ui_accent';
const STORE_KEY = 'sublite_pwa_study_v1';
const SUB_CACHE_KEY = 'sublite_pwa_subcache_v1';
const GRAMMAR_CACHE_KEY = 'sublite_pwa_grammar_v3';
const RPG_SEEN_LEVELS_KEY = 'sublite_pwa_rpg_seen_levels_v1';
const MAX_CACHED_SUB_VIDEOS = 12;
const MAX_CACHED_GRAMMAR_VIDEOS = 24;
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const GROQ_BASE = 'https://api.groq.com/openai/v1';

const TTS_LOCALE = {
  ko: 'ko-KR',
  ja: 'ja-JP',
  en: 'en-US',
  zh: 'zh-TW',
  es: 'es-ES',
  fr: 'fr-FR',
  de: 'de-DE',
  pt: 'pt-BR',
  it: 'it-IT',
  id: 'id-ID',
  th: 'th-TH',
  vi: 'vi-VN',
  ru: 'ru-RU',
  ar: 'ar-SA',
  hi: 'hi-IN',
  tr: 'tr-TR',
  nl: 'nl-NL',
  pl: 'pl-PL',
  uk: 'uk-UA',
  ms: 'ms-MY',
  tl: 'fil-PH',
  fil: 'fil-PH',
  sv: 'sv-SE',
  el: 'el-GR',
  he: 'he-IL',
  iw: 'he-IL',
};

const DEFAULT_CONFIG = {
  provider: 'gemini',
  apiKey: '',
  model: DEFAULT_MODEL,
  groqApiKey: '',
  groqModel: DEFAULT_GROQ_MODEL,
  targetLang: 'zh-Hant',
  gistToken: '',
  gistId: '',
  serverUrl: '',
  notifyChannel: 'ntfy',
  ntfyTopic: '',
  discordWebhook: '',
  telegramBotToken: '',
  telegramChatId: '',
  lastSyncAt: 0,
};

function loadConfig() {
  try {
    const raw = JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}');
    return { ...DEFAULT_CONFIG, ...(raw && typeof raw === 'object' ? raw : {}) };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

function safeLocalStorageSet(key, serializedValue) {
  try {
    localStorage.setItem(key, serializedValue);
    return true;
  } catch (err) {
    // On QuotaExceededError, evict oldest cached subtitles and retry cleanly
    try {
      const cacheMap = loadSubCacheMap();
      const sortedKeys = Object.keys(cacheMap).sort(
        (a, b) => (cacheMap[a]?.updatedAt || 0) - (cacheMap[b]?.updatedAt || 0)
      );
      while (sortedKeys.length > 0) {
        const oldest = sortedKeys.shift();
        delete cacheMap[oldest];
        try {
          if (Object.keys(cacheMap).length === 0) {
            localStorage.removeItem(SUB_CACHE_KEY);
          } else {
            localStorage.setItem(SUB_CACHE_KEY, JSON.stringify(cacheMap));
          }
          localStorage.setItem(key, serializedValue);
          return true;
        } catch {
          // Continue evicting older cached subtitles
        }
      }
      localStorage.removeItem(SUB_CACHE_KEY);
      localStorage.setItem(key, serializedValue);
      return true;
    } catch {
      if (typeof showToast === 'function' && toastEl) {
        showToast('瀏覽器儲存空間不足，建議先匯出 JSON 備份或清理快取');
      }
      return false;
    }
  }
}

function saveConfig() {
  safeLocalStorageSet(CONFIG_KEY, JSON.stringify(state.config));
}

function loadStore() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    return ensureStudyStore(raw);
  } catch {
    return ensureStudyStore(null);
  }
}

function saveStore(triggerAutoSync = true) {
  safeLocalStorageSet(STORE_KEY, JSON.stringify(state.store));
  updateGlobalBadges();
  syncWatchNotesUI();
  if (triggerAutoSync) scheduleAutoSync();
}

function loadSubCacheMap() {
  try {
    const raw = JSON.parse(localStorage.getItem(SUB_CACHE_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function getCachedWatchSub(videoId, targetLang) {
  if (!videoId) return null;
  const map = loadSubCacheMap();
  return map[`${videoId}::${targetLang || 'zh-Hant'}`] || null;
}

function saveCachedWatchSub(videoId, targetLang, entry) {
  if (!videoId || !entry) return;
  try {
    const map = loadSubCacheMap();
    const key = `${videoId}::${targetLang || 'zh-Hant'}`;
    map[key] = { ...entry, updatedAt: Date.now() };
    const keys = Object.keys(map);
    if (keys.length > MAX_CACHED_SUB_VIDEOS) {
      keys
        .sort((a, b) => (map[a]?.updatedAt || 0) - (map[b]?.updatedAt || 0))
        .slice(0, keys.length - MAX_CACHED_SUB_VIDEOS)
        .forEach((k) => delete map[k]);
    }
    localStorage.setItem(SUB_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota overflow cleanly
  }
}

const state = {
  config: loadConfig(),
  store: loadStore(),
  activeTab: 'review',
  syncing: false,
  syncQueued: false,
  serverEngineCache: {},
  // Review state
  reviewLang: 'all',
  reviewVideoKey: '',
  reviewMode: 'flashcard',
  reviewIncludeAll: false,
  reviewCustomIds: null,
  reviewQueue: [],
  reviewIndex: 0,
  reviewFlipped: false,
  reviewGraded: 0,
  gradingInFlight: false,
  reviewExampleIdxById: {},
  reviewExampleLoadingId: '',
  reviewExampleTriedIds: new Set(),
  reviewExampleErrorById: {},
  quizLoading: false,
  quizError: '',
  quizQuestions: [],
  quizAnswers: {},
  quizReqSeq: 0,
  grammarDrillLoading: false,
  grammarDrillError: '',
  grammarDrillQuestions: [],
  grammarDrillAnswers: {},
  grammarDrillGradedKeys: {},
  grammarDrillReqSeq: 0,
  grammarDrillFocusKey: '',
  grammarDrillFocusCat: '',
  // Library state
  libQuery: '',
  libLang: 'all',
  libView: 'video', // 'video' | 'grammar' | 'flat'
  libType: 'all', // 'all' | 'word' | 'sentence' | 'grammar'
  libGrammarCat: 'all',
  libStatus: 'all', // 'all' | 'due' | 'learning' | 'mastered'
  libMaskMeaning: false,
  libExpandAll: false,
  libSelectMode: false,
  libVisibleItemIds: [],
  selectedItems: new Set(),
  expandedItems: new Set(),
  revealedItems: new Set(),
  collapsedVideos: new Set(),
  // Stats state
  statsLang: 'all',
  statsDays: 7, // 7 | 14 | 30 | 'custom'
  statsCustomStart: '',
  statsCustomEnd: '',
  statsChartMode: 'daily', // 'daily' | 'hourly'
  statsGoalEditing: false,
  statsGoalEditLang: 'all',
  // Watch YouTube state
  ytApiReady: false,
  ytPlayer: null,
  watchVideoId: '',
  watchTitle: '',
  watchDurationSec: 0,
  watchTracks: [],
  watchActiveTrack: null,
  watchSourceLang: '',
  watchCues: [],
  watchAutoPause: false,
  watchHideAll: false,
  watchHideTrans: false,
  watchHideOrig: false,
  watchFollow: true,
  watchSearch: '',
  watchLastCueId: null,
  watchDisplayedCueIndex: -1,
  watchSeekLockUntil: 0,
  watchTranslating: false,
  watchTranslateRunId: 0,
  watchTranscribeRunId: 0,
  watchTranscribing: false,
  watchAiChunks: {},
  watchAiCompleted: false,
  watchTranscribeModel: '',
  watchTimerLang: '',
  watchPendingSec: 0,
  watchFlushedOnce: false,
  watchSessionToken: 0,
  watchPhraseMode: false,
  watchPhraseStartIdx: -1,
  watchPhraseSelection: null,
  watchAsideTab: 'transcript', // 'transcript' | 'notes' | 'grammar'
  watchNotesMask: false,
  watchActiveNoteId: '',
  watchGrammarLoading: false,
  watchGrammarError: '',
  watchGrammarPatterns: [],
  watchGrammarReqSeq: 0,
  // Bottom Sheet AI lookup state
  sheetOpen: false,
  sheetTab: 'word',
  sheetCue: null,
  sheetWord: '',
  sheetWordData: null,
  sheetWordLoading: false,
  sheetWordError: '',
  sheetSentData: null,
  sheetSentLoading: false,
  sheetSentError: '',
  sheetChatMsgs: [],
  sheetChatLoading: false,
  sheetChatError: '',
  sheetReqSeq: 0,
  wasPlayingBeforeSheet: false,
};

const controller = new PlaybackController();

// --- DOM References ---
const pwaShellEl = document.getElementById('pwaShell');
const pwaLiveRegionEl = document.getElementById('pwaLiveRegion');
const headerTimerTagEl = document.getElementById('headerTimerTag');
const desktopNavEl = document.getElementById('desktopNav');
const bottomNavEl = document.getElementById('bottomNav');
const deskBadgeDueEl = document.getElementById('deskBadgeDue');
const deskBadgeLibEl = document.getElementById('deskBadgeLib');
const mobBadgeDueEl = document.getElementById('mobBadgeDue');
const syncNowBtnEl = document.getElementById('syncNowBtn');
const syncTextEl = document.getElementById('syncText');
const toastEl = document.getElementById('toast');

const views = {
  review: document.getElementById('view-review'),
  watch: document.getElementById('view-watch'),
  library: document.getElementById('view-library'),
  stats: document.getElementById('view-stats'),
  settings: document.getElementById('view-settings'),
};

// Review refs
const heroDueTitleEl = document.getElementById('heroDueTitle');
const heroDueSubEl = document.getElementById('heroDueSub');
const heroStreakNumEl = document.getElementById('heroStreakNum');
const reviewLangSelectEl = document.getElementById('reviewLangSelect');
const reviewVideoSelectEl = document.getElementById('reviewVideoSelect');
const reviewModeGroupEl = document.getElementById('reviewModeGroup');
const reviewStageEl = document.getElementById('reviewStage');

// Watch refs
const ytLoadFormEl = document.getElementById('ytLoadForm');
const ytUrlInputEl = document.getElementById('ytUrlInput');
const ytPasteBtnEl = document.getElementById('ytPasteBtn');
const recentVideoChipsEl = document.getElementById('recentVideoChips');
const watchLayoutEl = document.getElementById('watchLayout');
const watchVideoTitleEl = document.getElementById('watchVideoTitle');
const watchEmptyCardEl = document.getElementById('watchEmptyCard');
const watchSubBoxEl = document.getElementById('watchSubBox');
const watchOrigLineEl = document.getElementById('watchOrigLine');
const watchTransLineEl = document.getElementById('watchTransLine');
const watchPhraseBarEl = document.getElementById('watchPhraseBar');
const watchPhraseTextEl = document.getElementById('watchPhraseText');
const watchPhraseSaveBtnEl = document.getElementById('watchPhraseSaveBtn');
const watchPhraseLookupBtnEl = document.getElementById('watchPhraseLookupBtn');
const watchPhraseCancelBtnEl = document.getElementById('watchPhraseCancelBtn');
const btnPhraseModeEl = document.getElementById('btnPhraseMode');
const watchStatusTextEl = document.getElementById('watchStatusText');
const watchTimerChipEl = document.getElementById('watchTimerChip');
const watchTrackSelectEl = document.getElementById('watchTrackSelect');
const watchAiTranscribeBtnEl = document.getElementById('watchAiTranscribeBtn');
const watchImportSubBtnEl = document.getElementById('watchImportSubBtn');
const watchImportSubInputEl = document.getElementById('watchImportSubInput');
const watchProgressEl = document.getElementById('watchProgress');
const watchProgressLabelEl = document.getElementById('watchProgressLabel');
const watchProgressPctEl = document.getElementById('watchProgressPct');
const watchProgressTrackEl = watchProgressEl?.querySelector('.watch-progress-track');
const watchProgressFillEl = document.getElementById('watchProgressFill');
const watchSearchInputEl = document.getElementById('watchSearchInput');
const watchFollowBtnEl = document.getElementById('watchFollowBtn');
const watchTranscriptListEl = document.getElementById('watchTranscriptList');
const watchAsideTabGroupEl = document.getElementById('watchAsideTabGroup');
const watchNotesBadgeEl = document.getElementById('watchNotesBadge');
const watchTranscriptHeadEl = document.getElementById('watchTranscriptHead');
const watchNotesPanelEl = document.getElementById('watchNotesPanel');
const watchGrammarPanelEl = document.getElementById('watchGrammarPanel');
const btnAutoPauseEl = document.getElementById('btnAutoPause');
const btnSaveCueEl = document.getElementById('btnSaveCue');
const btnHideAllEl = document.getElementById('btnHideAll');
const btnCycleVisEl = document.getElementById('btnCycleVis');

// Library refs
const libSearchInputEl = document.getElementById('libSearchInput');
const libLangSelectEl = document.getElementById('libLangSelect');
const libViewGroupEl = document.getElementById('libViewGroup');
const libTypeGroupEl = document.getElementById('libTypeGroup');
const libStatusSelectEl = document.getElementById('libStatusSelect');
const libMaskBtnEl = document.getElementById('libMaskBtn');
const libExpandAllBtnEl = document.getElementById('libExpandAllBtn');
const libSelectModeBtnEl = document.getElementById('libSelectModeBtn');
const libBulkBarEl = document.getElementById('libBulkBar');
const libBulkCountEl = document.getElementById('libBulkCount');
const libSelectAllBtnEl = document.getElementById('libSelectAllBtn');
const libClearSelBtnEl = document.getElementById('libClearSelBtn');
const libDeleteSelBtnEl = document.getElementById('libDeleteSelBtn');
const libDeleteAllBtnEl = document.getElementById('libDeleteAllBtn');
const libSummaryLineEl = document.getElementById('libSummaryLine');
const libVideoListEl = document.getElementById('libVideoList');
const libExportMenuBtnEl = document.getElementById('libExportMenuBtn');
const libExportMenuEl = document.getElementById('libExportMenu');
const libExportAnkiEl = document.getElementById('libExportAnki');
const libExportMdEl = document.getElementById('libExportMd');
const libExportJsonEl = document.getElementById('libExportJson');
const libImportJsonEl = document.getElementById('libImportJson');
const libImportJsonInputEl = document.getElementById('libImportJsonInput');
const pwaThemeBtnEl = document.getElementById('pwaThemeBtn');
const cfgThemeGroupEl = document.getElementById('cfgThemeGroup');
const cfgAccentGroupEl = document.getElementById('cfgAccentGroup');
const metaThemeColorEl = document.getElementById('metaThemeColor');

const PWA_THEME_MODES = ['auto', 'light', 'dark'];
const PWA_THEME_LABELS = { auto: '跟隨系統', light: '淺色', dark: '深色' };
const PWA_ACCENT_MODES = ['blue', 'gold', 'mint'];
const PWA_ACCENT_LABELS = { blue: '蘋果藍', gold: '暖光金', mint: '薄荷綠' };
const PWA_THEME_ICONS = {
  auto: '<svg class="sf sf-sm" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2.5"/><path d="M8 21h8M12 17v4"/></svg>',
  light: '<svg class="sf sf-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
  dark: '<svg class="sf sf-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
};
let currentPwaTheme = 'auto';

function syncPwaThemeMeta(mode) {
  const prefersDark =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = mode === 'dark' || (mode === 'auto' && prefersDark);
  if (metaThemeColorEl) {
    metaThemeColorEl.setAttribute('content', isDark ? '#000000' : '#F5F5F7');
  }
}

function applyPwaTheme(mode, persist = false) {
  const safe = PWA_THEME_MODES.includes(mode) ? mode : 'auto';
  currentPwaTheme = safe;
  document.documentElement.setAttribute('data-theme-mode', safe);
  syncPwaThemeMeta(safe);
  if (pwaThemeBtnEl) {
    pwaThemeBtnEl.innerHTML = PWA_THEME_ICONS[safe];
    pwaThemeBtnEl.setAttribute('aria-label', `切換外觀主題：目前${PWA_THEME_LABELS[safe]}`);
    pwaThemeBtnEl.title = `外觀：${PWA_THEME_LABELS[safe]}（點擊切換）`;
  }
  if (cfgThemeGroupEl) {
    cfgThemeGroupEl.querySelectorAll('button[data-theme]').forEach((b) => {
      const act = b.dataset.theme === safe;
      b.classList.toggle('active', act);
      b.setAttribute('aria-pressed', act ? 'true' : 'false');
    });
  }
  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, safe);
    } catch {}
  }
}

function applyPwaAccent(accent, persist = false) {
  const safe = PWA_ACCENT_MODES.includes(accent) ? accent : 'gold';
  if (safe === 'blue') {
    document.documentElement.removeAttribute('data-accent');
  } else {
    document.documentElement.setAttribute('data-accent', safe);
  }
  if (cfgAccentGroupEl) {
    cfgAccentGroupEl.querySelectorAll('button[data-accent]').forEach((b) => {
      const act = b.dataset.accent === safe;
      b.classList.toggle('active', act);
      b.setAttribute('aria-pressed', act ? 'true' : 'false');
    });
  }
  if (persist) {
    try {
      localStorage.setItem(ACCENT_KEY, safe);
    } catch {}
  }
}

function initPwaTheme() {
  let saved = 'auto';
  let savedAccent = 'gold';
  try {
    saved = localStorage.getItem(THEME_KEY) || 'auto';
    savedAccent = localStorage.getItem(ACCENT_KEY) || 'gold';
  } catch {}
  applyPwaTheme(saved, false);
  applyPwaAccent(savedAccent, false);
  if (typeof window.matchMedia === 'function') {
    window
      .matchMedia('(prefers-color-scheme: dark)')
      .addEventListener?.('change', () => syncPwaThemeMeta(currentPwaTheme));
  }
}

pwaThemeBtnEl?.addEventListener('click', (e) => {
  if (e.detail > 0) pwaThemeBtnEl.blur();
  const next = PWA_THEME_MODES[(PWA_THEME_MODES.indexOf(currentPwaTheme) + 1) % PWA_THEME_MODES.length];
  applyPwaTheme(next, true);
  showToast(`已切換外觀：${PWA_THEME_LABELS[next]}`);
});

cfgThemeGroupEl?.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-theme]');
  if (!btn) return;
  if (e.detail > 0) btn.blur();
  applyPwaTheme(btn.dataset.theme, true);
  showToast(`外觀已設為：${PWA_THEME_LABELS[btn.dataset.theme] || btn.dataset.theme}`);
});

cfgAccentGroupEl?.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-accent]');
  if (!btn) return;
  if (e.detail > 0) btn.blur();
  applyPwaAccent(btn.dataset.accent, true);
  showToast(`強調色已設為：${PWA_ACCENT_LABELS[btn.dataset.accent] || btn.dataset.accent}`);
});

// Blur pointer clicks on segmented controls so mobile taps never leave stuck focus rings
document.addEventListener('click', (e) => {
  if (e.detail > 0) {
    const segBtn = e.target?.closest?.('.segmented button, .bnav-btn, .gram-cat-pill');
    if (segBtn) segBtn.blur();
  }
});

function setPwaExportMenuOpen(open) {
  if (!libExportMenuEl || !libExportMenuBtnEl) return;
  libExportMenuEl.hidden = !open;
  libExportMenuBtnEl.setAttribute('aria-expanded', open ? 'true' : 'false');
}

libExportMenuBtnEl?.addEventListener('click', (e) => {
  e.stopPropagation();
  setPwaExportMenuOpen(libExportMenuEl.hidden);
});

libExportMenuEl?.addEventListener('click', (e) => {
  if (e.target.closest('button')) setPwaExportMenuOpen(false);
});

document.addEventListener('click', (e) => {
  if (!libExportMenuEl || libExportMenuEl.hidden) return;
  if (!e.target.closest('.overflow-anchor')) setPwaExportMenuOpen(false);
});

// Stats refs
const statsSummarySubEl = document.getElementById('statsSummarySub');
const statsResetLangBtnEl = document.getElementById('statsResetLangBtn');
const statsDaysGroupEl = document.getElementById('statsDaysGroup');
const statsCustomRangeBarEl = document.getElementById('statsCustomRangeBar');
const statsStartDateEl = document.getElementById('statsStartDate');
const statsEndDateEl = document.getElementById('statsEndDate');
const statsChartModeGroupEl = document.getElementById('statsChartModeGroup');
const statsChartTitleEl = document.getElementById('statsChartTitle');
const statsChartHintEl = document.getElementById('statsChartHint');
const statsMainChartEl = document.getElementById('statsMainChart');
const statsFitnessRingEl = document.getElementById('statsFitnessRing');
const rpgCardsGridEl = document.getElementById('rpgCardsGrid');
const levelUpBannerEl = document.getElementById('levelUpBanner');
const kpiStreakEl = document.getElementById('kpiStreak');
const statsSessionsCaptionEl = document.getElementById('statsSessionsCaption');
const statsToggleFragmentsBtnEl = document.getElementById('statsToggleFragmentsBtn');
const statsSessionsWrapEl = document.getElementById('statsSessionsWrap');

// Settings status refs
const cfgSyncStatusBadgeEl = document.getElementById('cfgSyncStatusBadge');
const cfgNotifyStatusSubEl = document.getElementById('cfgNotifyStatusSub');
const cfgNotifyStatusBadgeEl = document.getElementById('cfgNotifyStatusBadge');
const cfgAiStatusSubEl = document.getElementById('cfgAiStatusSub');
const cfgAiStatusBadgeEl = document.getElementById('cfgAiStatusBadge');

let statsShowFragments = false;
statsToggleFragmentsBtnEl?.addEventListener('click', () => {
  statsShowFragments = !statsShowFragments;
  renderStatsView();
});

document.querySelectorAll('[data-ios-drawer]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.iosDrawer;
    const drawer = document.getElementById(`drawer-${key}`);
    if (!drawer) return;
    const willOpen = drawer.hidden;
    drawer.hidden = !willOpen;
    btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    if (willOpen) {
      requestAnimationFrame(() => {
        drawer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
  });
});

// Settings refs
const cfgPairInputEl = document.getElementById('cfgPairInput');
const cfgApplyPairBtnEl = document.getElementById('cfgApplyPairBtn');
const syncLastTextEl = document.getElementById('syncLastText');
const cfgGistTokenEl = document.getElementById('cfgGistToken');
const cfgGistIdEl = document.getElementById('cfgGistId');
const cfgServerUrlEl = document.getElementById('cfgServerUrl');
const cfgSyncBtnEl = document.getElementById('cfgSyncBtn');
const cfgCopyPairBtnEl = document.getElementById('cfgCopyPairBtn');
const cfgNotifyChannelEl = document.getElementById('cfgNotifyChannel');
const groupNtfyEl = document.getElementById('groupNtfy');
const groupDiscordEl = document.getElementById('groupDiscord');
const groupTelegramEl = document.getElementById('groupTelegram');
const cfgNtfyTopicEl = document.getElementById('cfgNtfyTopic');
const cfgDiscordWebhookEl = document.getElementById('cfgDiscordWebhook');
const cfgTgTokenEl = document.getElementById('cfgTgToken');
const cfgTgChatIdEl = document.getElementById('cfgTgChatId');
const cfgTestNotifyBtnEl = document.getElementById('cfgTestNotifyBtn');
const cfgProviderEl = document.getElementById('cfgProvider');
const cfgGeminiKeyEl = document.getElementById('cfgGeminiKey');
const cfgGeminiModelEl = document.getElementById('cfgGeminiModel');
const cfgGroqKeyEl = document.getElementById('cfgGroqKey');
const cfgGroqModelEl = document.getElementById('cfgGroqModel');
const cfgTargetLangEl = document.getElementById('cfgTargetLang');
const cfgSaveBtnEl = document.getElementById('cfgSaveBtn');

// Bottom Sheet AI refs
const sheetBackdropEl = document.getElementById('sheetBackdrop');
const aiSheetEl = document.getElementById('aiSheet');
const sheetTabsEl = document.getElementById('sheetTabs');
const sheetSpeakBtnEl = document.getElementById('sheetSpeakBtn');
const sheetSaveBtnEl = document.getElementById('sheetSaveBtn');
const sheetCloseBtnEl = document.getElementById('sheetCloseBtn');
const sheetLiveStatusEl = document.getElementById('sheetLiveStatus');
const sheetBodyEl = document.getElementById('sheetBody');

// --- Helpers ---
function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHttpsUrl(url) {
  const s = String(url || '').trim();
  return /^https:\/\/[^/\s]+/.test(s) ? s : '';
}

function formatSimpleMarkdown(text) {
  return escapeHtml(text || '')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<strong>$1</strong>');
}

function formatMmSs(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function formatShortDateTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes()
  ).padStart(2, '0')}`;
}

let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2500);
}

let announceTimer = null;
function announce(msg, regionEl = pwaLiveRegionEl) {
  if (!regionEl || !msg) return;
  const clean = String(msg).trim();
  if (!clean) return;
  regionEl.textContent = '';
  if (regionEl === pwaLiveRegionEl && announceTimer) clearTimeout(announceTimer);
  const run = () => {
    regionEl.textContent = clean;
  };
  if (regionEl === pwaLiveRegionEl) {
    announceTimer = setTimeout(run, 30);
  } else {
    setTimeout(run, 30);
  }
}

function prefersReducedMotion() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

function getBcp47Lang(langCode) {
  const norm = normalizeLangCode(langCode);
  if (!norm || norm === 'unknown') return '';
  if (norm === 'zh') {
    const raw = String(langCode || '').toLowerCase();
    if (raw.includes('hans') || raw.includes('cn')) return 'zh-Hans';
    return 'zh-Hant';
  }
  return TTS_LOCALE[norm] || norm;
}

function langAttr(langCode) {
  const bcp = getBcp47Lang(langCode);
  return bcp ? ` lang="${escapeHtml(bcp)}"` : '';
}

function isValidServerUrl(url) {
  return /^https?:\/\/[^/\s]+/i.test(String(url || '').trim());
}

function hasMixedContentIssue(url) {
  return location.protocol === 'https:' && /^http:\/\//i.test(String(url || '').trim());
}

function isPlainStudyStoreBackup(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  if (raw.version !== 1) return false;
  if (!raw.days || typeof raw.days !== 'object' || Array.isArray(raw.days)) return false;
  if (!raw.videos || typeof raw.videos !== 'object' || Array.isArray(raw.videos)) return false;
  if (!Array.isArray(raw.items)) return false;
  return true;
}

let cachedTtsVoices = [];
function refreshTtsVoices() {
  try {
    if (window.speechSynthesis) {
      cachedTtsVoices = window.speechSynthesis.getVoices() || [];
    }
  } catch {
    cachedTtsVoices = [];
  }
}
if (typeof window !== 'undefined' && window.speechSynthesis) {
  refreshTtsVoices();
  try {
    window.speechSynthesis.addEventListener?.('voiceschanged', refreshTtsVoices);
  } catch {
    // ignore
  }
}

function speakText(text, langCode) {
  if (!text || !window.speechSynthesis) {
    showToast('目前裝置瀏覽器不支援朗讀');
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const norm = normalizeLangCode(langCode);
    const locale = TTS_LOCALE[norm] || (norm !== 'unknown' ? norm : 'en-US');
    u.lang = locale;
    u.rate = 0.96;
    const liveVoices = window.speechSynthesis.getVoices() || [];
    const voices = liveVoices.length > 0 ? liveVoices : cachedTtsVoices || [];
    const matched = pickBestTtsVoice(voices, locale);
    if (matched) u.voice = matched;
    window.speechSynthesis.speak(u);
  } catch {
    showToast('無法朗讀語音');
  }
}

function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getAllKnownLanguages() {
  const set = new Set();
  for (const day of Object.values(state.store.days || {})) {
    for (const l of Object.keys(day?.byLang || {})) {
      if ((day.byLang[l] || 0) > 0) set.add(l);
    }
  }
  for (const it of state.store.items || []) if (it?.lang) set.add(it.lang);
  for (const v of Object.values(state.store.videos || {})) {
    if (v?.lang && v.lang !== 'unknown') set.add(v.lang);
  }
  return Array.from(set);
}

function parseYouTubeStartSec(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 0;
  if (/^\d+$/.test(s)) return Math.max(0, Number(s));
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(s);
  if (!m || (!m[1] && !m[2] && !m[3])) return 0;
  return Math.max(0, Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0));
}

function isYouTubeHost(hostname) {
  const h = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  return (
    h === 'youtube.com' ||
    h.endsWith('.youtube.com') ||
    h === 'youtu.be' ||
    h === 'www.youtu.be' ||
    h === 'youtube-nocookie.com' ||
    h.endsWith('.youtube-nocookie.com')
  );
}

function extractYouTubeTarget(input) {
  const s = String(input || '').trim();
  if (!s) return { videoId: '', startSec: 0 };
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return { videoId: s, startSec: 0 };

  // Handle full iOS/Android YouTube share text like "Video Title https://youtu.be/xyz?t=1m30s"
  const urlMatch = s.match(/https?:\/\/[^\s"'<>]+/i);
  const candidate = urlMatch ? urlMatch[0] : s;
  try {
    const u = new URL(/^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`);
    if (!isYouTubeHost(u.hostname)) return { videoId: '', startSec: 0 };

    const hashParams = new URLSearchParams((u.hash || '').replace(/^#/, ''));
    const startSec = parseYouTubeStartSec(
      u.searchParams.get('t') ||
        u.searchParams.get('start') ||
        hashParams.get('t') ||
        hashParams.get('start') ||
        ''
    );

    const host = u.hostname.toLowerCase();
    if (host === 'youtu.be' || host === 'www.youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (/^[a-zA-Z0-9_-]{11}$/.test(id)) return { videoId: id, startSec };
    }
    const v = u.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return { videoId: v, startSec };
    const m = u.pathname.match(/\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})(?:[/?#]|$)/);
    if (m) return { videoId: m[1], startSec };
  } catch {
    // ignore
  }
  return { videoId: '', startSec: 0 };
}

function extractYouTubeId(input) {
  return extractYouTubeTarget(input).videoId;
}

function inferTitleSpokenLang(title) {
  const s = String(title || '');
  if (/[\uAC00-\uD7AF]/.test(s)) return 'ko';
  if (/[\u3040-\u30FF]/.test(s)) return 'ja';
  return '';
}

// --- Direct Browser AI API Calls (Gemini & Groq with Auto-Fallback) ---
const webAiRouteHealth = createAiRouteHealthTracker();

function extractWebRetryAfterSec(resp, payload) {
  const headerVal = resp?.headers?.get?.('retry-after');
  if (headerVal && /^\d+(\.\d+)?$/.test(headerVal.trim())) {
    return Math.max(5, Math.min(65, Math.ceil(parseFloat(headerVal))));
  }
  const details = Array.isArray(payload?.error?.details) ? payload.error.details : [];
  for (const d of details) {
    if (typeof d?.retryDelay === 'string') {
      const m = /(\d+(?:\.\d+)?)s/.exec(d.retryDelay);
      if (m) return Math.max(5, Math.min(65, Math.ceil(parseFloat(m[1]))));
    }
  }
  const msg = String(payload?.error?.message || '');
  const m = /retry in (\d+(?:\.\d+)?)s/i.exec(msg);
  if (m) return Math.max(5, Math.min(65, Math.ceil(parseFloat(m[1]))));
  return 18;
}

async function fetchAiWithTimeout(url, options = {}, timeoutMs = 20000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error('Request timed out')), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } catch (err) {
    if (ctrl.signal.aborted) {
      const timeoutErr = new Error(`連線逾時（超過 ${Math.round(timeoutMs / 1000)} 秒）`);
      timeoutErr.name = 'TimeoutError';
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callSingleWebGroq({ apiKey, body, expectText, timeoutMs }) {
  try {
    let requestBody = { ...body };
    let resp = await fetchAiWithTimeout(
      `${GROQ_BASE}/chat/completions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey.trim()}`,
        },
        body: JSON.stringify(requestBody),
      },
      timeoutMs
    );
    let payload = await resp.json().catch(() => ({}));
    if (
      !resp.ok &&
      resp.status === 400 &&
      'reasoning_effort' in requestBody &&
      /reasoning/i.test(payload?.error?.message || '')
    ) {
      delete requestBody.reasoning_effort;
      resp = await fetchAiWithTimeout(
        `${GROQ_BASE}/chat/completions`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey.trim()}`,
          },
          body: JSON.stringify(requestBody),
        },
        timeoutMs
      );
      payload = await resp.json().catch(() => ({}));
    }
    if (!resp.ok) {
      const rawMsg = payload?.error?.message || '';
      const cls = classifyGroqError(resp.status, rawMsg);
      return {
        ok: false,
        status: resp.status,
        httpStatus: resp.status,
        rawError: rawMsg,
        errorCode: cls.code,
        retryAfterSec: resp.status === 429 ? extractWebRetryAfterSec(resp, payload) : 0,
        error: cls.message,
      };
    }
    try {
      return { ok: true, data: parseGroqResponse(payload, expectText) };
    } catch (parseErr) {
      return {
        ok: false,
        errorCode: 'PARSE_ERROR',
        error: parseErr?.message || '解析 Groq 回應失敗',
      };
    }
  } catch (err) {
    return { ok: false, errorCode: 'NETWORK_ERROR', error: err?.message || 'Groq 連線失敗' };
  }
}

async function callSingleWebGemini({ apiKey, model, geminiBody, expectText, fastMode, timeoutMs }) {
  let body = geminiBody;
  let usedThinking = false;
  if (fastMode) {
    const tc = getLowLatencyThinkingConfig(model);
    if (tc) {
      usedThinking = true;
      body = { ...geminiBody, generationConfig: { ...(geminiBody.generationConfig || {}), thinkingConfig: tc } };
    }
  }

  try {
    const url = `${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`;
    let resp = await fetchAiWithTimeout(
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey.trim() },
        body: JSON.stringify(body),
      },
      timeoutMs
    );
    let payload = await resp.json().catch(() => ({}));
    if (!resp.ok && resp.status === 400 && usedThinking && /thinking/i.test(payload?.error?.message || '')) {
      resp = await fetchAiWithTimeout(
        url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey.trim() },
          body: JSON.stringify(geminiBody),
        },
        timeoutMs
      );
      payload = await resp.json().catch(() => ({}));
    }
    if (!resp.ok) {
      const rawMsg = payload?.error?.message || '';
      const cls = classifyGeminiError(resp.status, rawMsg);
      return {
        ok: false,
        status: resp.status,
        httpStatus: resp.status,
        rawError: rawMsg,
        errorCode: cls.code,
        retryAfterSec: resp.status === 429 ? extractWebRetryAfterSec(resp, payload) : 0,
        error: cls.message,
      };
    }
    try {
      const parsed = expectText ? parseGeminiTextResponse(payload) : parseGeminiJsonResponse(payload);
      return { ok: true, data: parsed };
    } catch (parseErr) {
      return {
        ok: false,
        errorCode: 'PARSE_ERROR',
        error: parseErr?.message || '解析 Gemini 回應失敗',
      };
    }
  } catch (err) {
    return { ok: false, errorCode: 'NETWORK_ERROR', error: err?.message || 'Gemini 連線失敗' };
  }
}

async function callAi({
  geminiBody,
  groqBody,
  expectText = false,
  fastMode = true,
  forceGemini = false,
  modelOverride = '',
  timeoutMs = 25000,
}) {
  const geminiKey = String(state.config.apiKey || '').trim();
  const groqKey = String(state.config.groqApiKey || '').trim();

  if (modelOverride) {
    if (!geminiKey) {
      return {
        ok: false,
        errorCode: 'NO_API_KEY',
        error: '請先在「設定」填入 Gemini API Key（或貼上 Mac 配對連結）',
      };
    }
    return callSingleWebGemini({
      apiKey: geminiKey,
      model: String(modelOverride).trim() || DEFAULT_MODEL,
      geminiBody,
      expectText,
      fastMode,
      timeoutMs: forceGemini ? 90000 : timeoutMs,
    });
  }

  const canGroq = !forceGemini && Boolean(groqBody);
  const fullPlan = buildAiFallbackPlan({
    provider: state.config.provider,
    geminiApiKey: geminiBody ? geminiKey : '',
    geminiModel: state.config.model,
    groqApiKey: canGroq ? groqKey : '',
    groqModel: state.config.groqModel,
    allowCrossProvider: canGroq && Boolean(geminiBody),
    forceGemini,
  });

  if (fullPlan.length === 0) {
    const isGroqSelected = !forceGemini && state.config.provider === 'groq';
    return {
      ok: false,
      errorCode: 'NO_API_KEY',
      error: isGroqSelected
        ? '請先在「設定」填入 Groq API Key（或切換為 Gemini 並填入 Gemini API Key）'
        : '請先在「設定」填入 Gemini API Key（或貼上 Mac 配對連結）',
    };
  }

  const routes = webAiRouteHealth.selectRoutes(fullPlan);
  const hasMultiRoute = routes.length > 1;
  const skippedProviders = new Set();
  let firstError = null;
  let bestRateLimitError = null;
  let lastError = null;

  for (let i = 0; i < routes.length; i++) {
    const route = routes[i];
    if (skippedProviders.has(route.provider)) continue;

    const isLastRoute = i === routes.length - 1;
    const routeTimeoutMs =
      forceGemini
        ? 90000
        : hasMultiRoute && !isLastRoute
          ? Math.min(timeoutMs, 18000)
          : timeoutMs;

    const res =
      route.provider === 'groq'
        ? await callSingleWebGroq({
            apiKey: groqKey,
            body: applyGroqModelToRequest(groqBody, route.model),
            expectText,
            timeoutMs: routeTimeoutMs,
          })
        : await callSingleWebGemini({
            apiKey: geminiKey,
            model: route.model,
            geminiBody,
            expectText,
            fastMode,
            timeoutMs: routeTimeoutMs,
          });

    if (res.ok) {
      webAiRouteHealth.markHealthy(route.provider, route.model);
      return {
        ...res,
        usedProvider: route.provider,
        usedModel: route.model,
        usedFallback: !route.isPrimary,
      };
    }

    if (!firstError) firstError = res;
    lastError = res;
    if (res.errorCode === 'RATE_LIMITED') {
      const currSec = Number(res.retryAfterSec) || 60;
      const bestSec = Number(bestRateLimitError?.retryAfterSec) || Infinity;
      if (!bestRateLimitError || currSec < bestSec) {
        bestRateLimitError = res;
      }
    }

    const { action, cooldownMs } = classifyFallbackAction(res);
    if (cooldownMs > 0) {
      webAiRouteHealth.markUnhealthy(route.provider, route.model, cooldownMs);
    }
    if (action === 'abort') return res;
    if (action === 'skip_provider') skippedProviders.add(route.provider);
  }

  return bestRateLimitError || firstError || lastError || { ok: false, errorCode: 'UNKNOWN', error: 'AI 請求失敗' };
}

// --- Server Engine Detection (Cloudflare Worker vs Mac Local Server) ---
async function detectServerEngine(serverUrl, forceRefresh = false) {
  const base = String(serverUrl || '').trim().replace(/\/+$/, '');
  if (!base || !isValidServerUrl(base)) return '';
  if (hasMixedContentIssue(base)) return '';

  const cached = state.serverEngineCache[base];
  const ttlMs = cached?.engine ? 5 * 60 * 1000 : 5 * 1000;
  if (!forceRefresh && cached && Date.now() - cached.checkedAt < ttlMs) {
    return cached.engine;
  }

  try {
    const res = await fetchJsonWithTimeout(`${base}/health`, 2500);
    const engine = res.ok && res.data?.ok ? String(res.data.engine || '') : '';
    state.serverEngineCache[base] = { engine, checkedAt: Date.now() };
    return engine;
  } catch {
    state.serverEngineCache[base] = { engine: '', checkedAt: Date.now() };
    return '';
  }
}

// --- Two-Way Sync Engine (GitHub Private Gist + Local Server) ---
let autoSyncTimer = null;
function scheduleAutoSync() {
  if (!state.config.gistToken && !state.config.serverUrl) return;
  if (state.syncing) {
    state.syncQueued = true;
    return;
  }
  if (autoSyncTimer) clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(() => {
    syncNow(true);
  }, 3500);
}

function setSyncPill(status, label) {
  syncNowBtnEl.className = `sync-pill ${status}`.trim();
  syncTextEl.textContent = label;
  syncNowBtnEl.setAttribute('aria-busy', status === 'syncing' ? 'true' : 'false');
}

async function syncNow(silent = false) {
  if (state.syncing) {
    state.syncQueued = true;
    return;
  }

  const hasGist = Boolean(String(state.config.gistToken || '').trim());
  const rawServerUrl = String(state.config.serverUrl || '').trim().replace(/\/+$/, '');
  const hasValidServer = Boolean(rawServerUrl && isValidServerUrl(rawServerUrl));

  if (rawServerUrl && !hasValidServer && !silent) {
    showToast('伺服器網址格式無效，需以 http:// 或 https:// 開頭');
  }
  if (hasValidServer && hasMixedContentIssue(rawServerUrl) && !silent) {
    showToast('HTTPS 網頁無法連線 http:// 區網伺服器（瀏覽器混合內容限制），請改用 GitHub Gist 或 HTTPS 代理');
  }

  if (!hasGist && !hasValidServer) {
    if (!silent) {
      showToast('請先到「設定」填入 GitHub Token 或本機伺服器網址');
      switchTab('settings');
    }
    return;
  }

  state.syncing = true;
  setSyncPill('syncing', '同步中…');
  let syncedOk = false;
  let lastErr = '';
  let skippedWorkerOnly = false;

  try {
    let canSyncLocalServer = false;
    if (hasValidServer && !hasMixedContentIssue(rawServerUrl)) {
      const engine = await detectServerEngine(rawServerUrl);
      if (engine === 'cloudflare-yt-proxy') {
        canSyncLocalServer = false;
        skippedWorkerOnly = !hasGist;
      } else {
        canSyncLocalServer = true;
      }
    }

    if (!hasGist && !canSyncLocalServer) {
      if (skippedWorkerOnly) {
        setSyncPill('', '僅字幕代理');
        if (!silent) {
          showToast('目前設定的是 Cloudflare 字幕代理（不含雲端筆記同步），跨裝置同步請填 GitHub Gist Token');
        }
      } else {
        setSyncPill('err', '同步失敗');
        if (!silent && !hasMixedContentIssue(rawServerUrl)) {
          showToast('無法連線同步伺服器');
        }
      }
      return;
    }

    let gistSynced = false;
    if (hasGist) {
      const res = await syncWithGist({
        token: state.config.gistToken,
        gistId: state.config.gistId,
        localStore: state.store,
      });
      if (res.ok) {
        state.store = mergeStudyStores(state.store, res.store);
        if (res.gistId && res.gistId !== state.config.gistId) {
          state.config.gistId = res.gistId;
        }
        state.config.lastSyncAt = res.syncedAt || Date.now();
        syncedOk = true;
        gistSynced = true;
      } else {
        lastErr = res.error;
      }
    }

    if (canSyncLocalServer) {
      const beforeLocalJson = JSON.stringify(state.store);
      const res = await syncWithLocalServer({
        serverUrl: rawServerUrl,
        localStore: state.store,
      });
      if (res.ok) {
        state.store = mergeStudyStores(state.store, res.store);
        state.config.lastSyncAt = res.syncedAt || Date.now();
        syncedOk = true;
        // If both Gist & Local Server are configured and Local Server brought newer changes, push merged back to Gist!
        if (gistSynced && state.config.gistToken && state.config.gistId) {
          const afterLocalJson = JSON.stringify(state.store);
          if (afterLocalJson !== beforeLocalJson) {
            await pushToGist({
              token: state.config.gistToken,
              gistId: state.config.gistId,
              store: state.store,
            });
          }
        }
      } else if (!syncedOk) {
        lastErr = res.error;
      }
    }

    if (syncedOk) {
      saveConfig();
      saveStore(false);
      setSyncPill('ok', '已同步');
      if (state.activeTab === 'review') {
        if (silent) {
          rebuildReviewQueue(false, { preserveActive: true });
          const hasActiveQuiz = state.reviewMode === 'quiz' && state.quizQuestions.length > 0;
          if (!state.reviewFlipped && !hasActiveQuiz) {
            renderReviewView();
          } else {
            updateReviewHeroOnly();
          }
        } else {
          rebuildReviewQueue(false, { preserveActive: true });
          renderReviewView();
        }
      } else if (state.activeTab === 'library') {
        const editingLibrary =
          silent &&
          (libVideoListEl.contains(document.activeElement) ||
            (views.library.contains(document.activeElement) &&
              ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)));
        if (!editingLibrary) {
          renderLibraryView();
        }
      } else if (state.activeTab === 'stats') {
        renderStatsView();
      } else if (state.activeTab === 'settings') {
        if (silent && views.settings.contains(document.activeElement)) {
          syncLastTextEl.textContent = state.config.lastSyncAt
            ? `上次同步：${formatShortDateTime(state.config.lastSyncAt)}`
            : '尚未同步';
        } else {
          renderSettingsView();
        }
      }
      if (!silent) {
        showToast('雙向同步完成！');
        announce('雙向同步完成');
      }
    } else {
      setSyncPill('err', '同步失敗');
      if (!silent) {
        showToast(lastErr || '無法連線同步伺服器');
        announce(lastErr || '同步失敗');
      }
    }
  } catch (err) {
    setSyncPill('err', '同步失敗');
    if (!silent) showToast(err?.message || '同步過程發生錯誤');
  } finally {
    state.syncing = false;
    syncNowBtnEl.setAttribute('aria-busy', 'false');
    if (state.syncQueued) {
      state.syncQueued = false;
      setTimeout(() => syncNow(true), 250);
    }
  }
}

// --- Navigation & Badges ---
function updateGlobalBadges() {
  const dueCount = getDueReviewItems(state.store).length;
  const savedCount = state.store.items.length;
  const todayKey = toLocalDateKey(Date.now());
  const todaySec = Number(state.store.days?.[todayKey]?.totalSec || 0);

  headerTimerTagEl.textContent = `今日 ${formatDurationZh(todaySec)}`;
  deskBadgeLibEl.textContent = String(savedCount);

  if (dueCount > 0) {
    deskBadgeDueEl.textContent = String(dueCount);
    deskBadgeDueEl.hidden = false;
    mobBadgeDueEl.textContent = String(dueCount);
    mobBadgeDueEl.hidden = false;
  } else {
    deskBadgeDueEl.hidden = true;
    mobBadgeDueEl.hidden = true;
  }
}

function switchTab(tab, updateHash = true) {
  if (!views[tab]) tab = 'review';
  closeAiSheet(false);
  const prevTab = state.activeTab;
  if (prevTab === 'watch' && tab !== 'watch') {
    if (state.ytPlayer?.getPlayerState?.() === 1) {
      state.ytPlayer.pauseVideo?.();
    }
    flushWatchTimer();
  }
  state.activeTab = tab;
  for (const [k, el] of Object.entries(views)) {
    const active = k === tab;
    el.classList.toggle('active', active);
    el.hidden = !active;
  }
  desktopNavEl.querySelectorAll('.nav-btn').forEach((b) => {
    const isAct = b.dataset.tab === tab;
    b.classList.toggle('active', isAct);
    if (isAct) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  bottomNavEl.querySelectorAll('.bnav-btn').forEach((b) => {
    const isAct = b.dataset.tab === tab;
    b.classList.toggle('active', isAct);
    if (isAct) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  if (updateHash) history.replaceState(null, '', `#${tab}`);

  if (tab === 'review') {
    rebuildReviewQueue(false, { preserveActive: true });
    renderReviewView();
  } else if (tab === 'watch') {
    renderRecentVideoChips();
    if (state.watchCues.length > 0) syncWatchPlaybackOnce(true);
  } else if (tab === 'library') renderLibraryView();
  else if (tab === 'stats') renderStatsView();
  else if (tab === 'settings') renderSettingsView();
}

function cleanCaptionText(text) {
  return String(text || '')
    .replace(/(?:^|\s)>>+\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function highlightWordInSentence(sentence, word) {
  const s = cleanCaptionText(sentence);
  const w = String(word || '').trim();
  if (!s || !w) return escapeHtml(s);
  const idx = s.toLowerCase().indexOf(w.toLowerCase());
  if (idx === -1) return escapeHtml(s);
  return (
    escapeHtml(s.slice(0, idx)) +
    `<mark class="saved-ctx-hl">${escapeHtml(s.slice(idx, idx + w.length))}</mark>` +
    escapeHtml(s.slice(idx + w.length))
  );
}

// --- TAB 1: REVIEW ---
function populateLangSelect(el, currentVal) {
  const langs = getAllKnownLanguages();
  const safeVal = currentVal && currentVal !== 'all' && langs.includes(currentVal) ? currentVal : 'all';
  const opts = [`<option value="all"${safeVal === 'all' ? ' selected' : ''}>全部語言</option>`];
  for (const l of langs) {
    opts.push(
      `<option value="${escapeHtml(l)}"${safeVal === l ? ' selected' : ''}>${escapeHtml(
        getLangDisplayName(l)
      )}</option>`
    );
  }
  el.innerHTML = opts.join('');
  return safeVal;
}

function formatClozeHtml(text) {
  return escapeHtml(text || '').replace(
    /______/g,
    '<span class="cloze-blank" aria-label="空格">______</span>'
  );
}

function getReviewPool({ includeAll = false } = {}) {
  const hasCustom = state.reviewCustomIds instanceof Set;
  const list = getDueReviewItems(state.store, {
    langFilter: state.reviewLang,
    videoKey: state.reviewVideoKey,
    includeAll: includeAll || hasCustom,
  });
  if (hasCustom) {
    return list.filter((it) => state.reviewCustomIds.has(it.id));
  }
  return list;
}

function rebuildReviewQueue(resetIdx = true, { preserveActive = false } = {}) {
  const prevCardId =
    preserveActive && !resetIdx ? state.reviewQueue[state.reviewIndex]?.id || '' : '';
  const list = getReviewPool({ includeAll: state.reviewIncludeAll });
  state.reviewQueue = list;

  if (prevCardId) {
    const keptIdx = list.findIndex((it) => it.id === prevCardId);
    if (keptIdx !== -1) {
      state.reviewIndex = keptIdx;
      return;
    }
  }
  if (resetIdx || state.reviewIndex >= list.length) state.reviewIndex = 0;
  state.reviewFlipped = false;
}

function updateReviewHeroOnly() {
  const totalDue = getDueReviewItems(state.store).length;
  const streak = computeStreakDays(state.store.days);
  heroStreakNumEl.textContent = String(streak);
  if (totalDue > 0) {
    const est = Math.max(1, Math.min(10, Math.ceil(totalDue / 5)));
    heroDueTitleEl.textContent = `今日待複習 ${totalDue} 張（約 ${est} 分鐘）`;
    heroDueSubEl.textContent = '刷完這些就能把昨天看的 Netflix／YouTube 字詞鎖進長期記憶';
  } else if (state.store.items.length > 0) {
    heroDueTitleEl.textContent = '今日待複習已全清空！';
    heroDueSubEl.textContent = `共收藏 ${state.store.items.length} 筆，可點下方自由練習或做 AI 3 題小測驗`;
  } else {
    heroDueTitleEl.textContent = '歡迎來到 SubLite 行動複習';
    heroDueSubEl.textContent = '到「設定」同步 Mac 筆記，或去「看片」貼 YouTube 連結開始收藏！';
  }
}

function renderReviewView({ focusTarget = '' } = {}) {
  updateReviewHeroOnly();

  state.reviewLang = populateLangSelect(reviewLangSelectEl, state.reviewLang);
  const groups = groupLibraryByVideo(state.store, { langFilter: state.reviewLang }).filter(
    (g) => g.items.length > 0
  );
  const vOpts = ['<option value="">全部影片</option>'];
  let found = false;
  for (const g of groups) {
    if (g.key === state.reviewVideoKey) found = true;
    const tag = g.platform === 'netflix' ? '[NF] ' : '[YT] ';
    vOpts.push(
      `<option value="${escapeHtml(g.key)}"${g.key === state.reviewVideoKey ? ' selected' : ''}>${escapeHtml(
        `${tag}${(g.title || g.videoId).slice(0, 28)} (${g.items.length})`
      )}</option>`
    );
  }
  if (!found) state.reviewVideoKey = '';
  reviewVideoSelectEl.innerHTML = vOpts.join('');

  reviewModeGroupEl.querySelectorAll('button[data-mode]').forEach((b) => {
    const isAct = b.dataset.mode === state.reviewMode;
    b.classList.toggle('active', isAct);
    b.setAttribute('aria-checked', isAct ? 'true' : 'false');
    b.tabIndex = isAct ? 0 : -1;
  });

  if (state.reviewMode === 'quiz') {
    renderReviewQuiz();
    return;
  }
  if (state.reviewMode === 'grammar') {
    renderGrammarDrill();
    return;
  }

  const allPool = getReviewPool({ includeAll: true });

  if (allPool.length === 0) {
    reviewStageEl.innerHTML = `
      <div class="empty-card">
        <h3 tabindex="-1">這個範圍裡還沒有卡片</h3>
        <p>去「看片」貼 YouTube 連結點字收藏，或到「設定」同步你在 Mac Netflix 存的筆記。</p>
        <div class="btn-row" style="margin-top:6px">
          <button type="button" class="primary-btn" data-act="go-watch">去貼 YouTube 影片</button>
          <button type="button" class="ghost-btn" data-act="go-settings">設定 Mac 同步</button>
        </div>
      </div>
    `;
    if (focusTarget) reviewStageEl.querySelector('h3')?.focus();
    return;
  }

  if (state.reviewQueue.length === 0) {
    const now = Date.now();
    const soonItems = allPool.filter((it) => {
      const nextAt = Number(it.srs?.nextReviewAt || 0);
      return nextAt > now && nextAt <= now + 15 * 60 * 1000;
    });
    const earliestSoon = soonItems.reduce(
      (min, it) => Math.min(min, Number(it.srs?.nextReviewAt || Infinity)),
      Infinity
    );
    const soonMin = Number.isFinite(earliestSoon)
      ? Math.max(1, Math.ceil((earliestSoon - now) / 60000))
      : 10;

    reviewStageEl.innerHTML =
      soonItems.length > 0
        ? `
          <div class="empty-card">
            <div class="done-badge" aria-hidden="true">
              <svg class="sf" style="width:26px;height:26px;stroke-width:2.4" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>
            </div>
            <h3 tabindex="-1">本輪完成！有 ${soonItems.length} 張將在 ${soonMin} 分鐘後重考</h3>
            <p>剛按「忘了」的卡片已排進 ${soonMin} 分鐘後再考，讓大腦隔一下再回想記憶更穩。</p>
            <div class="btn-row" style="margin-top:6px">
              <button type="button" class="primary-btn" data-act="practice-all">不等了，現在立刻重練</button>
              <button type="button" class="ghost-btn" data-act="switch-quiz">AI 3 題小測驗</button>
            </div>
          </div>
        `
        : `
          <div class="empty-card">
            <div class="done-badge" aria-hidden="true">
              <svg class="sf" style="width:26px;height:26px;stroke-width:2.4" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>
            </div>
            <h3 tabindex="-1">今日複習全部完成</h3>
            <p>共有 ${allPool.length} 張卡片，想趁熱再多練一輪或用 AI 出 3 題情境測驗都可以。</p>
            <div class="btn-row" style="margin-top:6px">
              <button type="button" class="primary-btn" data-act="practice-all">練習全部 ${allPool.length} 張</button>
              <button type="button" class="ghost-btn" data-act="switch-quiz">AI 3 題小測驗</button>
            </div>
          </div>
        `;
    if (focusTarget) reviewStageEl.querySelector('h3')?.focus();
    return;
  }

  const card = state.reviewQueue[state.reviewIndex] || state.reviewQueue[0];
  const isCloze = state.reviewMode === 'cloze';
  const isSent = card.type === 'sentence';
  const isGrammar = card.type === 'grammar';
  const cardLangAttr = langAttr(card.lang);

  const prefIdx = state.reviewExampleIdxById[card.id] || 0;
  const aiEx = isCloze
    ? pickReviewExample(card, prefIdx, { forCloze: true })
    : pickReviewExample(card, prefIdx, { forCloze: false });
  const fallbackEx = isCloze && !aiEx ? pickReviewExample(card, prefIdx, { forCloze: false }) : null;
  const activeEx = aiEx || fallbackEx;
  const isGeneratingEx = state.reviewExampleLoadingId === card.id;
  const exError = state.reviewExampleErrorById[card.id] || '';
  const hasAiKey = hasConfiguredAiKey();

  const needsAutoGen =
    !isGeneratingEx &&
    !state.reviewExampleTriedIds.has(card.id) &&
    hasAiKey &&
    (isGrammar ? !activeEx : !aiEx);
  if (needsAutoGen) {
    Promise.resolve().then(() => generateReviewExamplesForCard(card, { forceNew: false, silent: true }));
  }

  let frontMainHtml = '';
  let frontIsForeign = true;
  let frontHint = '';
  let frontHintHtml = '';
  let frontHintIsForeign = false;

  if (isCloze) {
    if (!isSent && aiEx) {
      frontMainHtml = formatClozeHtml(aiEx.clozed);
      frontIsForeign = true;
      frontHint = aiEx.translation || (card.meaning ? `提示：${card.meaning}` : '想想空格要填什麼字');
      frontHintHtml = escapeHtml(frontHint);
    } else if (isGrammar && fallbackEx) {
      frontMainHtml = escapeHtml(fallbackEx.translation || card.meaning || '請用學過的文法造一句生活對話');
      frontIsForeign = false;
      frontHint = isGeneratingEx
        ? '✨ AI 正在產生克漏字例句…'
        : `套用句型：${card.formula || card.text}`;
      frontHintHtml = escapeHtml(frontHint);
    } else if (isSent && aiEx) {
      frontMainHtml = escapeHtml(aiEx.translation || card.meaning || '請回想這句的外語說法');
      frontIsForeign = false;
      frontHint = '先唸出完整生活例句再翻面核對';
      frontHintHtml = escapeHtml(frontHint);
    } else {
      frontMainHtml = escapeHtml(card.meaning || (isGeneratingEx ? card.text : '請回想對應的外語表達'));
      frontIsForeign = isGeneratingEx && !card.meaning;
      frontHint = isGeneratingEx
        ? '✨ AI 正在產生全新生活克漏字…'
        : exError || (hasAiKey ? '點下方「AI 產例句」即可產生克漏字情境' : '到「設定」填入 AI Key 即可自動產生活克漏字');
      frontHintHtml = escapeHtml(frontHint);
    }
  } else if (isSent) {
    frontMainHtml = escapeHtml(aiEx ? aiEx.original : card.text);
    frontIsForeign = true;
    frontHint = isGeneratingEx
      ? '✨ AI 正在改寫為自然生活例句…'
      : aiEx
        ? 'AI 生活情境句・先回想意思再翻面'
        : exError || '先回想意思與語氣，再點擊翻面';
    frontHintHtml = escapeHtml(frontHint);
  } else {
    frontMainHtml = escapeHtml(card.text);
    frontIsForeign = true;
    if (aiEx) {
      frontHint = aiEx.original;
      frontHintHtml = highlightWordInSentence(aiEx.original, card.text);
      frontHintIsForeign = true;
    } else if (isGeneratingEx) {
      frontHint = '✨ AI 正在產生全新生活例句…';
      frontHintHtml = escapeHtml(frontHint);
    } else {
      frontHint = exError || (hasAiKey ? '先回想意思與語氣，或點下方讓 AI 造例句' : '先回想意思與語氣，再點擊翻面');
      frontHintHtml = escapeHtml(frontHint);
    }
  }

  const fcFormulaHtml =
    isGrammar && card.formula
      ? `<div class="gram-formula-chip"${cardLangAttr}>${escapeHtml(card.formula)}</div>`
      : '';

  const cycleCount = isCloze && aiEx ? aiEx.clozeCount : activeEx ? activeEx.total : 0;
  const exActionsHtml = !state.reviewFlipped
    ? `<div class="fc-ex-actions">
        ${
          activeEx && cycleCount > 1
            ? `<button type="button" class="fc-ex-chip" data-act="cycle-review-ex" title="切換下一句 AI 例句">↻ 換一句 (${activeEx.index + 1}/${activeEx.total})</button>`
            : ''
        }
        ${
          activeEx && !isCloze
            ? `<button type="button" class="fc-ex-chip" data-act="speak" data-text="${escapeHtml(activeEx.original)}" data-lang="${escapeHtml(card.lang)}" title="朗讀這句 AI 例句">🔊 聽例句</button>`
            : ''
        }
        <button type="button" class="fc-ex-chip accent" data-act="regen-review-ex" ${isGeneratingEx ? 'disabled' : ''}>${
          isGeneratingEx ? '✨ 產生中…' : activeEx ? '✨ 換新例句' : '✨ AI 產例句'
        }</button>
      </div>`
    : '';

  const validExamples = Array.isArray(card.examples)
    ? card.examples.filter((ex) => ex && typeof ex.original === 'string' && ex.original.trim())
    : [];

  const fcExamplesHtml =
    validExamples.length > 0
      ? `<div class="saved-examples">
          <div class="saved-examples-head">
            <div class="saved-examples-label">${isGrammar ? 'AI 生活套用例句' : 'AI 生活例句'}</div>
            <button type="button" class="fc-ex-chip accent compact" data-act="regen-review-ex" ${isGeneratingEx ? 'disabled' : ''}>${
              isGeneratingEx ? '產生中…' : '✨ 換一組'
            }</button>
          </div>
          ${validExamples
            .slice(0, 3)
            .map(
              (ex) =>
                `<div class="fc-ex-line">• <span${cardLangAttr}>${highlightWordInSentence(ex.original, card.text)}</span> <span style="color:var(--muted)">— ${escapeHtml(
                  ex.translation || ''
                )}</span></div>`
            )
            .join('')}
        </div>`
      : `<div class="saved-examples">
          <div class="saved-examples-head">
            <div class="saved-examples-label">AI 生活例句</div>
            <button type="button" class="fc-ex-chip accent compact" data-act="regen-review-ex" ${isGeneratingEx ? 'disabled' : ''}>${
              isGeneratingEx ? '✨ 產生中…' : '✨ 立即產生'
            }</button>
          </div>
          <div style="font-size:12.5px;color:var(--muted)">${
            isGeneratingEx ? 'AI 正在產生 3 句生活對話例句…' : '尚無 AI 例句，點右側按鈕即可自動產生並同步'
          }</div>
        </div>`;

  const backMainAnswer = isCloze
    ? isSent && activeEx
      ? activeEx.original
      : card.text
    : isSent && activeEx?.translation
      ? activeEx.translation
      : card.meaning || '（點「立即產生」由 AI 補上釋義與例句）';

  const backSubMeaning = isCloze
    ? isSent
      ? activeEx?.translation || card.meaning || ''
      : card.meaning || ''
    : '';

  const backHtml = state.reviewFlipped
    ? `
      <div class="fc-back" tabindex="-1">
        <div class="fc-answer"${isCloze ? cardLangAttr : ''}>${escapeHtml(backMainAnswer)}</div>
        ${backSubMeaning ? `<div style="color:var(--sub)">${escapeHtml(backSubMeaning)}</div>` : ''}
        ${isGrammar && card.formula ? `<div class="gram-formula-chip"${cardLangAttr}>${escapeHtml(card.formula)}</div>` : ''}
        ${card.phonetic || card.pos ? `<div style="font-size:13px;color:var(--sub)">${escapeHtml([card.pos, card.phonetic, card.lemma && card.lemma !== card.text ? `原型 ${card.lemma}` : ''].filter(Boolean).join(' · '))}</div>` : ''}
        ${card.nuance ? `<div class="saved-nuance">${formatSimpleMarkdown(card.nuance)}</div>` : ''}
        ${fcExamplesHtml}
        ${card.note ? `<div style="font-size:13px;color:var(--emerald)">筆記：${escapeHtml(card.note)}</div>` : ''}
      </div>
      <div class="grade-row" role="group" aria-label="熟練度評分">
        <button type="button" class="grade-btn again" data-act="grade" data-grade="again">
          <strong>再複習</strong><span>10 分鐘後</span>
        </button>
        <button type="button" class="grade-btn hard" data-act="grade" data-grade="hard">
          <strong>模糊</strong><span>明天再考</span>
        </button>
        <button type="button" class="grade-btn good" data-act="grade" data-grade="good">
          <strong>記住了</strong><span>拉長間隔</span>
        </button>
      </div>
    `
    : `<button type="button" class="primary-btn" style="width:100%;min-height:48px;font-size:15px" data-act="flip">顯示答案</button>`;

  const queueTotal = Math.max(1, state.reviewQueue.length);
  const progressPct = Math.round(((state.reviewIndex + 1) / queueTotal) * 100);
  const showFrontHint = !(state.reviewFlipped && !isCloze && Boolean(activeEx));
  const topSpeakText =
    isSent && activeEx
      ? activeEx.original
      : isGrammar && activeEx
        ? activeEx.original
        : isCloze && !state.reviewFlipped && activeEx
          ? activeEx.original
          : getSpeakableItemText(card);

  reviewStageEl.innerHTML = `
    <div class="fc-meter">
      <span>${state.reviewIndex + 1} / ${state.reviewQueue.length}</span>
      <div class="fc-meter-track" aria-hidden="true">
        <div class="fc-meter-fill" style="width:${progressPct}%"></div>
      </div>
      <span>已刷 ${state.reviewGraded} 張</span>
    </div>
    <article class="flashcard${state.reviewFlipped ? ' is-flipped' : ''}" aria-label="複習閃卡">
      <div class="fc-meta">
        <div class="fc-tags">
          <span class="pill">${escapeHtml(getLangDisplayName(card.lang))}</span>
          ${isGrammar ? '<span class="pill grammar">文法</span>' : ''}
          <span class="pill ai-pill">AI 情境例句</span>
        </div>
        <button type="button" class="ap-circle-btn" data-act="speak" data-text="${escapeHtml(topSpeakText)}" data-lang="${escapeHtml(card.lang)}" aria-label="朗讀發音" title="朗讀發音">
          <svg class="sf sf-sm" viewBox="0 0 24 24" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a9.5 9.5 0 0 1 0 14"/></svg>
        </button>
      </div>
      <div class="fc-front${state.reviewFlipped ? ' is-compact' : ''}">
        <div class="fc-word ${isSent || isCloze ? 'sentence' : ''}"${frontIsForeign ? cardLangAttr : ''}>${frontMainHtml}</div>
        ${!isCloze && !state.reviewFlipped ? fcFormulaHtml : ''}
        ${showFrontHint ? `<div class="fc-hint${isGeneratingEx ? ' is-loading' : ''}"${frontHintIsForeign ? cardLangAttr : ''}>${frontHintHtml}</div>` : ''}
        ${exActionsHtml}
      </div>
      ${backHtml}
    </article>
  `;

  if (focusTarget === 'back') {
    reviewStageEl.querySelector('.fc-back')?.focus();
  } else if (focusTarget === 'front') {
    reviewStageEl.querySelector('[data-act="flip"]')?.focus();
  }
}

function hasConfiguredAiKey() {
  return Boolean(
    String(state.config.apiKey || '').trim() || String(state.config.groqApiKey || '').trim()
  );
}

async function generateReviewExamplesForCard(card, { forceNew = false, silent = false } = {}) {
  if (!card || !card.id || !card.text) return;
  if (state.reviewExampleLoadingId === card.id) return;

  state.reviewExampleTriedIds.add(card.id);
  state.reviewExampleLoadingId = card.id;
  delete state.reviewExampleErrorById[card.id];
  if (state.activeTab === 'review' && (state.reviewMode === 'flashcard' || state.reviewMode === 'cloze')) {
    renderReviewView();
  }

  const avoidOriginals =
    forceNew && Array.isArray(card.examples)
      ? card.examples.map((ex) => ex?.original).filter(Boolean).slice(0, 6)
      : [];

  const res = await callAi({
    geminiBody: buildReviewExamplesRequest({
      item: card,
      targetLang: state.config.targetLang,
      avoidOriginals,
    }),
    groqBody: buildGroqReviewExamplesRequest({
      item: card,
      targetLang: state.config.targetLang,
      avoidOriginals,
      model: state.config.groqModel,
    }),
    fastMode: true,
  });

  if (state.reviewExampleLoadingId === card.id) {
    state.reviewExampleLoadingId = '';
  }

  const rawExamples = res.ok && Array.isArray(res.data?.examples) ? res.data.examples : [];
  const examples = rawExamples
    .filter((ex) => ex && typeof ex.original === 'string' && ex.original.trim().length > 0)
    .map((ex) => ({
      original: String(ex.original).replace(/\s+/g, ' ').trim(),
      translation: String(ex.translation || '').replace(/\s+/g, ' ').trim(),
    }))
    .slice(0, 4);

  if (!res.ok || examples.length === 0) {
    const errMsg = res.error || '例句產生失敗，請稍後再試';
    state.reviewExampleErrorById[card.id] = errMsg;
    if (!silent) showToast(errMsg);
    if (state.activeTab === 'review' && (state.reviewMode === 'flashcard' || state.reviewMode === 'cloze')) {
      renderReviewView();
    }
    return;
  }

  const now = Date.now();
  const applyPatch = (target) => {
    if (!target) return;
    target.examples = examples;
    if (!target.meaning && res.data?.meaning) target.meaning = String(res.data.meaning).trim();
    if (!target.phonetic && res.data?.phonetic) target.phonetic = String(res.data.phonetic).trim();
    if (!target.pos && res.data?.pos) target.pos = String(res.data.pos).trim();
    if (!target.nuance && res.data?.nuance) target.nuance = String(res.data.nuance).trim();
    target.updatedAt = now;
  };

  const storeItem = state.store.items.find((it) => it.id === card.id);
  applyPatch(storeItem);
  if (card !== storeItem) applyPatch(card);
  state.store.updatedAt = now;
  state.reviewExampleIdxById[card.id] = 0;
  saveStore(true);

  if (!silent) showToast('已產生全新 AI 生活例句');
  if (state.activeTab === 'review' && (state.reviewMode === 'flashcard' || state.reviewMode === 'cloze')) {
    renderReviewView();
  }
}

function renderReviewQuiz({ focusExplainQi = -1 } = {}) {
  const pool = getReviewPool({ includeAll: true });
  if (pool.length === 0) {
    reviewStageEl.innerHTML = '<div class="empty-card"><h3 tabindex="-1">請先收藏至少 1 筆筆記再出題</h3></div>';
    return;
  }
  if (state.quizLoading) {
    reviewStageEl.innerHTML = '<div class="empty-card" role="status" aria-live="polite"><h3>AI 正在出 3 題生活情境測驗…</h3><p>稍等 2–4 秒。</p></div>';
    return;
  }
  if (state.quizError) {
    reviewStageEl.innerHTML = `<div class="empty-card"><h3>出題失敗</h3><p>${escapeHtml(state.quizError)}</p><button type="button" class="primary-btn" data-act="gen-quiz">再試一次</button></div>`;
    return;
  }
  if (state.quizQuestions.length === 0) {
    reviewStageEl.innerHTML = `
      <div class="empty-card">
        <h3>AI 3 題隨堂情境測驗</h3>
        <p>從這批 ${pool.length} 張卡片挑詞造新句子，驗證自己是不是真的會用。</p>
        <button type="button" class="primary-btn" style="margin-top:6px" data-act="gen-quiz">開始出題（3 題）</button>
      </div>
    `;
    return;
  }

  let correct = 0;
  const answered = Object.keys(state.quizAnswers).length;
  for (const [k, v] of Object.entries(state.quizAnswers)) {
    const qObj = state.quizQuestions[Number(k)];
    if (qObj && Number(qObj.correctIndex) === Number(v)) correct++;
  }

  reviewStageEl.innerHTML = `
    <div class="quiz-list">
      ${state.quizQuestions
        .map((q, qi) => {
          const isAns = qi in state.quizAnswers;
          const chosen = Number(state.quizAnswers[qi]);
          const correctIdx = Number(q.correctIndex);
          const gotRight = isAns && chosen === correctIdx;
          return `
            <article class="quiz-card" aria-label="第 ${qi + 1} 題">
              <div style="font-size:12px;color:var(--accent);font-weight:600">第 ${qi + 1} 題</div>
              <div style="font-size:15.5px;font-weight:600">${formatClozeHtml(q.prompt || '')}</div>
              ${q.hint ? `<div style="font-size:12.5px;color:var(--muted)">提示：${escapeHtml(q.hint)}</div>` : ''}
              <div class="quiz-choices">
                ${(q.choices || [])
                  .map((c, ci) => {
                    let cls = 'quiz-choice';
                    let badge = '';
                    if (isAns) {
                      if (ci === correctIdx) {
                        cls += ' correct';
                        badge = '<span class="quiz-badge correct">✓ 正確</span>';
                      } else if (ci === chosen) {
                        cls += ' wrong';
                        badge = '<span class="quiz-badge wrong">✗ 錯誤</span>';
                      }
                    }
                    const letter = String.fromCharCode(65 + ci);
                    return `<button type="button" class="${cls}" data-act="quiz-ans" data-qi="${qi}" data-ci="${ci}" ${isAns ? 'disabled' : ''}><span>${escapeHtml(letter)}. ${escapeHtml(c)}</span>${badge}</button>`;
                  })
                  .join('')}
              </div>
              ${
                isAns
                  ? `<div class="quiz-explain" data-quiz-explain="${qi}" tabindex="-1"><strong>${
                      gotRight ? '✓ 答對！' : '✗ 答錯。'
                    }</strong> ${escapeHtml(q.explanation || '')}</div>`
                  : ''
              }
            </article>
          `;
        })
        .join('')}
      <div class="btn-row" style="justify-content:space-between;align-items:center">
        <span style="font-size:13.5px;color:var(--sub)" role="status" aria-live="polite">${
          answered === state.quizQuestions.length
            ? `完成！答對 ${correct} / ${state.quizQuestions.length} 題`
            : `已作答 ${answered} / ${state.quizQuestions.length} 題`
        }</span>
        <button type="button" class="primary-btn" data-act="gen-quiz">再出一組新題</button>
      </div>
    </div>
  `;

  if (focusExplainQi >= 0) {
    reviewStageEl.querySelector(`[data-quiz-explain="${focusExplainQi}"]`)?.focus();
  }
}

async function generateReviewQuiz() {
  const pool = getReviewPool({ includeAll: true });
  if (pool.length === 0) return;
  const reqSeq = ++state.quizReqSeq;
  const sample = [...pool].slice(0, 12).sort(() => Math.random() - 0.5).slice(0, 8);
  state.quizLoading = true;
  state.quizError = '';
  state.quizQuestions = [];
  state.quizAnswers = {};
  renderReviewQuiz();
  announce('AI 正在出 3 題生活情境測驗');

  const res = await callAi({
    geminiBody: buildReviewQuizRequest({ items: sample, targetLang: state.config.targetLang }),
    groqBody: buildGroqReviewQuizRequest({
      items: sample,
      targetLang: state.config.targetLang,
      model: state.config.groqModel,
    }),
  });
  if (reqSeq !== state.quizReqSeq) return;
  state.quizLoading = false;
  if (!res.ok || !Array.isArray(res.data?.questions) || res.data.questions.length === 0) {
    state.quizError = res.error || '出題失敗，請檢查 AI API Key';
    announce(state.quizError);
  } else {
    state.quizQuestions = res.data.questions;
    announce(`已產生 ${state.quizQuestions.length} 題測驗，可以開始作答`);
  }
  renderReviewQuiz();
}

function getGrammarDrillBasePool() {
  let groups = groupLibraryByGrammar(state.store, {
    langFilter: state.reviewLang,
  });
  if (state.reviewVideoKey) {
    groups = groups.filter((g) =>
      g.occurrences.some((o) => `${o.platform}::${o.videoId}` === state.reviewVideoKey)
    );
  }
  return groups;
}

function getGrammarDrillPool() {
  const groups = getGrammarDrillBasePool();
  if (state.grammarDrillFocusKey) {
    const focused = groups.filter((g) => g.key === state.grammarDrillFocusKey);
    if (focused.length > 0) return focused;
    state.grammarDrillFocusKey = '';
  }
  if (state.grammarDrillFocusCat) {
    const byCat = groups.filter((g) => g.category === state.grammarDrillFocusCat);
    if (byCat.length > 0) return byCat;
    state.grammarDrillFocusCat = '';
  }
  return groups;
}

function clearGrammarDrillState({ keepFocus = false } = {}) {
  state.grammarDrillReqSeq++;
  state.grammarDrillLoading = false;
  state.grammarDrillError = '';
  state.grammarDrillQuestions = [];
  state.grammarDrillAnswers = {};
  state.grammarDrillGradedKeys = {};
  if (!keepFocus) {
    state.grammarDrillFocusKey = '';
    state.grammarDrillFocusCat = '';
  }
}

function renderGrammarDrill({ focusExplainQi = -1 } = {}) {
  const basePool = getGrammarDrillBasePool();
  const pool = getGrammarDrillPool();
  const focusedEntry = state.grammarDrillFocusKey
    ? pool.find((g) => g.key === state.grammarDrillFocusKey) || null
    : null;
  const focusBannerHtml = focusedEntry
    ? `<div class="drill-focus-bar">
        <span>專練文法：<strong>${escapeHtml(focusedEntry.pattern)}</strong></span>
        <button type="button" class="mini-btn" data-act="clear-grammar-focus">✕ 改練全部文法</button>
      </div>`
    : state.grammarDrillFocusCat
      ? `<div class="drill-focus-bar">
          <span>專練分類：<strong>${escapeHtml(getGrammarCategoryLabel(state.grammarDrillFocusCat))}</strong>（${pool.length} 個句型）</span>
          <button type="button" class="mini-btn" data-act="clear-grammar-focus">✕ 改練全部文法</button>
        </div>`
      : '';

  if (pool.length === 0) {
    reviewStageEl.innerHTML = `
      <div class="empty-card">
        <div class="empty-icon-ring" aria-hidden="true">
          <svg class="sf" viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
        </div>
        <h3 tabindex="-1">還沒有收藏文法句型</h3>
        <p>看影片時點「本片文法」（或在 YouTube／Netflix 側欄點「文法」），一鍵提煉 Top 5 口語文法並收藏，就能在這裡做生活情境仿造練習。</p>
        <div class="btn-row" style="margin-top:6px">
          <button type="button" class="primary-btn" data-act="go-watch">去「看片」提煉文法</button>
          <button type="button" class="ghost-btn" data-act="go-library-grammar">看文法圖鑑</button>
        </div>
      </div>
    `;
    return;
  }

  if (state.grammarDrillLoading) {
    reviewStageEl.innerHTML = `${focusBannerHtml}<div class="empty-card" role="status" aria-live="polite"><h3>AI 正在設計 3 題文法仿造情境…</h3><p>把你收藏的影片句型放進日常對話中實戰練習，稍等 2–4 秒。</p></div>`;
    return;
  }

  if (state.grammarDrillError) {
    reviewStageEl.innerHTML = `${focusBannerHtml}<div class="empty-card"><h3>產生練習題失敗</h3><p>${escapeHtml(state.grammarDrillError)}</p><button type="button" class="primary-btn" data-act="gen-grammar-drill">再試一次</button></div>`;
    return;
  }

  if (state.grammarDrillQuestions.length === 0) {
    const catCounts = countGrammarCategories(basePool);
    const activeCats = GRAMMAR_CATEGORIES.filter((c) => catCounts[c.id] > 0);
    const catQuickBar =
      !focusedEntry && activeCats.length > 1
        ? `<div class="drill-cat-picker" role="group" aria-label="選擇練習分類">
            <button type="button" class="gram-cat-pill${!state.grammarDrillFocusCat ? ' active' : ''}" data-act="pick-drill-cat" data-cat="">全部 (${catCounts.all})</button>
            ${activeCats
              .map(
                (c) =>
                  `<button type="button" class="gram-cat-pill${state.grammarDrillFocusCat === c.id ? ' active' : ''}" data-act="pick-drill-cat" data-cat="${escapeHtml(c.id)}">${escapeHtml(c.label)} (${catCounts[c.id]})</button>`
              )
              .join('')}
          </div>`
        : '';
    const chipsHtml = pool
      .slice(0, 6)
      .map((g) => `<span class="pill cat-${escapeHtml(g.category)}">${escapeHtml(g.pattern)}</span>`)
      .join('');
    reviewStageEl.innerHTML = `
      ${focusBannerHtml}
      <div class="empty-card">
        <h3>文法仿造情境練習（3 題）</h3>
        <p>把你在影片學到的 ${pool.length} 個文法放進全新日常情境填空，答完會自動更新 SM-2 記憶排程。</p>
        ${catQuickBar}
        <div class="drill-preview-chips">${chipsHtml}</div>
        <button type="button" class="primary-btn" style="margin-top:8px" data-act="gen-grammar-drill">開始練習（3 題）</button>
      </div>
    `;
    return;
  }

  let correct = 0;
  const answered = Object.keys(state.grammarDrillAnswers).length;
  for (const [k, v] of Object.entries(state.grammarDrillAnswers)) {
    const qObj = state.grammarDrillQuestions[Number(k)];
    if (qObj && Number(qObj.correctIndex) === Number(v)) correct++;
  }

  const fallbackLang = focusedEntry?.lang || (state.reviewLang !== 'all' ? state.reviewLang : pool[0]?.lang || '');

  reviewStageEl.innerHTML = `
    ${focusBannerHtml}
    <div class="quiz-list">
      ${state.grammarDrillQuestions
        .map((q, qi) => {
          const isAns = qi in state.grammarDrillAnswers;
          const chosen = Number(state.grammarDrillAnswers[qi]);
          const correctIdx = Number(q.correctIndex);
          const gotRight = isAns && chosen === correctIdx;
          const qLangAttr = langAttr(q.lang || fallbackLang);
          return `
            <article class="quiz-card grammar-drill-card" aria-label="文法練習第 ${qi + 1} 題">
              <div class="drill-card-top">
                <span class="drill-q-num">第 ${qi + 1} 題</span>
                ${q.targetPattern ? `<span class="pill grammar"${qLangAttr}>${escapeHtml(q.targetPattern)}</span>` : ''}
              </div>
              ${
                q.scenario
                  ? `<div class="drill-scenario-box"><span class="drill-scenario-lbl">情境</span><span>${escapeHtml(q.scenario)}</span></div>`
                  : ''
              }
              <div class="drill-prompt"${qLangAttr}>${formatClozeHtml(q.prompt || '')}</div>
              <div class="quiz-choices">
                ${(q.choices || [])
                  .map((c, ci) => {
                    let cls = 'quiz-choice';
                    let badge = '';
                    if (isAns) {
                      if (ci === correctIdx) {
                        cls += ' correct';
                        badge = '<span class="quiz-badge correct">✓ 正確</span>';
                      } else if (ci === chosen) {
                        cls += ' wrong';
                        badge = '<span class="quiz-badge wrong">✗ 錯誤</span>';
                      }
                    }
                    const letter = String.fromCharCode(65 + ci);
                    return `<button type="button" class="${cls}" data-act="gram-drill-ans" data-qi="${qi}" data-ci="${ci}" ${isAns ? 'disabled' : ''}><span${qLangAttr}>${escapeHtml(letter)}. ${escapeHtml(c)}</span>${badge}</button>`;
                  })
                  .join('')}
              </div>
              ${
                isAns
                  ? `<div class="quiz-explain" data-gram-explain="${qi}" tabindex="-1">
                      <div><strong>${gotRight ? '✓ 答對！' : '✗ 答錯。'}</strong> ${escapeHtml(q.explanation || '')}</div>
                      ${q.formula ? `<div class="drill-explain-formula">公式：<strong${qLangAttr}>${escapeHtml(q.formula)}</strong></div>` : ''}
                      ${q.nativeTip ? `<div class="drill-tip">口語小技巧：${escapeHtml(q.nativeTip)}</div>` : ''}
                    </div>`
                  : ''
              }
            </article>
          `;
        })
        .join('')}
      <div class="btn-row" style="justify-content:space-between;align-items:center">
        <span style="font-size:13.5px;color:var(--sub)" role="status" aria-live="polite">${
          answered === state.grammarDrillQuestions.length
            ? `完成！答對 ${correct} / ${state.grammarDrillQuestions.length} 題（記憶排程已同步）`
            : `已作答 ${answered} / ${state.grammarDrillQuestions.length} 題`
        }</span>
        <button type="button" class="primary-btn" data-act="gen-grammar-drill">換 3 題再練</button>
      </div>
    </div>
  `;

  if (focusExplainQi >= 0) {
    reviewStageEl.querySelector(`[data-gram-explain="${focusExplainQi}"]`)?.focus();
  }
}

async function generateGrammarDrill() {
  const pool = getGrammarDrillPool();
  if (pool.length === 0) return;
  const reqSeq = ++state.grammarDrillReqSeq;
  const dueFirst = [...pool].sort((a, b) => (b.dueCount > 0 ? 1 : 0) - (a.dueCount > 0 ? 1 : 0));
  const sample = dueFirst.slice(0, 6);

  state.grammarDrillLoading = true;
  state.grammarDrillError = '';
  state.grammarDrillQuestions = [];
  state.grammarDrillAnswers = {};
  state.grammarDrillGradedKeys = {};
  renderGrammarDrill();
  announce('AI 正在設計 3 題文法仿造情境');

  const res = await callAi({
    geminiBody: buildGrammarDrillRequest({ patterns: sample, targetLang: state.config.targetLang }),
    groqBody: buildGroqGrammarDrillRequest({
      patterns: sample,
      targetLang: state.config.targetLang,
      model: state.config.groqModel,
    }),
  });
  if (reqSeq !== state.grammarDrillReqSeq) return;
  state.grammarDrillLoading = false;
  if (!res.ok || !Array.isArray(res.data?.questions) || res.data.questions.length === 0) {
    state.grammarDrillError = res.error || '產生文法練習失敗，請檢查 AI API Key';
    announce(state.grammarDrillError);
  } else {
    state.grammarDrillQuestions = res.data.questions;
    announce(`已產生 ${state.grammarDrillQuestions.length} 題文法仿造練習`);
  }
  if (state.activeTab === 'review' && state.reviewMode === 'grammar') {
    renderGrammarDrill();
  }
}

function syncGrammarDrillSrs(question, gotRight) {
  if (!question) return;
  const pool = getGrammarDrillPool();
  const targetNorm = String(question.targetPattern || '').trim().toLowerCase();
  const matchedGroup =
    pool.find((g) => g.key === state.grammarDrillFocusKey) ||
    pool.find((g) => g.pattern.toLowerCase() === targetNorm) ||
    pool.find((g) => targetNorm && g.key === normalizeGrammarKey(question.targetPattern, g.lang)) ||
    null;
  if (!matchedGroup || !Array.isArray(matchedGroup.itemIds) || matchedGroup.itemIds.length === 0) return;
  const grade = gotRight ? 'good' : 'again';
  let touched = false;
  for (const id of matchedGroup.itemIds) {
    if (state.grammarDrillGradedKeys[id]) continue;
    const target = state.store.items.find((i) => i.id === id);
    if (target) {
      target.srs = reviewItemSrs(target.srs, grade);
      target.updatedAt = Date.now();
      state.grammarDrillGradedKeys[id] = true;
      touched = true;
    }
  }
  if (touched) {
    state.store.updatedAt = Date.now();
    saveStore(true);
    updateReviewHeroOnly();
  }
}

function gradeCard(grade) {
  if (state.gradingInFlight) return;
  const card = state.reviewQueue[state.reviewIndex];
  if (!card) return;
  state.gradingInFlight = true;
  try {
    const target = state.store.items.find((i) => i.id === card.id);
    if (target) {
      target.srs = reviewItemSrs(target.srs, grade);
      target.updatedAt = Date.now();
      state.store.updatedAt = Date.now();
      saveStore(true);
    }
    state.reviewGraded++;
    state.reviewQueue.splice(state.reviewIndex, 1);
    if (state.reviewQueue.length === 0) {
      // Clear finished custom/practice-all overrides so switching tabs later won't resurrect the completed deck
      state.reviewCustomIds = null;
      state.reviewIncludeAll = false;
    }
    const gradeLabel = grade === 'again' ? '已排入 10 分鐘後重考' : grade === 'hard' ? '已排入明天複習' : '已標記熟練並拉長間隔';
    if (grade === 'again') {
      showToast('已排入 10 分鐘後再考一次');
    }
    if (state.reviewIndex >= state.reviewQueue.length) state.reviewIndex = 0;
    state.reviewFlipped = false;
    renderReviewView({ focusTarget: 'front' });
    const nextCard = state.reviewQueue[state.reviewIndex];
    if (nextCard) {
      announce(`${gradeLabel}。下一張：${nextCard.text}`);
    } else {
      announce(`${gradeLabel}。本輪複習已完成！`);
    }
  } finally {
    state.gradingInFlight = false;
  }
}

// --- TAB 2: WATCH YOUTUBE ---
function renderRecentVideoChips() {
  const ytVideos = Object.values(state.store.videos || {})
    .filter((v) => v.platform === 'youtube' && v.videoId)
    .sort((a, b) => (b.lastWatchedAt || 0) - (a.lastWatchedAt || 0))
    .slice(0, 8);

  if (ytVideos.length === 0) {
    recentVideoChipsEl.innerHTML = '';
    return;
  }
  recentVideoChipsEl.innerHTML = ytVideos
    .map((v) => {
      const safeSec = Math.max(0, Math.floor(Number(v.lastPositionSec) || 0));
      const fullTitle = v.title || v.videoId;
      return `<button type="button" class="recent-chip" data-vid="${escapeHtml(v.videoId)}" data-sec="${safeSec}" title="${escapeHtml(fullTitle)}"><span class="recent-chip-ic" aria-hidden="true">▶</span><span class="recent-chip-txt">${escapeHtml(fullTitle)}</span></button>`;
    })
    .join('');
}

let ytApiLoadPromise = null;
function ensureYouTubeIframeApi() {
  if (window.YT && window.YT.Player) {
    state.ytApiReady = true;
    return Promise.resolve();
  }
  if (ytApiLoadPromise) return ytApiLoadPromise;

  ytApiLoadPromise = new Promise((resolve, reject) => {
    let settled = false;
    const prev = window.onYouTubeIframeAPIReady;
    const cleanupOnFail = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const oldScript = document.getElementById('yt-iframe-api-script');
      if (oldScript) oldScript.remove();
      ytApiLoadPromise = null;
      reject(err);
    };

    const timer = setTimeout(() => {
      cleanupOnFail(new Error('YouTube 播放器 API 載入逾時'));
    }, 12000);

    window.onYouTubeIframeAPIReady = () => {
      try {
        prev?.();
      } catch {
        // ignore
      }
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      state.ytApiReady = true;
      resolve();
    };

    let s = document.getElementById('yt-iframe-api-script');
    if (s) s.remove();
    s = document.createElement('script');
    s.id = 'yt-iframe-api-script';
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => cleanupOnFail(new Error('無法載入 YouTube 播放器（目前可能離線）'));
    document.head.appendChild(s);
  });

  return ytApiLoadPromise;
}

function setWatchProgress(active, label = '', pct = 0, indeterminate = false) {
  watchProgressEl.hidden = !active;
  if (!active) {
    watchProgressTrackEl?.classList.remove('indeterminate');
    watchProgressEl.setAttribute('aria-valuenow', '0');
    watchProgressEl.removeAttribute('aria-valuetext');
    return;
  }
  watchProgressLabelEl.textContent = label;
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  watchProgressPctEl.textContent = indeterminate ? '' : `${p}%`;
  watchProgressTrackEl?.classList.toggle('indeterminate', Boolean(indeterminate));
  if (indeterminate) {
    watchProgressEl.removeAttribute('aria-valuenow');
    watchProgressEl.setAttribute('aria-valuetext', label || '處理中');
  } else {
    watchProgressFillEl.style.width = `${p}%`;
    watchProgressEl.setAttribute('aria-valuenow', String(p));
    watchProgressEl.setAttribute('aria-valuetext', `${label} ${p}%`);
  }
}

function updateWatchTitleUI() {
  if (state.watchTitle) {
    watchVideoTitleEl.textContent = state.watchTitle;
    watchVideoTitleEl.hidden = false;
  } else {
    watchVideoTitleEl.textContent = '';
    watchVideoTitleEl.hidden = true;
  }
}

function setTranscribeBtnState(running, hasPartial = false) {
  watchAiTranscribeBtnEl.classList.toggle('is-stop', Boolean(running));
  watchAiTranscribeBtnEl.textContent = running ? '停止聽打' : hasPartial ? '繼續聽打' : 'AI 聽打';
}

function disableNativeYouTubeCaptions() {
  const p = state.ytPlayer;
  if (!p) return;
  try { p.unloadModule?.('captions'); } catch {}
  try { p.unloadModule?.('cc'); } catch {}
  try { p.setOption?.('captions', 'track', {}); } catch {}
  try { p.setOption?.('cc', 'track', {}); } catch {}
}

async function fetchJsonWithTimeout(url, timeoutMs = 4500, options = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...options, signal: ctrl.signal });
    const data = await resp.json().catch(() => ({}));
    return { ok: resp.ok, status: resp.status, data };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchNoembedTitle(videoId, token) {
  try {
    const res = await fetchJsonWithTimeout(
      `https://noembed.com/embed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`,
      3500
    );
    if (token !== state.watchSessionToken) return;
    if (res.ok && res.data?.title && !state.watchTitle) {
      state.watchTitle = String(res.data.title).trim();
      updateWatchTitleUI();
      state.watchTimerLang = resolveWatchTimerLang();
    }
  } catch {
    // Non-critical
  }
}

async function waitForWatchDuration(maxWaitMs = 2000) {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    const d = Number(state.ytPlayer?.getDuration?.() || 0);
    if (d > 5) {
      state.watchDurationSec = Math.round(d);
      return state.watchDurationSec;
    }
    if (state.watchDurationSec > 5) return state.watchDurationSec;
    await new Promise((r) => setTimeout(r, 200));
  }
  return Math.round(state.watchDurationSec || Number(state.ytPlayer?.getDuration?.() || 0) || 0);
}

async function watchCountdownWait(seconds, token, runCheckFn, onTick) {
  for (let left = seconds; left > 0; left--) {
    if (token !== state.watchSessionToken || !runCheckFn()) return false;
    onTick?.(left);
    await new Promise((r) => setTimeout(r, 1000));
  }
  return token === state.watchSessionToken && runCheckFn();
}

function isMotherTongue(lang) {
  const src = normalizeLangCode(lang);
  const tgt = normalizeLangCode(state.config.targetLang || 'zh-Hant');
  return Boolean(src && src !== 'unknown' && tgt && tgt !== 'unknown' && src === tgt);
}

function resolveWatchTimerLang() {
  let resolved = '';
  if (state.watchActiveTrack?.kind === 'ai' && state.watchSourceLang) {
    resolved = state.watchSourceLang;
  } else {
    const tLang = inferTitleSpokenLang(state.watchTitle);
    const cBase = normalizeLangCode(state.watchSourceLang);
    if (tLang && (cBase === 'unknown' || cBase === 'en' || cBase === 'zh')) {
      resolved = tLang;
    } else {
      resolved = state.watchSourceLang || '';
    }
  }
  if (!resolved || isMotherTongue(resolved)) return '';
  return resolved;
}

function resolveWatchItemLang() {
  return resolveWatchTimerLang() || state.watchSourceLang || 'en';
}

function getTotalLangSecInStore(lang) {
  const norm = normalizeLangCode(lang);
  if (!norm || norm === 'unknown') return 0;
  let total = 0;
  for (const day of Object.values(state.store.days || {})) {
    total += Number(day?.byLang?.[norm]) || 0;
  }
  return total;
}

let levelUpTimer = null;
function showLevelUpCelebration({ langLabel, prevLevel, newLevel, job, jobAdvanced }) {
  if (!levelUpBannerEl) return;
  const kicker = jobAdvanced ? `🍁 恭喜${job.rankLabel}轉職！LEVEL UP!! 🍁` : '✨ LEVEL UP!! ✨';
  const main = `${langLabel} Lv.${prevLevel} → Lv.${newLevel}`;
  const sub = `${job.badge} ${job.rankLabel}・${job.title}`;
  levelUpBannerEl.innerHTML = `
    <div class="levelup-card">
      <div class="levelup-kicker">${escapeHtml(kicker)}</div>
      <div class="levelup-main">${escapeHtml(main)}</div>
      <div class="levelup-sub">${escapeHtml(sub)}</div>
    </div>
  `;
  levelUpBannerEl.hidden = false;
  levelUpBannerEl.style.animation = 'none';
  void levelUpBannerEl.offsetWidth;
  levelUpBannerEl.style.animation = '';
  if (levelUpTimer) clearTimeout(levelUpTimer);
  levelUpTimer = setTimeout(() => {
    levelUpBannerEl.hidden = true;
  }, 3700);
}

function flushWatchTimer() {
  const secs = state.watchPendingSec;
  const lang = state.watchTimerLang || resolveWatchTimerLang();
  if (secs <= 0 || !state.watchVideoId || !lang || isMotherTongue(lang)) {
    if (!lang || isMotherTongue(lang)) state.watchPendingSec = 0;
    return;
  }
  state.watchPendingSec = 0;
  state.watchFlushedOnce = true;
  const prevTotalSec = getTotalLangSecInStore(lang);
  const posSec = Math.floor(state.ytPlayer?.getCurrentTime?.() || 0);
  recordStudyHeartbeat(state.store, {
    platform: 'youtube',
    videoId: state.watchVideoId,
    title: state.watchTitle || `YouTube ${state.watchVideoId}`,
    url: `https://www.youtube.com/watch?v=${state.watchVideoId}`,
    lang,
    seconds: secs,
    positionSec: posSec,
  });
  const nextTotalSec = getTotalLangSecInStore(lang);
  const lvUp = detectLevelUp(prevTotalSec, nextTotalSec);
  if (lvUp) {
    showLevelUpCelebration({
      langLabel: getLangDisplayName(lang),
      ...lvUp,
    });
  }
  saveStore(true);
}

function isSentenceSavedInWatch(text) {
  const s = String(text || '').trim().toLowerCase();
  return state.store.items.some(
    (i) =>
      i.type === 'sentence' &&
      i.platform === 'youtube' &&
      i.videoId === state.watchVideoId &&
      String(i.text || '').trim().toLowerCase() === s
  );
}

function syncWatchWordFocusability() {
  const wordsHidden = Boolean(state.watchHideAll || state.watchHideOrig);
  watchSubBoxEl.inert = Boolean(state.watchHideAll);
  watchOrigLineEl.inert = wordsHidden;
  watchOrigLineEl.querySelectorAll('.sl-word').forEach((el) => {
    el.tabIndex = wordsHidden ? -1 : 0;
  });
}

function syncWatchVisibilityUI() {
  watchSubBoxEl.classList.toggle('all-hidden', state.watchHideAll);
  if (state.watchHideAll) watchSubBoxEl.setAttribute('aria-hidden', 'true');
  else watchSubBoxEl.removeAttribute('aria-hidden');

  watchOrigLineEl.classList.toggle('is-hidden', state.watchHideOrig);
  if (state.watchHideOrig) watchOrigLineEl.setAttribute('aria-hidden', 'true');
  else watchOrigLineEl.removeAttribute('aria-hidden');

  watchTransLineEl.classList.toggle('is-hidden', state.watchHideTrans);
  if (state.watchHideTrans) watchTransLineEl.setAttribute('aria-hidden', 'true');
  else watchTransLineEl.removeAttribute('aria-hidden');

  syncWatchWordFocusability();

  btnAutoPauseEl.classList.toggle('is-on', state.watchAutoPause);
  btnAutoPauseEl.setAttribute('aria-pressed', state.watchAutoPause ? 'true' : 'false');

  btnHideAllEl.classList.toggle('is-on', state.watchHideAll);
  btnHideAllEl.setAttribute('aria-pressed', state.watchHideAll ? 'true' : 'false');

  btnCycleVisEl.textContent = state.watchHideTrans
    ? '藏翻譯'
    : state.watchHideOrig
      ? '藏原文'
      : '雙語';
  btnCycleVisEl.classList.toggle('is-on', state.watchHideTrans || state.watchHideOrig);
  watchTranscriptListEl.querySelectorAll('.t-orig').forEach((el) => {
    const hide = Boolean(state.watchHideOrig);
    el.classList.toggle('is-hidden', hide);
    if (hide) el.setAttribute('aria-hidden', 'true');
    else el.removeAttribute('aria-hidden');
  });
  watchTranscriptListEl.querySelectorAll('.t-trans').forEach((el) => {
    const hide = Boolean(state.watchHideTrans);
    el.classList.toggle('is-hidden', hide);
    if (hide) el.setAttribute('aria-hidden', 'true');
    else el.removeAttribute('aria-hidden');
  });
}

function getActiveOrVisibleWatchCue() {
  if (state.watchCues.length === 0) return null;
  if (controller.activeIndex >= 0 && state.watchCues[controller.activeIndex]) {
    return state.watchCues[controller.activeIndex];
  }
  if (state.watchDisplayedCueIndex >= 0 && state.watchCues[state.watchDisplayedCueIndex]) {
    return state.watchCues[state.watchDisplayedCueIndex];
  }
  if (controller.focusedIndex >= 0 && state.watchCues[controller.focusedIndex]) {
    return state.watchCues[controller.focusedIndex];
  }
  return state.watchCues[0] || null;
}

function scrollTranscriptRowIntoContainer(rowEl) {
  if (!rowEl || !watchTranscriptListEl) return;
  const list = watchTranscriptListEl;
  const rowTop = rowEl.offsetTop;
  const targetTop = Math.max(0, rowTop - Math.round(list.clientHeight * 0.35));
  list.scrollTo({ top: targetTop, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

let cachedWatchKnownKey = '';
let cachedWatchKnownIndex = null;

function getWatchCrossVideoKnownIndex() {
  const key = `${state.store.updatedAt || 0}::${state.store.items.length}`;
  if (cachedWatchKnownIndex && cachedWatchKnownKey === key) return cachedWatchKnownIndex;
  const raw = buildCrossVideoKnownIndex(state.store);
  const singleMap = new Map();
  const phraseFirstMap = new Map();
  for (const w of raw.words) {
    if (/\s/.test(w.term)) {
      const first = w.term.split(' ')[0];
      if (!phraseFirstMap.has(first)) phraseFirstMap.set(first, []);
      phraseFirstMap.get(first).push({ term: w.term, entry: w });
    } else {
      singleMap.set(w.term, w);
    }
  }
  const sentenceMap = new Map();
  for (const s of raw.sentences) {
    sentenceMap.set(s.key, s);
  }
  cachedWatchKnownKey = key;
  cachedWatchKnownIndex = { singleMap, phraseFirstMap, sentenceMap };
  return cachedWatchKnownIndex;
}

function getWatchWordInflectionStems(w) {
  if (!/^[a-z]{4,}$/.test(w)) return [];
  const len = w.length;
  const out = [];
  if (len >= 5 && w.endsWith('ies')) out.push(w.slice(0, -3) + 'y');
  if (len >= 5 && w.endsWith('ied')) out.push(w.slice(0, -3) + 'y');
  if (len >= 5 && w.endsWith('es')) {
    out.push(w.slice(0, -2));
    out.push(w.slice(0, -1));
  }
  if (len >= 4 && w.endsWith('s') && !w.endsWith('ss')) out.push(w.slice(0, -1));
  if (len >= 5 && w.endsWith('ed')) {
    out.push(w.slice(0, -2));
    out.push(w.slice(0, -1));
    if (len >= 6 && w[len - 3] === w[len - 4]) out.push(w.slice(0, -3));
  }
  if (len >= 6 && w.endsWith('ing')) {
    out.push(w.slice(0, -3));
    out.push(w.slice(0, -3) + 'e');
    if (len >= 7 && w[len - 4] === w[len - 5]) out.push(w.slice(0, -4));
  }
  return out.filter((c) => c.length >= 3);
}

function renderWatchActiveCue(idx, force = false) {
  const cue = idx >= 0 ? state.watchCues[idx] : null;
  if (!cue) {
    state.watchDisplayedCueIndex = -1;
    if (state.watchLastCueId !== null || force) {
      state.watchLastCueId = null;
      state.watchPhraseStartIdx = -1;
      if (state.watchCues.length > 0) {
        watchOrigLineEl.removeAttribute('lang');
        watchOrigLineEl.textContent = '…';
        watchTransLineEl.textContent = '';
      }
      btnSaveCueEl.classList.remove('is-on');
      btnSaveCueEl.setAttribute('aria-pressed', 'false');
      btnSaveCueEl.innerHTML = '<span aria-hidden="true">☆</span> 存句';
    }
    return;
  }

  state.watchDisplayedCueIndex = idx;
  if (state.watchLastCueId !== cue.id || force) {
    const cueChanged = state.watchLastCueId !== cue.id;
    state.watchLastCueId = cue.id;
    if (cueChanged) {
      state.watchPhraseStartIdx = -1;
      if (state.watchPhraseSelection && state.watchPhraseSelection.cue?.id !== cue.id) {
        clearWatchPhraseSelection(false);
      }
    }
    const bcp = getBcp47Lang(state.watchSourceLang);
    if (bcp) watchOrigLineEl.setAttribute('lang', bcp);
    else watchOrigLineEl.removeAttribute('lang');

    const wordLangAttr = langAttr(state.watchSourceLang);
    const wordTabIdx = state.watchHideAll || state.watchHideOrig ? -1 : 0;
    const displayCueText = cleanCaptionText(cue.text) || String(cue.text || '');
    const tokens = tokenizeText(displayCueText, state.watchSourceLang || 'en');
    watchOrigLineEl.innerHTML = tokens
      .map((t) => {
        if (!t.isWord) return escapeHtml(t.text);
        return `<button type="button" class="sl-word"${wordLangAttr} tabindex="${wordTabIdx}" data-word="${escapeHtml(
          t.text
        )}" title="點一下查詞｜長按或右鍵背景秒存">${escapeHtml(t.text)}</button>`;
      })
      .join('');
    // Highlight BOTH current-video saved words AND cross-video learned/mastered words & phrases
    const wordEls = Array.from(watchOrigLineEl.querySelectorAll('.sl-word'));
    const cueLower = cleanCaptionText(cue.text).toLowerCase();
    const localSavedTerms = state.store.items
      .filter(
        (i) =>
          i.type === 'word' &&
          i.platform === 'youtube' &&
          i.videoId === state.watchVideoId &&
          cleanCaptionText(i.sentence).toLowerCase() === cueLower
      )
      .map((i) => String(i.text || '').trim().toLowerCase())
      .filter(Boolean);

    const knownIdx = getWatchCrossVideoKnownIndex();
    const localSavedSet = new Set();
    const knownMatchByIdx = new Map();

    if (localSavedTerms.length > 0 && wordEls.length > 0) {
      const termSet = new Set(localSavedTerms);
      for (let i = 0; i < wordEls.length; i++) {
        const w = String(wordEls[i].dataset.word || wordEls[i].textContent || '').trim().toLowerCase();
        if (termSet.has(w)) localSavedSet.add(i);
      }
      const phraseTerms = localSavedTerms.filter(
        (t) => !wordEls.some((el) => String(el.dataset.word || el.textContent || '').trim().toLowerCase() === t)
      );
      if (phraseTerms.length > 0) {
        const phraseSet = new Set(phraseTerms);
        const maxLen = Math.max(...phraseTerms.map((t) => t.length));
        for (let i = 0; i < wordEls.length; i++) {
          for (let j = i + 1; j < Math.min(wordEls.length, i + 14); j++) {
            const spanText = extractWatchPhraseFromRange(wordEls, i, j).toLowerCase();
            if (!spanText) continue;
            if (phraseSet.has(spanText)) {
              for (let k = i; k <= j; k++) localSavedSet.add(k);
            }
            if (spanText.length >= maxLen + 2) break;
          }
        }
      }
    }

    if (wordEls.length > 0 && (knownIdx.singleMap.size > 0 || knownIdx.phraseFirstMap.size > 0)) {
      for (let i = 0; i < wordEls.length; i++) {
        const w = String(wordEls[i].dataset.word || wordEls[i].textContent || '').trim().toLowerCase();
        if (!w) continue;
        const singleHit = resolveKnownWordEntry(w, knownIdx.singleMap);
        if (singleHit) knownMatchByIdx.set(i, singleHit);

        if (knownIdx.phraseFirstMap.size > 0) {
          let candidates = knownIdx.phraseFirstMap.get(w) || null;
          if (!candidates) {
            for (const stem of getWatchWordInflectionStems(w)) {
              const bucket = knownIdx.phraseFirstMap.get(stem);
              if (bucket) {
                candidates = bucket;
                break;
              }
            }
          }
          if (candidates && candidates.length > 0) {
            const maxSpan = Math.min(wordEls.length - 1, i + 10);
            for (let j = i + 1; j <= maxSpan; j++) {
              const rawSpan = extractWatchPhraseFromRange(wordEls, i, j).toLowerCase();
              if (!rawSpan) continue;
              const hit = candidates.find((p) => {
                if (p.term === rawSpan) return true;
                const spIdx = rawSpan.indexOf(' ');
                if (spIdx > 0) {
                  const rest = rawSpan.slice(spIdx);
                  for (const stem of getWatchWordInflectionStems(w)) {
                    if (stem + rest === p.term) return true;
                  }
                }
                return false;
              });
              if (hit) {
                for (let k = i; k <= j; k++) knownMatchByIdx.set(k, hit.entry);
              }
            }
          }
        }
      }
    }

    wordEls.forEach((el, i) => {
      const entry = knownMatchByIdx.get(i) || null;
      const isMastered = Boolean(entry && entry.status === 'mastered');
      const isLearning = !isMastered && (localSavedSet.has(i) || Boolean(entry));
      el.classList.toggle('is-saved', isLearning);
      el.classList.toggle('is-mastered', isMastered);
      if (isMastered) {
        const gloss = entry?.meaning ? `✓ 已熟練 · ${entry.meaning}` : '✓ 已熟練';
        el.dataset.gloss = gloss;
        el.title = entry?.meaning ? `✓ 已熟練：${entry.meaning}｜點一下查詞` : '✓ 已熟練｜點一下查詞';
      } else if (isLearning) {
        const gloss = entry?.meaning ? `學習中 · ${entry.meaning}` : '學習中（已收藏）';
        el.dataset.gloss = gloss;
        el.title = entry?.meaning
          ? `學習中：${entry.meaning}｜點一下查詞｜Shift+單點或長按秒存`
          : '學習中（已收藏）｜點一下查詞｜Shift+單點或長按秒存';
      } else {
        el.removeAttribute('data-gloss');
      }
    });

    const pendingHint =
      !cue.translation && state.watchTranslating && !isMotherTongue(state.watchSourceLang)
        ? '翻譯中…'
        : '';
    watchTransLineEl.textContent = cue.translation || pendingHint;

    const saved = isSentenceSavedInWatch(cue.text);
    const knownSent = !saved ? knownIdx.sentenceMap.get(normalizeSentenceKeyForMatch(cue.text)) || null : null;
    btnSaveCueEl.classList.toggle('is-on', saved);
    btnSaveCueEl.classList.toggle('is-known-sent', Boolean(knownSent));
    btnSaveCueEl.setAttribute('aria-pressed', saved ? 'true' : 'false');
    if (saved) {
      btnSaveCueEl.innerHTML = '<span aria-hidden="true">★</span> 已存句';
      btnSaveCueEl.title = '取消收藏此句';
    } else if (knownSent) {
      btnSaveCueEl.innerHTML = `<span aria-hidden="true">★</span> ${knownSent.status === 'mastered' ? '已熟練句' : '他片學過'}`;
      btnSaveCueEl.title = knownSent.meaning ? `已在其他影片學過：${knownSent.meaning}` : '已在其他影片學過此句';
    } else {
      btnSaveCueEl.innerHTML = '<span aria-hidden="true">☆</span> 存句';
      btnSaveCueEl.title = '收藏此句';
    }

    watchTranscriptListEl.querySelectorAll('.t-row.active').forEach((el) => {
      el.classList.remove('active');
      el.removeAttribute('aria-current');
    });
    const rowEl = watchTranscriptListEl.querySelector(`.t-row[data-idx="${idx}"]`);
    if (rowEl) {
      rowEl.classList.add('active');
      rowEl.setAttribute('aria-current', 'true');
      if (state.watchFollow) {
        scrollTranscriptRowIntoContainer(rowEl);
      }
    }
  }
}

function syncWatchPlaybackOnce(force = false) {
  if (state.watchCues.length === 0) return;
  if (!force && Date.now() < state.watchSeekLockUntil) return;
  const ytState = state.ytPlayer?.getPlayerState?.();
  const isPlaying = ytState === 1;
  const timeMs = (state.ytPlayer?.getCurrentTime?.() || 0) * 1000;
  const tickRes = controller.tick(timeMs, isPlaying);

  if (tickRes.shouldPause) {
    state.ytPlayer?.pauseVideo?.();
    if (tickRes.focusedIndex >= 0) renderWatchActiveCue(tickRes.focusedIndex, force);
    return;
  }
  if (tickRes.activeIndex >= 0) {
    renderWatchActiveCue(tickRes.activeIndex, force);
  } else if (!isPlaying) {
    // Keep last spoken cue visible when paused so user can tap any word; at 0:00 show cue 0 preview!
    if (tickRes.focusedIndex >= 0) {
      renderWatchActiveCue(tickRes.focusedIndex, force);
    } else if (timeMs <= (state.watchCues[0]?.endMs || 5000)) {
      renderWatchActiveCue(0, force);
    } else {
      renderWatchActiveCue(-1, force);
    }
  } else {
    renderWatchActiveCue(-1, force);
  }
}

function renderWatchTranscript() {
  const q = state.watchSearch.trim().toLowerCase();
  if (state.watchCues.length === 0) {
    watchTranscriptListEl.innerHTML = state.watchTranscribing
      ? '<div style="padding:20px;text-align:center;color:var(--sub);font-size:13px">正在產生雙語字幕，前 30 秒約 4–6 秒內會出現…</div>'
      : '<div style="padding:20px;text-align:center;color:var(--muted);font-size:13px">尚無字幕。可按上方「AI 聽打」或「匯入字幕」(.srt/.vtt)。</div>';
    return;
  }
  const activeIdx =
    controller.activeIndex >= 0 ? controller.activeIndex : state.watchDisplayedCueIndex;
  const hideOrigCls = state.watchHideOrig ? ' is-hidden' : '';
  const hideOrigAria = state.watchHideOrig ? ' aria-hidden="true"' : '';
  const hideTransCls = state.watchHideTrans ? ' is-hidden' : '';
  const hideTransAria = state.watchHideTrans ? ' aria-hidden="true"' : '';
  const origLangAttr = langAttr(state.watchSourceLang);

  watchTranscriptListEl.innerHTML = state.watchCues
    .map((c, idx) => {
      if (q && !(c.text || '').toLowerCase().includes(q) && !(c.translation || '').toLowerCase().includes(q)) {
        return '';
      }
      const saved = isSentenceSavedInWatch(c.text);
      const isAct = idx === activeIdx;
      return `
        <div class="t-row${isAct ? ' active' : ''}" data-idx="${idx}"${isAct ? ' aria-current="true"' : ''}>
          <button type="button" class="t-row-main" data-jump-idx="${idx}">
            <span class="t-time">${escapeHtml(formatTimestamp(c.startMs))}</span>
            <span>
              <span class="t-orig${hideOrigCls}"${origLangAttr}${hideOrigAria} style="display:block">${escapeHtml(cleanCaptionText(c.text) || c.text)}</span>
              ${c.translation ? `<span class="t-trans${hideTransCls}"${hideTransAria} style="display:block">${escapeHtml(c.translation)}</span>` : ''}
            </span>
          </button>
          <button type="button" class="t-star${saved ? ' saved' : ''}" data-row-star="${idx}" aria-pressed="${saved ? 'true' : 'false'}" aria-label="${saved ? '取消收藏此句' : '收藏此句'}"><span aria-hidden="true">${saved ? '★' : '☆'}</span></button>
        </div>
      `;
    })
    .join('');
}

function persistCurrentWatchSubCache() {
  if (!state.watchVideoId || state.watchCues.length === 0) return;
  saveCachedWatchSub(state.watchVideoId, state.config.targetLang, {
    title: state.watchTitle,
    sourceLang: state.watchSourceLang,
    trackName: state.watchActiveTrack?.name || '',
    trackKind: state.watchActiveTrack?.kind || '',
    durationSec: state.watchDurationSec,
    cues: state.watchCues,
    chunks: state.watchAiCompleted ? {} : state.watchAiChunks,
    completed: state.watchAiCompleted,
  });
}

function applyWatchCues(
  cues,
  lang,
  trackLabel = '',
  { preserveTranslations = false, preservePlayback = false } = {}
) {
  const prevTimerLang = state.watchTimerLang;
  if (preserveTranslations && state.watchCues.length > 0) {
    const prevMap = new Map();
    for (const old of state.watchCues) {
      if (old.translation) prevMap.set(`${Math.round(old.startMs / 500)}::${old.text}`, old);
    }
    for (const c of cues) {
      if (!c.translation) {
        const hit = prevMap.get(`${Math.round(c.startMs / 500)}::${c.text}`);
        if (hit) {
          c.translation = hit.translation;
          c.translationSource = hit.translationSource || '';
        }
      }
    }
  }

  state.watchCues = cues;
  state.watchSourceLang = lang || 'en';
  state.watchLastCueId = null;
  if (preservePlayback && typeof controller.updateCuesPreserveState === 'function') {
    controller.updateCuesPreserveState(cues);
  } else {
    controller.setCues(cues);
  }
  controller.setAutoPause(state.watchAutoPause);
  watchStatusTextEl.textContent = `${trackLabel || getLangDisplayName(lang)} · ${cues.length} 句`;
  renderWatchTranscript();
  syncWatchVisibilityUI();
  syncWatchPlaybackOnce(true);

  if (state.watchTracks.length === 0) {
    const lbl = `${trackLabel || getLangDisplayName(lang)} (${getLangDisplayName(state.watchSourceLang)} · ${cues.length} 句)`;
    watchTrackSelectEl.innerHTML = `<option value="ai">${escapeHtml(lbl)}</option>`;
  }

  const nextTimerLang = resolveWatchTimerLang();
  if (
    prevTimerLang &&
    nextTimerLang &&
    normalizeLangCode(prevTimerLang) !== normalizeLangCode(nextTimerLang)
  ) {
    reassignRecentVideoLang(state.store, {
      platform: 'youtube',
      videoId: state.watchVideoId,
      fromLang: prevTimerLang,
      toLang: nextTimerLang,
    });
    saveStore(true);
  }
  state.watchTimerLang = nextTimerLang;
  persistCurrentWatchSubCache();
}

async function translateWatchCuesBatch(token) {
  if (token !== state.watchSessionToken || state.watchCues.length === 0) return;
  if (isMotherTongue(state.watchSourceLang)) return;
  if (!state.config.apiKey && !state.config.groqApiKey) return;
  if (state.watchTranslating) return;

  const BATCH_SIZE = 25;
  const initialBatches = planTranslationBatches(state.watchCues, Math.max(0, state.watchActiveIndex || 0), BATCH_SIZE);
  if (initialBatches.length === 0) return;

  state.watchTranslating = true;
  const runId = ++state.watchTranslateRunId;
  const isCancelled = () => token !== state.watchSessionToken || runId !== state.watchTranslateRunId;
  const cueAttempts = new Map();
  const MAX_CUE_ATTEMPTS = 2;

  try {
    while (!isCancelled()) {
      const rawBatches = planTranslationBatches(state.watchCues, Math.max(0, state.watchActiveIndex || 0), BATCH_SIZE);
      const batches = rawBatches
        .map((b) => ({
          ...b,
          cues: (b.cues || []).filter((c) => (cueAttempts.get(c.id) || 0) < MAX_CUE_ATTEMPTS),
        }))
        .filter((b) => b.cues.length > 0);
      if (batches.length === 0) break;

      const doneBase = Math.max(0, Math.ceil(state.watchCues.length / BATCH_SIZE) - batches.length);
      const total = doneBase + batches.length;
      let done = doneBase;
      let appliedInPass = 0;

      for (let i = 0; i < batches.length; i++) {
        const batch = batches[i];
        let errs = 0;

        while (true) {
          if (isCancelled()) return;
          if (!state.watchTranscribing) {
            setWatchProgress(true, `AI 翻譯中（${done + 1}/${total} 批）`, (done / total) * 100);
          }

          const runSubBatch = async (subCues) => {
            const r = await callAi({
              geminiBody: buildBatchTranslateRequest({
                cues: subCues,
                sourceLang: state.watchSourceLang,
                targetLang: state.config.targetLang,
                videoTitle: state.watchTitle,
              }),
              groqBody: buildGroqBatchTranslateRequest({
                cues: subCues,
                sourceLang: state.watchSourceLang,
                targetLang: state.config.targetLang,
                videoTitle: state.watchTitle,
                model: state.config.groqModel,
              }),
            });
            if (!r.ok) return r;
            const l = Array.isArray(r.data?.translations) ? r.data.translations : [];
            return { ok: true, ...validateBatchTranslations(subCues, l) };
          };

          const res = await runSubBatch(batch.cues);
          if (isCancelled()) return;

          if (res.ok) {
            for (const bc of batch.cues) {
              cueAttempts.set(bc.id, (cueAttempts.get(bc.id) || 0) + 1);
            }
            let validatedMap = res.translations || {};
            if (res.needsSplitRetry && batch.cues.length > 8) {
              const mid = Math.ceil(batch.cues.length / 2);
              const left = await runSubBatch(batch.cues.slice(0, mid));
              if (isCancelled()) return;
              const right = await runSubBatch(batch.cues.slice(mid));
              if (isCancelled()) return;
              validatedMap = {};
              if (left.ok && !left.needsSplitRetry) Object.assign(validatedMap, left.translations);
              if (right.ok && !right.needsSplitRetry) Object.assign(validatedMap, right.translations);
            }
            for (const [idStr, text] of Object.entries(validatedMap)) {
              const id = Number(idStr);
              if (
                !Number.isInteger(id) ||
                id < 0 ||
                id >= state.watchCues.length ||
                state.watchCues[id]?.id !== id
              ) {
                continue;
              }
              const c = state.watchCues[id];
              if (text) {
                c.translation = text;
                c.translationSource = 'gemini';
                appliedInPass++;
              }
            }
            done++;
            renderWatchTranscript();
            syncWatchPlaybackOnce(true);
            persistCurrentWatchSubCache();
            break;
          }

          if (
            res.errorCode === 'NO_API_KEY' ||
            res.errorCode === 'INVALID_KEY' ||
            res.errorCode === 'AUTH_ERROR' ||
            res.errorCode === 'MODEL_NOT_FOUND'
          ) {
            if (!state.watchTranscribing) setWatchProgress(false);
            showToast(res.error || '請檢查 AI API 設定');
            return;
          }

          if (res.errorCode === 'RATE_LIMITED') {
            const waitSec = Math.max(8, Math.min(60, Number(res.retryAfterSec) || 16));
            const ok = await watchCountdownWait(waitSec, token, () => !isCancelled(), (left) => {
              if (!state.watchTranscribing) {
                setWatchProgress(true, `AI 額度冷卻 ${left}s 後續翻（${done}/${total} 批）`, (done / total) * 100);
              }
            });
            if (!ok) return;
            continue;
          }

          errs++;
          if (errs <= 2) {
            const ok = await watchCountdownWait(3 * errs, token, () => !isCancelled(), (left) => {
              if (!state.watchTranscribing) {
                setWatchProgress(true, `AI 翻譯重試中 ${left}s…`, (done / total) * 100);
              }
            });
            if (!ok) return;
            continue;
          }

          if (!state.watchTranscribing) setWatchProgress(false);
          showToast(res.error || 'AI 翻譯暫停');
          return;
        }

        if (i < batches.length - 1 || state.watchTranscribing) {
          await new Promise((r) => setTimeout(r, 1500));
        }
      }

      if (appliedInPass === 0 && !state.watchTranscribing) {
        break;
      }
    }
  } finally {
    if (runId === state.watchTranslateRunId) {
      state.watchTranslating = false;
      if (!state.watchTranscribing) setWatchProgress(false);
    }
  }
}

async function fetchTrackFromBackend(track, token) {
  const base = String(state.config.serverUrl || '').trim().replace(/\/+$/, '');
  if (!base || !track || token !== state.watchSessionToken) return false;
  watchStatusTextEl.textContent = '載入官方字幕中…';
  setWatchProgress(true, '載入 YouTube 字幕中…', 20, true);
  try {
    const u = `${base}/api/yt/caption?v=${encodeURIComponent(state.watchVideoId)}&lang=${encodeURIComponent(
      track.languageCode
    )}&kind=${encodeURIComponent(track.kind || '')}`;
    const capRes = await fetchJsonWithTimeout(u, 10000);
    const data = capRes.data || {};
    if (token !== state.watchSessionToken) return false;
    if (!capRes.ok || !data.ok || !data.body) {
      setWatchProgress(false);
      watchStatusTextEl.textContent = data.error || '字幕載入失敗';
      return false;
    }
    const cues = parseTimedText(data.body, {
      lang: track.languageCode,
      isAsr: track.kind === 'asr',
    });
    if (cues.length === 0) {
      setWatchProgress(false);
      watchStatusTextEl.textContent = '此字幕軌無內容';
      return false;
    }
    state.watchActiveTrack = track;
    state.watchAiCompleted = true;
    state.watchTranslateRunId++;
    state.watchTranslating = false;
    applyWatchCues(cues, track.languageCode, track.name);
    setWatchProgress(false);

    // Fetch built-in human/baseline translation if target lang differs, then upgrade via AI if not human-translated
    if (!isMotherTongue(track.languageCode)) {
      let gotHumanTrans = false;
      try {
        const tRes = await fetchJsonWithTimeout(`${u}&tlang=${encodeURIComponent(state.config.targetLang)}`, 8000);
        const tData = tRes.data || {};
        if (token !== state.watchSessionToken) return true;
        if (tRes.ok && tData.ok && tData.body) {
          const tCues = parseTimedText(tData.body, { lang: state.config.targetLang, isAsr: false });
          const aligned = alignTranslationCues(state.watchCues, tCues, state.config.targetLang);
          for (const [id, txt] of aligned.entries()) {
            if (state.watchCues[id] && !state.watchCues[id].translation) {
              state.watchCues[id].translation = txt;
              state.watchCues[id].translationSource = tData.humanTranslated ? 'human' : 'youtube';
            }
          }
          gotHumanTrans = Boolean(tData.humanTranslated && aligned.size >= Math.floor(state.watchCues.length * 0.5));
          renderWatchTranscript();
          syncWatchPlaybackOnce(true);
          persistCurrentWatchSubCache();
        } else if (tData.rateLimited && !state.config.apiKey && !state.config.groqApiKey) {
          watchStatusTextEl.textContent = `${track.name} · ${cues.length} 句（YouTube 翻譯限流，填 Gemini Key 可自動翻譯）`;
        }
      } catch {
        // Fall through cleanly to AI translation
      }
      if (!gotHumanTrans && token === state.watchSessionToken) {
        translateWatchCuesBatch(token);
      }
    }
    return true;
  } catch (err) {
    setWatchProgress(false);
    watchStatusTextEl.textContent = `無法載入字幕：${err?.message || ''}`;
    return false;
  }
}

function buildSmartTranscribeRanges(durationSec) {
  const total = Math.max(30, Math.ceil(durationSec || 180));
  const ranges = [];
  // Fast-start first 30s chunk so user sees bilingual subtitles in ~4-6 seconds!
  const firstEnd = Math.min(total, 30);
  ranges.push({ chunkIndex: 0, startSec: 0, endSec: firstEnd });
  let cursor = firstEnd;
  let idx = 1;
  while (cursor < total) {
    const end = Math.min(total, cursor + 45);
    ranges.push({ chunkIndex: idx++, startSec: cursor, endSec: end });
    cursor = end;
  }
  return ranges;
}

async function startWatchAiTranscribe({ autoStarted = false } = {}) {
  if (!state.watchVideoId) return;
  if (state.watchTranscribing) {
    state.watchTranscribeRunId++;
    state.watchTranscribing = false;
    setTranscribeBtnState(false, Object.keys(state.watchAiChunks || {}).length > 0 && !state.watchAiCompleted);
    setWatchProgress(false);
    if (state.watchCues.length > 0) {
      watchStatusTextEl.textContent = `已暫停聽打 · 目前 ${state.watchCues.length} 句可用`;
    }
    return;
  }

  const token = state.watchSessionToken;
  const runId = ++state.watchTranscribeRunId;
  const isCancelled = () => token !== state.watchSessionToken || runId !== state.watchTranscribeRunId;
  state.watchTranscribing = true;
  setTranscribeBtnState(true);

  const base = String(state.config.serverUrl || '').trim().replace(/\/+$/, '');
  let usedLocalWhisper = false;

  try {
    // 1. Try local M2 Whisper server first ONLY if configured & reachable quickly (2.5s timeout)
    if (base && isValidServerUrl(base) && !hasMixedContentIssue(base)) {
      try {
        const engine = await detectServerEngine(base, true);
        if (isCancelled()) return;
        if (engine === 'mlx-whisper') {
          setWatchProgress(true, '連線 Mac M2 Whisper 聽打中…', 5, true);
          watchStatusTextEl.textContent = 'Mac M2 Whisper 聽打中…';
          const startRes = await fetchJsonWithTimeout(`${base}/transcribe`, 8000, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ videoId: state.watchVideoId, language: 'auto' }),
          });
          if (isCancelled()) return;
          if (startRes.ok) {
            usedLocalWhisper = true;
            let lastRev = -1;
            let pollErrors = 0;
            while (!isCancelled()) {
              let jRes;
              try {
                jRes = await fetchJsonWithTimeout(
                  `${base}/job/${encodeURIComponent(state.watchVideoId)}`,
                  8000
                );
              } catch {
                pollErrors++;
                if (pollErrors >= 3) {
                  showToast('與本機 Whisper 連線中斷');
                  return;
                }
                await new Promise((r) => setTimeout(r, 1500));
                continue;
              }
              pollErrors = 0;
              const job = jRes.data || {};
              if (isCancelled()) return;
              setWatchProgress(true, job.stageText || 'Whisper 聽打中…', job.progress || 0, (job.progress || 0) <= 5);
              if (Array.isArray(job.cues) && job.cues.length > 0 && job.revision !== lastRev) {
                lastRev = job.revision;
                state.watchActiveTrack = { kind: 'ai', languageCode: job.detectedLang || 'ko', name: 'Whisper 原音' };
                applyWatchCues(job.cues, job.detectedLang || 'ko', 'Whisper 原音', {
                  preserveTranslations: true,
                  preservePlayback: true,
                });
                translateWatchCuesBatch(token);
              }
              if (job.status === 'done' || job.status === 'error' || job.status === 'cancelled') {
                state.watchAiCompleted = job.status === 'done';
                persistCurrentWatchSubCache();
                if (job.status === 'error') showToast(job.error || 'Whisper 失敗');
                else if (job.status === 'done') showToast('本機 Whisper 聽打完成！');
                return;
              }
              await new Promise((r) => setTimeout(r, 1500));
            }
            return;
          }
        }
      } catch {
        if (usedLocalWhisper) return;
        // Fall through cleanly to zero-server Gemini direct YouTube URL transcription!
      }
    }

    if (isCancelled()) return;

    // 2. Zero-server engine: Direct Gemini YouTube URL bilingual subtitles (works on 4G/5G HTTPS anywhere!)
    if (!state.config.apiKey) {
      if (state.watchCues.length === 0) {
        watchStatusTextEl.textContent = '需要 Gemini API Key 才能免伺服器產生雙語字幕';
        watchOrigLineEl.innerHTML =
          '請先設定 Gemini API Key（或貼上 Mac 配對連結）<br><button type="button" class="watch-sub-cta" data-watch-goto="settings">前往設定</button>';
        watchTransLineEl.textContent = '';
      } else {
        watchStatusTextEl.textContent = `已有 ${state.watchCues.length} 句字幕（填 Gemini Key 可自動翻譯或雲端續聽）`;
      }
      if (!autoStarted) showToast('請先在「設定」填入免費 Gemini API Key');
      return;
    }

    if (state.watchCues.length === 0) {
      watchOrigLineEl.textContent = '正在用 Gemini 產生前 30 秒雙語字幕…';
      watchTransLineEl.textContent = '約 4–6 秒就會出現，出現後自動接續整支影片';
      watchStatusTextEl.textContent = 'Gemini 雲端雙語字幕啟動中…';
      renderWatchTranscript();
    }
    setWatchProgress(true, 'Gemini 產生前 30 秒雙語字幕中…', 5, true);

    // Wait briefly for YouTube iframe to expose real duration (avoids hardcoded 300s mismatch)
    let dur = await waitForWatchDuration(2200);
    if (isCancelled()) return;
    let hasRealDuration = dur > 15;
    if (!hasRealDuration) dur = 240;

    const chunks = state.watchAiChunks && typeof state.watchAiChunks === 'object' ? { ...state.watchAiChunks } : {};
    let detectedLang = state.watchSourceLang || inferTitleSpokenLang(state.watchTitle) || 'auto';
    const ytUrl = `https://www.youtube.com/watch?v=${state.watchVideoId}`;
    const videoModelCandidates = Array.from(
      new Set([
        state.watchTranscribeModel,
        state.config.model,
        'gemini-2.5-flash',
        'gemini-2.5-flash-lite',
      ].filter(Boolean))
    );
    let activeModelIdx = 0;
    let endOfVideoConfirmed = false;

    while (!isCancelled()) {
      // Refresh duration dynamically once user hits play on iOS
      const liveDur = Number(state.ytPlayer?.getDuration?.() || 0);
      if (liveDur > 15) {
        dur = Math.round(liveDur);
        state.watchDurationSec = dur;
        hasRealDuration = true;
      }

      const ranges = buildSmartTranscribeRanges(dur);
      const pending = ranges.filter((r) => !(r.chunkIndex in chunks));
      if (pending.length === 0) {
        if (hasRealDuration) {
          state.watchAiCompleted = true;
          persistCurrentWatchSubCache();
        } else {
          watchStatusTextEl.textContent = `已聽打前 ${formatMmSs(dur)}（播放後可點「繼續聽打」補齊全片）`;
          persistCurrentWatchSubCache();
        }
        break;
      }

      // Smart seek-ahead: if user jumped to an untranscribed timestamp, transcribe THAT chunk next!
      const playSec = Number(state.ytPlayer?.getCurrentTime?.() || 0);
      let slice = pending[0];
      if (playSec >= 25) {
        const atHead = pending.find((r) => playSec >= r.startSec && playSec < r.endSec);
        if (atHead) slice = atHead;
      }

      const doneCount = ranges.length - pending.length;
      const pct = Math.round((doneCount / ranges.length) * 100);
      const rangeStr = `${formatMmSs(slice.startSec)}–${formatMmSs(slice.endSec)}`;
      setWatchProgress(
        true,
        `Gemini 雙語字幕 ${rangeStr}（${doneCount + 1}/${ranges.length} 段）`,
        pct,
        doneCount === 0
      );
      watchStatusTextEl.textContent =
        state.watchCues.length > 0
          ? `${getLangDisplayName(detectedLang)} · ${state.watchCues.length} 句（背景續生 ${pct}%）`
          : `Gemini 產生 ${rangeStr} 雙語字幕中…`;

      let errs = 0;
      let chunkOk = false;

      while (!isCancelled()) {
        const currentModel = videoModelCandidates[activeModelIdx] || state.config.model;
        const res = await callAi({
          geminiBody: buildTranscribeVideoChunkRequest({
            videoUrl: ytUrl,
            startSec: slice.startSec,
            endSec: slice.endSec,
            spokenLang: detectedLang,
            targetLang: state.config.targetLang,
            videoTitle: state.watchTitle,
            fps: 0.5,
          }),
          fastMode: false,
          forceGemini: true,
          modelOverride: currentModel,
        });
        if (isCancelled()) return;

        if (res.ok) {
          state.watchTranscribeModel = currentModel;
          if (res.data?.detectedLang && res.data.detectedLang !== 'auto') {
            detectedLang = res.data.detectedLang;
          }
          chunks[slice.chunkIndex] = normalizeTranscribedChunk(
            res.data?.cues || [],
            slice.startSec,
            slice.endSec
          );
          state.watchAiChunks = chunks;
          const merged = mergeTranscriptChunks(chunks);
          const resolvedLang = detectedLang === 'auto' ? inferTitleSpokenLang(state.watchTitle) || 'en' : detectedLang;
          state.watchActiveTrack = { kind: 'ai', languageCode: resolvedLang, name: 'Gemini 雙語' };
          applyWatchCues(merged, resolvedLang, 'Gemini 雙語', { preservePlayback: true });
          chunkOk = true;
          break;
        }

        // If chunkIndex > 0 hits 400 past video end (duration estimate was longer than actual clip), cleanly finish!
        if (
          slice.chunkIndex > 0 &&
          res.status === 400 &&
          /offset|duration|exceed|range|video/i.test(String(res.rawError || ''))
        ) {
          state.watchAiCompleted = true;
          endOfVideoConfirmed = true;
          persistCurrentWatchSubCache();
          break;
        }

        // If configured model doesn't accept YouTube video URLs, seamlessly fall back to gemini-2.5-flash!
        if (
          (res.errorCode === 'MODEL_NOT_FOUND' || res.status === 400 || res.status === 404) &&
          activeModelIdx + 1 < videoModelCandidates.length
        ) {
          activeModelIdx++;
          continue;
        }

        if (res.errorCode === 'NO_API_KEY' || res.errorCode === 'INVALID_KEY' || res.errorCode === 'AUTH_ERROR') {
          showToast(res.error || 'Gemini API Key 無效，請至「設定」確認');
          watchStatusTextEl.textContent = res.error || 'API Key 錯誤';
          if (state.watchCues.length === 0) {
            watchOrigLineEl.innerHTML = `${escapeHtml(res.error || 'Gemini API Key 錯誤')}<br><button type="button" class="watch-sub-cta" data-watch-goto="settings">前往設定檢查 Key</button>`;
            watchTransLineEl.textContent = '';
          }
          return;
        }

        if (res.errorCode === 'RATE_LIMITED') {
          const waitSec = Math.max(8, Math.min(60, Number(res.retryAfterSec) || 18));
          const ok = await watchCountdownWait(waitSec, token, () => !isCancelled(), (left) => {
            setWatchProgress(true, `Gemini 額度冷卻 ${left}s 後繼續（${doneCount}/${ranges.length} 段）`, pct);
          });
          if (!ok) return;
          continue;
        }

        errs++;
        if (errs <= 2) {
          const ok = await watchCountdownWait(3 * errs, token, () => !isCancelled(), (left) => {
            setWatchProgress(true, `網路重試中 ${left}s（${rangeStr}）…`, pct);
          });
          if (!ok) return;
          continue;
        }

        showToast(res.error || 'AI 聽打暫停，可稍後點「繼續聽打」');
        watchStatusTextEl.textContent = `聽打暫停（${state.watchCues.length} 句可用）`;
        if (state.watchCues.length === 0) {
          watchOrigLineEl.innerHTML = `${escapeHtml(res.error || '暫時無法讀取此影片音訊')}<br><button type="button" class="watch-sub-cta" data-watch-retry="1">再試一次</button>`;
          watchTransLineEl.textContent = '';
        }
        return;
      }

      if (endOfVideoConfirmed) break;
      if (!chunkOk) break;
      await new Promise((r) => setTimeout(r, 900));
    }

    if (!isCancelled() && state.watchAiCompleted) {
      watchStatusTextEl.textContent = `Gemini 雙語 · ${state.watchCues.length} 句（整片完成）`;
      showToast(`雙語字幕完成（共 ${state.watchCues.length} 句）！`);
      announce(`雙語字幕已完成，共 ${state.watchCues.length} 句`);
    }
  } finally {
    if (runId === state.watchTranscribeRunId) {
      state.watchTranscribing = false;
      const hasPartial = Object.keys(state.watchAiChunks || {}).length > 0 && !state.watchAiCompleted;
      setTranscribeBtnState(false, hasPartial);
      setWatchProgress(false);
    }
  }
}

let ytPlayerReadyPromise = null;
let ytPlayerReady = false;

function ensureYouTubePlayerLoaded(videoId, startSec, token) {
  const safeStart = Math.max(0, Math.floor(Number(startSec) || 0));
  if (state.ytPlayer && ytPlayerReady && typeof state.ytPlayer.loadVideoById === 'function') {
    if (safeStart > 0) {
      state.ytPlayer.loadVideoById({ videoId, startSeconds: safeStart });
    } else {
      state.ytPlayer.cueVideoById({ videoId, startSeconds: 0 });
    }
    setTimeout(() => {
      if (token === state.watchSessionToken) disableNativeYouTubeCaptions();
    }, 600);
    return Promise.resolve();
  }

  if (ytPlayerReadyPromise) {
    return ytPlayerReadyPromise.then(() => {
      if (token !== state.watchSessionToken) return;
      if (state.ytPlayer && typeof state.ytPlayer.loadVideoById === 'function') {
        if (safeStart > 0) {
          state.ytPlayer.loadVideoById({ videoId, startSeconds: safeStart });
        } else {
          state.ytPlayer.cueVideoById({ videoId, startSeconds: 0 });
        }
        setTimeout(() => {
          if (token === state.watchSessionToken) disableNativeYouTubeCaptions();
        }, 600);
      }
    });
  }

  ytPlayerReadyPromise = new Promise((resolve, reject) => {
    let settled = false;
    const readyTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      ytPlayerReady = false;
      ytPlayerReadyPromise = null;
      reject(new Error('YouTube 播放器載入逾時'));
    }, 10000);
    const finishOk = () => {
      if (settled) return;
      settled = true;
      clearTimeout(readyTimer);
      resolve();
    };
    const finishErr = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(readyTimer);
      ytPlayerReady = false;
      ytPlayerReadyPromise = null;
      reject(err);
    };

    try {
      state.ytPlayer = new window.YT.Player('ytPlayerMount', {
        videoId,
        playerVars: {
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          cc_load_policy: 0,
          iv_load_policy: 3,
          start: safeStart,
        },
        events: {
          onReady: () => {
            ytPlayerReady = true;
            disableNativeYouTubeCaptions();
            const d = state.ytPlayer?.getVideoData?.();
            if (d?.title && !state.watchTitle) {
              state.watchTitle = d.title;
              updateWatchTitleUI();
            }
            const dur = Number(state.ytPlayer?.getDuration?.() || 0);
            if (dur > 5) state.watchDurationSec = Math.round(dur);
            state.watchTimerLang = resolveWatchTimerLang();
            finishOk();
          },
          onApiChange: () => {
            disableNativeYouTubeCaptions();
          },
          onStateChange: (ev) => {
            const d = state.ytPlayer?.getVideoData?.();
            if (d?.title && !state.watchTitle) {
              state.watchTitle = d.title;
              updateWatchTitleUI();
            }
            const dur = Number(state.ytPlayer?.getDuration?.() || 0);
            if (dur > 5) state.watchDurationSec = Math.round(dur);
            if (ev.data === 1 || ev.data === 5) {
              disableNativeYouTubeCaptions();
            }
            if (ev.data === 2 || ev.data === 0) {
              flushWatchTimer();
            }
            if (state.watchCues.length > 0) {
              syncWatchPlaybackOnce(true);
            }
          },
          onError: (ev) => {
            const code = Number(ev?.data || 0);
            const msg =
              code === 101 || code === 150
                ? '此影片被上傳者禁止外部嵌入播放，請換一支影片'
                : code === 2 || code === 100
                  ? '找不到這支 YouTube 影片或已設為私人'
                  : `YouTube 播放器錯誤（代碼 ${code}）`;
            watchStatusTextEl.textContent = msg;
            showToast(msg);
            announce(msg);
            if (!ytPlayerReady) finishErr(new Error(msg));
          },
        },
      });
    } catch (err) {
      finishErr(err);
    }
  });

  return ytPlayerReadyPromise;
}

function pickBestWatchTrackIndex(tracks) {
  if (!Array.isArray(tracks) || tracks.length === 0) return 0;
  const titleLang = inferTitleSpokenLang(state.watchTitle);
  const nonMother = tracks
    .map((t, idx) => ({ t, idx }))
    .filter(({ t }) => !isMotherTongue(t.languageCode));

  if (nonMother.length > 0) {
    if (titleLang) {
      const titleHuman = nonMother.find(
        ({ t }) => normalizeLangCode(t.languageCode) === titleLang && t.kind !== 'asr'
      );
      if (titleHuman) return titleHuman.idx;
      const titleAny = nonMother.find(({ t }) => normalizeLangCode(t.languageCode) === titleLang);
      if (titleAny) return titleAny.idx;
    }
    const humanOriginal = nonMother.find(({ t }) => t.kind !== 'asr');
    if (humanOriginal) return humanOriginal.idx;
    const asrOriginal = nonMother.find(({ t }) => t.isOriginal || t.kind === 'asr');
    if (asrOriginal) return asrOriginal.idx;
    return nonMother[0].idx;
  }
  return 0;
}

async function loadYouTubeVideo(videoId, startSec = 0) {
  if (!videoId) {
    showToast('無法辨識 YouTube 連結，請貼上完整網址或影片 ID');
    return;
  }
  flushWatchTimer();
  state.watchSessionToken++;
  const token = state.watchSessionToken;
  state.watchTranslateRunId++;
  state.watchTranslating = false;
  state.watchTranscribeRunId++;
  state.watchTranscribing = false;
  setTranscribeBtnState(false, false);
  setWatchProgress(false);

  state.watchVideoId = videoId;
  state.watchTitle = '';
  state.watchDurationSec = 0;
  state.watchTracks = [];
  state.watchActiveTrack = null;
  state.watchSourceLang = '';
  state.watchCues = [];
  state.watchAiChunks = {};
  state.watchAiCompleted = false;
  state.watchLastCueId = null;
  state.watchDisplayedCueIndex = -1;
  state.watchTimerLang = '';
  state.watchPendingSec = 0;
  state.watchFlushedOnce = false;
  state.watchGrammarReqSeq++;
  state.watchGrammarLoading = false;
  state.watchGrammarError = '';
  state.watchGrammarPatterns = [];
  setWatchAsideTab('transcript', false);
  clearWatchPhraseSelection(true);
  controller.setCues([]);

  watchEmptyCardEl.hidden = true;
  watchLayoutEl.hidden = false;
  updateWatchTitleUI();
  watchOrigLineEl.textContent = '載入影片與雙語字幕中…';
  watchTransLineEl.textContent = '';
  watchStatusTextEl.textContent = '偵測影片資訊中…';
  watchTimerChipEl.textContent = '計時待機';
  watchTrackSelectEl.innerHTML = '<option value="">偵測字幕軌中…</option>';
  renderWatchTranscript();

  // 1. Instant 0ms restore from local subtitle cache BEFORE network/YouTube API (works 100% offline!)
  let restoredFromCache = false;
  const cached = getCachedWatchSub(videoId, state.config.targetLang);
  if (cached && Array.isArray(cached.cues) && cached.cues.length > 0) {
    restoredFromCache = true;
    if (cached.title && !state.watchTitle) {
      state.watchTitle = cached.title;
      updateWatchTitleUI();
    }
    if (cached.durationSec > 5) state.watchDurationSec = cached.durationSec;
    state.watchAiChunks = cached.chunks && typeof cached.chunks === 'object' ? { ...cached.chunks } : {};
    state.watchAiCompleted = Boolean(cached.completed);
    state.watchActiveTrack = {
      kind: cached.trackKind || 'ai',
      languageCode: cached.sourceLang || 'en',
      name: cached.trackName || '已快取字幕',
    };
    applyWatchCues(cached.cues, cached.sourceLang || 'en', cached.trackName || '已快取字幕');
  }

  // Fetch video title in parallel via CORS-open noembed (100ms)
  fetchNoembedTitle(videoId, token);

  try {
    await ensureYouTubeIframeApi();
    if (token !== state.watchSessionToken) return;
    // Start YouTube player initialization without blocking caption discovery if embed stalls
    ensureYouTubePlayerLoaded(videoId, startSec, token).catch((err) => {
      if (token !== state.watchSessionToken) return;
      const playerMsg = err?.message || 'YouTube 播放器暫時無法載入';
      watchStatusTextEl.textContent = playerMsg;
      showToast(playerMsg);
    });
  } catch (err) {
    if (token !== state.watchSessionToken) return;
    const offlineMsg = restoredFromCache
      ? '離線模式：已載入本機快取字幕（影片播放器暫時無法連線）'
      : err?.message || '無法連線 YouTube 播放器（目前可能離線）';
    watchStatusTextEl.textContent = offlineMsg;
    showToast(offlineMsg);
    if (!restoredFromCache) {
      watchOrigLineEl.textContent = '離線中，無法載入影片與線上字幕';
      watchTransLineEl.textContent = '恢復連線後再試，或點下方「匯入字幕」閱讀本地字幕檔';
    }
    return;
  }

  if (restoredFromCache) {
    if (state.watchAiCompleted) {
      const missingTrans = state.watchCues.some((c) => !c.translation);
      if (missingTrans && !isMotherTongue(state.watchSourceLang)) {
        translateWatchCuesBatch(token);
      }
      return;
    }
    if (ytOnline && state.config.apiKey) {
      startWatchAiTranscribe({ autoStarted: true });
    }
    return;
  }

  // 2. Try fetching official YouTube caption list from configured Mac LAN server / Worker (fast 4.5s timeout)
  const base = String(state.config.serverUrl || '').trim().replace(/\/+$/, '');
  if (base && isValidServerUrl(base) && !hasMixedContentIssue(base)) {
    try {
      const infoRes = await fetchJsonWithTimeout(
        `${base}/api/yt/info?v=${encodeURIComponent(videoId)}`,
        4500
      );
      if (token !== state.watchSessionToken) return;
      const info = infoRes.data || {};
      if (infoRes.ok && info.ok) {
        if (info.title) {
          state.watchTitle = info.title;
          updateWatchTitleUI();
        }
        if (Number(info.duration || 0) > 0) state.watchDurationSec = Number(info.duration);
        state.watchTracks = Array.isArray(info.tracks) ? info.tracks : [];
        if (state.watchTracks.length > 0) {
          const bestIdx = pickBestWatchTrackIndex(state.watchTracks);
          watchTrackSelectEl.innerHTML = state.watchTracks
            .map(
              (t, idx) =>
                `<option value="${idx}"${idx === bestIdx ? ' selected' : ''}>${escapeHtml(
                  t.name || t.languageCode
                )}</option>`
            )
            .join('');
          watchTrackSelectEl.value = String(bestIdx);
          const loaded = await fetchTrackFromBackend(state.watchTracks[bestIdx], token);
          if (loaded) return;
        }
      }
    } catch {
      // Server unreachable (e.g. away from home Wi-Fi) -> fall through automatically to zero-server Gemini!
    }
  }

  if (token !== state.watchSessionToken) return;

  // 3. Zero-server standalone mode (GitHub Pages HTTPS on 4G/5G!): automatically start Gemini bilingual subtitles!
  if (state.config.apiKey) {
    watchTrackSelectEl.innerHTML = '<option value="ai">Gemini 雲端雙語字幕（自動啟動）</option>';
    startWatchAiTranscribe({ autoStarted: true });
    return;
  }

  watchTrackSelectEl.innerHTML = '<option value="">尚未設定 AI Key</option>';
  watchStatusTextEl.textContent = '需要 Gemini API Key 才能免伺服器直出雙語字幕';
  watchOrigLineEl.innerHTML =
    '尚未偵測到 Gemini API Key<br><button type="button" class="watch-sub-cta" data-watch-goto="settings">前往「設定」貼上配對連結</button>';
  watchTransLineEl.textContent = '';
}

function loadWatchGrammarCacheMap() {
  try {
    const raw = JSON.parse(localStorage.getItem(GRAMMAR_CACHE_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function getCachedWatchGrammar(videoId, sourceLang, targetLang) {
  if (!videoId) return null;
  const key = `${videoId}::${normalizeLangCode(sourceLang)}::${targetLang || 'zh-Hant'}`;
  const hit = loadWatchGrammarCacheMap()[key];
  return hit && Array.isArray(hit.patterns) && hit.patterns.length > 0 ? hit.patterns : null;
}

function saveCachedWatchGrammar(videoId, sourceLang, targetLang, patterns) {
  if (!videoId || !Array.isArray(patterns) || patterns.length === 0) return;
  const map = loadWatchGrammarCacheMap();
  const key = `${videoId}::${normalizeLangCode(sourceLang)}::${targetLang || 'zh-Hant'}`;
  map[key] = { patterns, updatedAt: Date.now() };
  const keys = Object.keys(map);
  if (keys.length > MAX_CACHED_GRAMMAR_VIDEOS) {
    keys
      .sort((a, b) => (map[a]?.updatedAt || 0) - (map[b]?.updatedAt || 0))
      .slice(0, keys.length - MAX_CACHED_GRAMMAR_VIDEOS)
      .forEach((k) => delete map[k]);
  }
  safeLocalStorageSet(GRAMMAR_CACHE_KEY, JSON.stringify(map));
}

function findSavedWatchGrammar(pattern, lang) {
  const gKey = normalizeGrammarKey(pattern, lang || resolveWatchItemLang());
  if (!gKey) return null;
  return (
    state.store.items.find(
      (i) =>
        i.type === 'grammar' &&
        i.platform === 'youtube' &&
        i.videoId === state.watchVideoId &&
        (i.grammarKey || normalizeGrammarKey(i.text, i.lang)) === gKey
    ) || null
  );
}

function getWatchVideoSavedItems() {
  if (!state.watchVideoId) return [];
  return (state.store.items || [])
    .filter((i) => i.platform === 'youtube' && i.videoId === state.watchVideoId)
    .sort((a, b) => {
      const td = (Number(a.timestampSec) || 0) - (Number(b.timestampSec) || 0);
      if (td !== 0) return td;
      return (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0);
    });
}

function syncWatchNotesUI() {
  const items = getWatchVideoSavedItems();
  if (watchNotesBadgeEl) {
    watchNotesBadgeEl.textContent = String(items.length);
    watchNotesBadgeEl.hidden = items.length === 0;
  }
  if (state.watchAsideTab === 'notes') {
    renderWatchNotesPanel();
  }
}

function renderWatchNotesPanel() {
  if (!watchNotesPanelEl) return;
  const items = getWatchVideoSavedItems();
  const typeLabelMap = { word: '單字', sentence: '句子', grammar: '文法' };
  const headerHtml = `
    <div class="watch-gram-bar">
      <span class="watch-gram-count">本片筆記（${items.length}）</span>
      <div class="watch-gram-bar-actions">
        <button type="button" class="mini-btn${state.watchNotesMask ? ' active' : ''}" data-nact="toggle-mask" aria-pressed="${state.watchNotesMask ? 'true' : 'false'}">遮釋義</button>
      </div>
    </div>
  `;
  if (items.length === 0) {
    watchNotesPanelEl.innerHTML = `${headerHtml}<div class="watch-gram-empty"><p>這部影片還沒有收藏筆記。<br/>點字幕單字收藏或按「存句」，就會按影片時間排在這裡，點一下直接跳轉重播！</p></div>`;
    return;
  }
  watchNotesPanelEl.innerHTML = `${headerHtml}<div class="watch-notes-list">${items
    .map((it) => {
      const typeKey = it.type === 'sentence' ? 'sentence' : it.type === 'grammar' ? 'grammar' : 'word';
      const ts = formatTimestamp((Number(it.timestampSec) || 0) * 1000);
      const isAct = state.watchActiveNoteId === it.id;
      const meaning = String(it.meaning || it.sentenceTranslation || '').trim();
      const ctx = typeKey !== 'sentence' && it.sentence ? cleanCaptionText(it.sentence) : '';
      const tip = ctx ? `跳至 ${ts} 播放｜原句：${ctx}` : `跳至 ${ts} 播放`;
      const lAttr = langAttr(it.lang || state.watchSourceLang);
      const isBlock = typeKey === 'sentence';
      const badgeHtml =
        typeKey !== 'word'
          ? `<span class="pill${typeKey === 'grammar' ? ' grammar' : ''}">${typeLabelMap[typeKey]}</span>`
          : '';
      return `
        <article class="watch-note-card${isAct ? ' is-active' : ''}">
          <button type="button" class="watch-note-hit" data-nact="jump-note" data-nid="${escapeHtml(it.id)}" title="${escapeHtml(tip)}">
            <span class="watch-note-time">${escapeHtml(ts)}</span>
            <div class="watch-note-main${isBlock ? ' is-block' : ''}">
              <span class="watch-note-text"${lAttr}>${escapeHtml(it.text)}</span>${badgeHtml}${
                meaning
                  ? `<span class="watch-note-meaning${state.watchNotesMask ? ' is-masked' : ''}">${escapeHtml(meaning)}</span>`
                  : ''
              }
            </div>
          </button>
          <button type="button" class="watch-note-del" data-nact="del-note" data-nid="${escapeHtml(it.id)}" aria-label="取消收藏「${escapeHtml(it.text)}」" title="取消收藏"><span aria-hidden="true">×</span></button>
        </article>
      `;
    })
    .join('')}</div>`;
}

function setWatchAsideTab(tab, autoExtract = true) {
  const next = tab === 'grammar' ? 'grammar' : tab === 'notes' ? 'notes' : 'transcript';
  state.watchAsideTab = next;
  watchAsideTabGroupEl?.querySelectorAll('button[data-aside]').forEach((b) => {
    const isAct = b.dataset.aside === next;
    b.classList.toggle('active', isAct);
    b.setAttribute('aria-pressed', isAct ? 'true' : 'false');
  });
  const isTranscript = next === 'transcript';
  const isNotes = next === 'notes';
  const isGram = next === 'grammar';
  if (watchTranscriptHeadEl) watchTranscriptHeadEl.hidden = !isTranscript;
  if (watchTranscriptListEl) watchTranscriptListEl.hidden = !isTranscript;
  if (watchNotesPanelEl) watchNotesPanelEl.hidden = !isNotes;
  if (watchGrammarPanelEl) watchGrammarPanelEl.hidden = !isGram;
  syncWatchNotesUI();
  if (isGram) {
    renderWatchGrammarPanel();
    if (
      autoExtract &&
      state.watchGrammarPatterns.length === 0 &&
      !state.watchGrammarLoading &&
      state.watchCues.length > 0
    ) {
      extractWatchVideoGrammar({ forceRefresh: false });
    }
  }
}

async function extractWatchVideoGrammar({ forceRefresh = false } = {}) {
  if (!state.watchVideoId || state.watchCues.length === 0) {
    renderWatchGrammarPanel();
    return;
  }
  const sourceLang = resolveWatchItemLang();
  const targetLang = state.config.targetLang || 'zh-Hant';
  if (!forceRefresh) {
    const cached = getCachedWatchGrammar(state.watchVideoId, sourceLang, targetLang);
    if (cached) {
      state.watchGrammarPatterns = cached;
      state.watchGrammarError = '';
      state.watchGrammarLoading = false;
      renderWatchGrammarPanel();
      return;
    }
  }

  const reqSeq = ++state.watchGrammarReqSeq;
  const videoIdSnap = state.watchVideoId;
  state.watchGrammarLoading = true;
  state.watchGrammarError = '';
  renderWatchGrammarPanel();

  const res = await callAi({
    geminiBody: buildVideoGrammarExtractRequest({
      cues: state.watchCues,
      sourceLang,
      targetLang,
      videoTitle: state.watchTitle,
    }),
    groqBody: buildGroqVideoGrammarExtractRequest({
      cues: state.watchCues,
      sourceLang,
      targetLang,
      videoTitle: state.watchTitle,
      model: state.config.groqModel,
    }),
  });
  if (reqSeq !== state.watchGrammarReqSeq || videoIdSnap !== state.watchVideoId) return;
  state.watchGrammarLoading = false;
  if (!res.ok) {
    state.watchGrammarError = res.error || '提煉文法失敗，請確認已設定 AI API Key';
    renderWatchGrammarPanel();
    return;
  }

  const rawList = Array.isArray(res.data?.patterns) ? res.data.patterns : [];
  const patterns = dedupeExtractedGrammarPatterns(rawList, sourceLang);

  if (patterns.length === 0) {
    state.watchGrammarError = 'AI 沒有從這支影片中提煉出文法句型，請稍後再試。';
  } else {
    state.watchGrammarPatterns = patterns;
    saveCachedWatchGrammar(videoIdSnap, sourceLang, targetLang, patterns);
  }
  renderWatchGrammarPanel();
}

function toggleSaveWatchGrammarPattern(patternObj, { silentToast = false } = {}) {
  if (!patternObj || !patternObj.pattern || !state.watchVideoId) return false;
  const lang = resolveWatchItemLang();
  const existing = findSavedWatchGrammar(patternObj.pattern, lang);
  if (existing) {
    state.store = removeSavedItem(state.store, existing.id).store;
    saveStore(true);
    if (!silentToast) showToast(`已取消收藏文法「${patternObj.pattern}」`);
    return false;
  }
  const examples = patternObj.exampleOriginal
    ? [{ original: patternObj.exampleOriginal, translation: patternObj.exampleTranslation || '' }]
    : [];
  state.store = upsertSavedItem(state.store, {
    type: 'grammar',
    platform: 'youtube',
    videoId: state.watchVideoId,
    videoTitle: state.watchTitle || `YouTube ${state.watchVideoId}`,
    videoUrl: `https://www.youtube.com/watch?v=${state.watchVideoId}`,
    timestampSec: Math.max(0, Math.floor(Number(patternObj.timestampSec) || 0)),
    lang,
    targetLang: state.config.targetLang || 'zh-Hant',
    text: patternObj.pattern,
    formula: patternObj.formula || patternObj.pattern,
    grammarKey: normalizeGrammarKey(patternObj.pattern, lang),
    grammarCategory: patternObj.category || '',
    grammarTopic: patternObj.grammarTopic || '',
    pos: patternObj.grammarTopic || patternObj.level || '文法',
    meaning: patternObj.meaning || '',
    nuance: patternObj.nuance || '',
    sentence: cleanCaptionText(patternObj.sentence || ''),
    sentenceTranslation: patternObj.sentenceTranslation || '',
    examples,
  }).store;
  saveStore(true);
  if (!silentToast) showToast(`★ 已收藏文法「${patternObj.pattern}」進文法圖鑑`);
  return true;
}

function renderWatchGrammarPanel() {
  if (!watchGrammarPanelEl) return;
  if (state.watchCues.length === 0) {
    watchGrammarPanelEl.innerHTML =
      '<div class="watch-gram-empty"><p>請先等待字幕載入或點「AI 聽打」，即可一鍵提煉本片 Top 5 高頻口語文法。</p></div>';
    return;
  }
  if (state.watchGrammarLoading) {
    watchGrammarPanelEl.innerHTML =
      '<div class="watch-gram-empty" role="status" aria-live="polite"><div class="gram-spinner" aria-hidden="true"></div><p>AI 正在從整支影片提煉 Top 5 口語文法…</p></div>';
    return;
  }
  if (state.watchGrammarError) {
    watchGrammarPanelEl.innerHTML = `<div class="watch-gram-empty"><p style="color:var(--danger)">${escapeHtml(state.watchGrammarError)}</p><button type="button" class="primary-btn" data-gact="refresh-gram">重新提煉</button></div>`;
    return;
  }
  if (state.watchGrammarPatterns.length === 0) {
    watchGrammarPanelEl.innerHTML =
      '<div class="watch-gram-empty"><p>從這支影片提煉 3–5 個最實用的口語文法句型，帶回原片秒數與生活例句。</p><button type="button" class="primary-btn" data-gact="extract-gram">提煉本片 Top 5 文法</button></div>';
    return;
  }

  const lang = resolveWatchItemLang();
  const srcLangAttr = langAttr(lang);
  const allSaved = state.watchGrammarPatterns.every((p) => Boolean(findSavedWatchGrammar(p.pattern, lang)));

  watchGrammarPanelEl.innerHTML = `
    <div class="watch-gram-bar">
      <span class="watch-gram-count">本片精華 · ${state.watchGrammarPatterns.length} 個文法</span>
      <div class="watch-gram-bar-actions">
        <button type="button" class="mini-btn${allSaved ? '' : ' primary'}" data-gact="save-all-gram" ${allSaved ? 'disabled' : ''}>${allSaved ? '★ 已全收' : '☆ 全部收藏'}</button>
        <button type="button" class="mini-btn" data-gact="refresh-gram" title="重新提煉">重抽</button>
      </div>
    </div>
    <div class="watch-gram-list">
      ${state.watchGrammarPatterns
        .map((p, idx) => {
          const saved = Boolean(findSavedWatchGrammar(p.pattern, lang));
          const sec = Math.max(0, Math.floor(Number(p.timestampSec) || 0));
          const catId = inferGrammarCategory(p);
          const catLabel = getGrammarCategoryLabel(catId);
          const badgeText =
            p.grammarTopic && p.grammarTopic !== catLabel
              ? `${catLabel} · ${p.grammarTopic}`
              : catLabel;
          return `
            <article class="watch-gram-card">
              <div class="watch-gram-card-head">
                <div class="watch-gram-title-wrap">
                  <strong class="watch-gram-pattern"${srcLangAttr}>${escapeHtml(p.pattern)}</strong>
                  <span class="pill cat-${escapeHtml(catId)}">${escapeHtml(badgeText)}</span>
                </div>
                <button type="button" class="mini-btn${saved ? ' is-saved-gram' : ''}" data-gact="save-gram" data-gidx="${idx}" aria-pressed="${saved ? 'true' : 'false'}">${saved ? '★ 已收藏' : '☆ 收藏'}</button>
              </div>
              ${p.formula ? `<div class="gram-formula-chip"${srcLangAttr}>${escapeHtml(p.formula)}</div>` : ''}
              ${p.meaning ? `<div class="watch-gram-meaning">${escapeHtml(p.meaning)}</div>` : ''}
              ${p.nuance ? `<div class="watch-gram-nuance">${escapeHtml(p.nuance)}</div>` : ''}
              ${
                p.sentence
                  ? `<div class="watch-gram-quote">
                      <div class="watch-gram-quote-top">
                        <span class="watch-gram-quote-lbl">原片出現</span>
                        <button type="button" class="mini-btn" data-gact="jump-sec" data-sec="${sec}" data-cue-id="${escapeHtml(p.cueId)}">▶ ${escapeHtml(formatMmSs(sec))}</button>
                      </div>
                      <div class="watch-gram-quote-orig"${srcLangAttr}>${escapeHtml(cleanCaptionText(p.sentence))}</div>
                      ${p.sentenceTranslation ? `<div class="watch-gram-quote-trans">${escapeHtml(p.sentenceTranslation)}</div>` : ''}
                    </div>`
                  : ''
              }
              ${
                p.exampleOriginal
                  ? `<div class="watch-gram-ex">
                      <span class="watch-gram-ex-lbl">生活套用</span>
                      <div${srcLangAttr}>${escapeHtml(p.exampleOriginal)}</div>
                      ${p.exampleTranslation ? `<div class="watch-gram-quote-trans">${escapeHtml(p.exampleTranslation)}</div>` : ''}
                    </div>`
                  : ''
              }
            </article>
          `;
        })
        .join('')}
    </div>
  `;
}

function toggleSaveWatchCue(cue, extraSentData = null) {
  if (!cue || !state.watchVideoId) return;
  const s = String(cue.text || '').trim().toLowerCase();
  const existing = state.store.items.find(
    (i) =>
      i.type === 'sentence' &&
      i.platform === 'youtube' &&
      i.videoId === state.watchVideoId &&
      String(i.text || '').trim().toLowerCase() === s
  );
  if (existing) {
    state.store = removeSavedItem(state.store, existing.id).store;
    saveStore(true);
    showToast('已取消收藏此句');
  } else {
    const res = upsertSavedItem(state.store, {
      type: 'sentence',
      platform: 'youtube',
      videoId: state.watchVideoId,
      videoTitle: state.watchTitle || `YouTube ${state.watchVideoId}`,
      videoUrl: `https://www.youtube.com/watch?v=${state.watchVideoId}`,
      timestampSec: Math.floor((cue.startMs || 0) / 1000),
      lang: resolveWatchItemLang(),
      targetLang: state.config.targetLang,
      text: cue.text,
      meaning: extraSentData?.naturalTranslation || cue.translation || '',
      nuance: extraSentData?.explanation || '',
      sentence: cue.text,
      sentenceTranslation: cue.translation || '',
    });
    state.store = res.store;
    saveStore(true);
    showToast('已收藏句型並排入同步');
  }
  state.watchLastCueId = null;
  if (state.watchDisplayedCueIndex >= 0) renderWatchActiveCue(state.watchDisplayedCueIndex, true);
  else syncWatchPlaybackOnce(true);
  renderWatchTranscript();
  if (state.sheetOpen) renderAiSheet();
}

function jumpWatchCue(action) {
  if (state.watchCues.length === 0) {
    showToast(state.watchTranscribing ? '雙語字幕產生中，稍等幾秒…' : '目前尚無字幕可跳轉');
    return;
  }
  if (!state.ytPlayer) return;
  // Support rapid consecutive taps (e.g. tapping 下句 3 times before YouTube iframe finishes seeking)
  const useLockedCue = Date.now() < state.watchSeekLockUntil && state.watchDisplayedCueIndex >= 0;
  const lockedCue = useLockedCue ? state.watchCues[state.watchDisplayedCueIndex] : null;
  const nowMs = lockedCue
    ? lockedCue.startMs + 50
    : (state.ytPlayer.getCurrentTime?.() || 0) * 1000;
  const res = controller.computeJump(action, nowMs);
  if (!res) return;
  state.watchSeekLockUntil = Date.now() + 750;
  state.ytPlayer.seekTo(Math.max(0, res.seekMs / 1000 + 0.02), true);
  state.ytPlayer.playVideo?.();
  renderWatchActiveCue(res.targetIndex, true);
}

// --- Bottom Sheet AI Lookup Drawer (單字 | 整句 | 問 AI) ---
function findSavedWatchWord(word, sentence) {
  const w = String(word || '').trim().toLowerCase();
  const s = String(sentence || '').trim().toLowerCase();
  return state.store.items.find(
    (i) =>
      i.type === 'word' &&
      i.platform === 'youtube' &&
      i.videoId === state.watchVideoId &&
      String(i.text || '').trim().toLowerCase() === w &&
      String(i.sentence || '').trim().toLowerCase() === s
  );
}

function hasWatchAiKey() {
  return state.config.provider === 'groq'
    ? Boolean(state.config.groqApiKey)
    : Boolean(state.config.apiKey);
}

const watchQuickSaveDeletedKeys = new Set();

function quickSaveWatchWord(word, cue) {
  const cleanWord = String(word || '').trim();
  if (!cleanWord || !cue || !state.watchVideoId) return;

  const latestCue = state.watchCues.find((c) => c.id === cue.id) || cue;
  const key = `${state.watchVideoId}::${String(latestCue.text || '').trim().toLowerCase()}::${cleanWord.toLowerCase()}`;
  const existing = findSavedWatchWord(cleanWord, latestCue.text);

  if (existing) {
    watchQuickSaveDeletedKeys.add(key);
    state.store = removeSavedItem(state.store, existing.id).store;
    saveStore(true);
    if (state.watchDisplayedCueIndex >= 0) renderWatchActiveCue(state.watchDisplayedCueIndex, true);
    if (state.sheetOpen) renderAiSheet();
    showToast(`已取消收藏單字「${cleanWord}」`);
    return;
  }

  watchQuickSaveDeletedKeys.delete(key);
  const savedVideoId = state.watchVideoId;
  const savedVideoTitle = state.watchTitle || `YouTube ${savedVideoId}`;
  const savedVideoUrl = `https://www.youtube.com/watch?v=${savedVideoId}`;
  const savedLang = resolveWatchItemLang();
  const savedTargetLang = state.config.targetLang;
  const timestampSec = Math.floor((latestCue.startMs || 0) / 1000);
  const savedSentenceLower = String(latestCue.text || '').trim().toLowerCase();
  const savedWordLower = cleanWord.toLowerCase();

  // Step 1: Immediately store word + exact video sentence (zero interruption, video keeps playing!)
  state.store = upsertSavedItem(state.store, {
    type: 'word',
    platform: 'youtube',
    videoId: savedVideoId,
    videoTitle: savedVideoTitle,
    videoUrl: savedVideoUrl,
    timestampSec,
    lang: savedLang,
    targetLang: savedTargetLang,
    text: cleanWord,
    lemma: '',
    phonetic: '',
    pos: '',
    meaning: '',
    nuance: '',
    sentence: latestCue.text || '',
    sentenceTranslation: latestCue.translation || '',
    examples: [],
  }).store;
  saveStore(true);
  if (state.watchDisplayedCueIndex >= 0) renderWatchActiveCue(state.watchDisplayedCueIndex, true);
  if (state.sheetOpen) renderAiSheet();

  const willEnrich = hasWatchAiKey();
  showToast(
    willEnrich
      ? `★ 已收藏「${cleanWord}」（含影片原句・背景補釋義中…）`
      : `★ 已收藏「${cleanWord}」（含影片原句）`
  );

  if (!willEnrich) return;

  // Step 2: Quietly enrich meaning / lemma / phonetic / AI examples in background
  const { prevSentence, nextSentence } = getNeighborSentences(latestCue);
  callAi({
    geminiBody: buildWordLookupRequest({
      word: cleanWord,
      sentence: latestCue.text || '',
      prevSentence,
      nextSentence,
      sourceLang: savedLang,
      targetLang: savedTargetLang,
    }),
    groqBody: buildGroqWordLookupRequest({
      word: cleanWord,
      sentence: latestCue.text || '',
      prevSentence,
      nextSentence,
      sourceLang: savedLang,
      targetLang: savedTargetLang,
      model: state.config.groqModel,
    }),
  }).then((res) => {
    if (!res?.ok || !res.data || watchQuickSaveDeletedKeys.has(key)) return;
    // Never resurrect items deleted from Library or Watch while background lookup was in flight!
    const stillExists = state.store.items.some(
      (i) =>
        i.type === 'word' &&
        i.platform === 'youtube' &&
        i.videoId === savedVideoId &&
        String(i.text || '').trim().toLowerCase() === savedWordLower &&
        String(i.sentence || '').trim().toLowerCase() === savedSentenceLower
    );
    if (!stillExists) return;

    const d = res.data;
    const freshCue =
      state.watchVideoId === savedVideoId
        ? state.watchCues.find((c) => c.id === latestCue.id) || latestCue
        : latestCue;
    const lemma =
      d.lemma ||
      (d.word && String(d.word).trim().toLowerCase() !== savedWordLower ? d.word : '');

    state.store = upsertSavedItem(state.store, {
      type: 'word',
      platform: 'youtube',
      videoId: savedVideoId,
      videoTitle: savedVideoTitle,
      videoUrl: savedVideoUrl,
      timestampSec,
      lang: savedLang,
      targetLang: savedTargetLang,
      text: cleanWord,
      lemma,
      phonetic: d.phonetic || '',
      pos: d.pos || '',
      meaning: d.meaningInContext || '',
      nuance: d.nuance || '',
      sentence: freshCue.text || '',
      sentenceTranslation: freshCue.translation || latestCue.translation || '',
      examples: Array.isArray(d.examples) ? d.examples : [],
    }).store;
    saveStore(true);
  });
}

let previouslyFocusedEl = null;

function getSheetFocusableElements() {
  const selector =
    'button:not([disabled]):not([hidden]), input:not([disabled]):not([hidden]), select:not([disabled]):not([hidden]), textarea:not([disabled]):not([hidden]), a[href]:not([hidden]), [tabindex]:not([tabindex="-1"]):not([hidden])';
  return Array.from(aiSheetEl.querySelectorAll(selector)).filter((el) => {
    if (el.hidden) return false;
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  });
}

function openAiSheet({ mode, word = '', cue }) {
  if (!cue) return;
  const ytState = state.ytPlayer?.getPlayerState?.();
  if (!state.sheetOpen) {
    previouslyFocusedEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    state.wasPlayingBeforeSheet = ytState === 1;
    if (ytState === 1) state.ytPlayer?.pauseVideo?.();
  }

  const reqSeq = ++state.sheetReqSeq;
  state.sheetOpen = true;
  state.sheetTab = mode;
  state.sheetCue = cue;
  state.sheetWord = word;
  state.sheetWordData = null;
  state.sheetWordLoading = mode === 'word';
  state.sheetWordError = '';
  state.sheetSentData = null;
  state.sheetSentLoading = mode === 'sentence';
  state.sheetSentError = '';
  state.sheetChatMsgs = [];
  state.sheetChatLoading = false;
  state.sheetChatError = '';

  sheetBackdropEl.hidden = false;
  aiSheetEl.hidden = false;
  if (pwaShellEl) pwaShellEl.inert = true;
  document.body.classList.add('sheet-open');
  renderAiSheet();

  const activeTabBtn = sheetTabsEl.querySelector(`button[data-stab="${mode}"]:not([hidden])`);
  (activeTabBtn || sheetCloseBtnEl || aiSheetEl)?.focus();

  if (mode === 'word') {
    announce(`正在查詢單字 ${word}`, sheetLiveStatusEl);
    fetchSheetWord(reqSeq);
  } else if (mode === 'sentence') {
    announce('正在解析整句語境', sheetLiveStatusEl);
    fetchSheetSentence(reqSeq);
  }
}

function closeAiSheet(resume = true) {
  if (!state.sheetOpen) return;
  state.sheetOpen = false;
  sheetBackdropEl.hidden = true;
  aiSheetEl.hidden = true;
  if (pwaShellEl) pwaShellEl.inert = false;
  document.body.classList.remove('sheet-open');
  const restoreEl = previouslyFocusedEl;
  previouslyFocusedEl = null;
  if (restoreEl && restoreEl.isConnected) {
    try {
      restoreEl.focus();
      if (document.activeElement !== restoreEl) {
        requestAnimationFrame(() => {
          if (!state.sheetOpen && restoreEl.isConnected) restoreEl.focus();
        });
      }
    } catch {
      // ignore
    }
  }
  if (resume && state.wasPlayingBeforeSheet) {
    state.ytPlayer?.playVideo?.();
  }
  state.wasPlayingBeforeSheet = false;
}

function getNeighborSentences(cue) {
  const idx = state.watchCues.findIndex((c) => c.id === cue?.id);
  return {
    prevSentence: idx > 0 ? state.watchCues[idx - 1].text : '',
    nextSentence: idx >= 0 && idx < state.watchCues.length - 1 ? state.watchCues[idx + 1].text : '',
  };
}

async function fetchSheetWord(reqSeq) {
  const cue = state.sheetCue;
  const { prevSentence, nextSentence } = getNeighborSentences(cue);
  const res = await callAi({
    geminiBody: buildWordLookupRequest({
      word: state.sheetWord,
      sentence: cue.text,
      prevSentence,
      nextSentence,
      sourceLang: state.watchSourceLang,
      targetLang: state.config.targetLang,
    }),
    groqBody: buildGroqWordLookupRequest({
      word: state.sheetWord,
      sentence: cue.text,
      prevSentence,
      nextSentence,
      sourceLang: state.watchSourceLang,
      targetLang: state.config.targetLang,
      model: state.config.groqModel,
    }),
  });
  if (!state.sheetOpen || reqSeq !== state.sheetReqSeq) return;
  state.sheetWordLoading = false;
  if (!res.ok) {
    state.sheetWordError = res.error || '查詞失敗';
    announce(state.sheetWordError, sheetLiveStatusEl);
  } else {
    state.sheetWordData = res.data;
    announce(
      `${state.sheetWord}：${res.data?.meaningInContext || '查詞完成'}`,
      sheetLiveStatusEl
    );
  }
  renderAiSheet();
}

async function fetchSheetSentence(reqSeq) {
  const cue = state.sheetCue;
  const { prevSentence, nextSentence } = getNeighborSentences(cue);
  state.sheetSentLoading = true;
  state.sheetSentError = '';
  renderAiSheet();
  const res = await callAi({
    geminiBody: buildSentenceExplainRequest({
      sentence: cue.text,
      prevSentence,
      nextSentence,
      translation: cue.translation,
      sourceLang: state.watchSourceLang,
      targetLang: state.config.targetLang,
    }),
    groqBody: buildGroqSentenceExplainRequest({
      sentence: cue.text,
      prevSentence,
      nextSentence,
      translation: cue.translation,
      sourceLang: state.watchSourceLang,
      targetLang: state.config.targetLang,
      model: state.config.groqModel,
    }),
    expectText: true,
  });
  if (!state.sheetOpen || reqSeq !== state.sheetReqSeq) return;
  state.sheetSentLoading = false;
  if (!res.ok) {
    state.sheetSentError = res.error || '整句解釋失敗';
    announce(state.sheetSentError, sheetLiveStatusEl);
  } else {
    state.sheetSentData = { explanation: res.data, naturalTranslation: cue.translation || '' };
    announce('整句語境解析已完成', sheetLiveStatusEl);
  }
  renderAiSheet();
}

async function sendSheetChat(text) {
  const q = String(text || '').trim();
  if (!q || state.sheetChatLoading) return;
  const reqSeq = state.sheetReqSeq;
  state.sheetChatMsgs.push({ role: 'user', text: q });
  state.sheetChatLoading = true;
  state.sheetChatError = '';
  renderAiSheet();
  announce('AI 正在思考回覆', sheetLiveStatusEl);

  const cue = state.sheetCue;
  const { prevSentence, nextSentence } = getNeighborSentences(cue);
  const res = await callAi({
    geminiBody: buildContextChatRequest({
      word: state.sheetWord,
      sentence: cue?.text || '',
      prevSentence,
      nextSentence,
      translation: cue?.translation || '',
      sourceLang: state.watchSourceLang,
      targetLang: state.config.targetLang,
      history: state.sheetChatMsgs,
    }),
    groqBody: buildGroqContextChatRequest({
      word: state.sheetWord,
      sentence: cue?.text || '',
      prevSentence,
      nextSentence,
      translation: cue?.translation || '',
      sourceLang: state.watchSourceLang,
      targetLang: state.config.targetLang,
      history: state.sheetChatMsgs,
      model: state.config.groqModel,
    }),
    expectText: true,
  });
  if (!state.sheetOpen || reqSeq !== state.sheetReqSeq) return;
  state.sheetChatLoading = false;
  if (!res.ok) {
    state.sheetChatError = res.error || 'AI 回覆失敗';
    announce(state.sheetChatError, sheetLiveStatusEl);
  } else {
    state.sheetChatMsgs.push({ role: 'model', text: res.data });
    announce(`AI 回覆：${String(res.data || '').slice(0, 120)}`, sheetLiveStatusEl);
  }
  renderAiSheet();
}

function renderAiSheet() {
  if (!state.sheetOpen) return;
  let activeTabId = 'sheetTabWord';
  sheetTabsEl.querySelectorAll('button[data-stab]').forEach((b) => {
    const t = b.dataset.stab;
    const isHidden = t === 'word' && !state.sheetWord;
    const isAct = t === state.sheetTab;
    b.hidden = isHidden;
    b.classList.toggle('active', isAct);
    b.setAttribute('aria-selected', isAct ? 'true' : 'false');
    b.tabIndex = isAct && !isHidden ? 0 : -1;
    if (isAct && b.id) activeTabId = b.id;
  });
  sheetBodyEl.setAttribute('aria-labelledby', activeTabId);

  const isSaved =
    state.sheetTab === 'word'
      ? Boolean(findSavedWatchWord(state.sheetWord, state.sheetCue?.text))
      : isSentenceSavedInWatch(state.sheetCue?.text);
  sheetSaveBtnEl.innerHTML = `<span aria-hidden="true">${isSaved ? '★' : '☆'}</span>`;
  sheetSaveBtnEl.classList.toggle('active', isSaved);
  sheetSaveBtnEl.setAttribute('aria-pressed', isSaved ? 'true' : 'false');
  sheetSaveBtnEl.setAttribute(
    'aria-label',
    state.sheetTab === 'word'
      ? isSaved
        ? `取消收藏單字「${state.sheetWord}」`
        : `收藏單字「${state.sheetWord}」`
      : isSaved
        ? '取消收藏此句'
        : '收藏此句'
  );

  const srcLangAttr = langAttr(state.watchSourceLang);

  if (state.sheetTab === 'word') {
    if (state.sheetWordLoading) {
      sheetBodyEl.innerHTML = `<div class="sheet-word-title"${srcLangAttr}>${escapeHtml(state.sheetWord)}</div><p style="color:var(--muted)">AI 查詢語境釋義中…</p>`;
      return;
    }
    if (state.sheetWordError) {
      sheetBodyEl.innerHTML = `<div class="sheet-word-title"${srcLangAttr}>${escapeHtml(state.sheetWord)}</div><p style="color:var(--danger)">${escapeHtml(state.sheetWordError)}</p><p style="font-size:12.5px;color:var(--muted)">仍可點上方星號先收藏此單字與影片原句。</p>`;
      return;
    }
    const d = state.sheetWordData || {};
    const exs = Array.isArray(d.examples) ? d.examples : [];
    sheetBodyEl.innerHTML = `
      <div class="sheet-word-title"${srcLangAttr}>${escapeHtml(d.word || state.sheetWord)}</div>
      <div style="font-size:12.5px;color:var(--muted)">${escapeHtml([d.pos, d.phonetic, d.lemma && d.lemma !== (d.word || state.sheetWord) ? `原型 ${d.lemma}` : ''].filter(Boolean).join(' · '))}</div>
      <div class="sheet-meaning">${escapeHtml(d.meaningInContext || '')}</div>
      ${d.nuance ? `<div class="sheet-prose">${escapeHtml(d.nuance)}</div>` : ''}
      ${
        exs.length > 0
          ? `<div class="saved-ctx">${exs
              .map(
                (ex) =>
                  `<div style="margin-bottom:6px"><div${srcLangAttr}>${escapeHtml(ex.original)}</div><div style="font-size:12px;color:var(--muted)">${escapeHtml(ex.translation)}</div></div>`
              )
              .join('')}</div>`
          : ''
      }
    `;
    return;
  }

  if (state.sheetTab === 'sentence') {
    const orig = `<div class="saved-ctx"><strong${srcLangAttr}>${escapeHtml(state.sheetCue?.text || '')}</strong></div>`;
    if (state.sheetSentLoading) {
      sheetBodyEl.innerHTML = `${orig}<p style="color:var(--muted)">AI 正在解釋這句…</p>`;
      return;
    }
    if (state.sheetSentError) {
      sheetBodyEl.innerHTML = `${orig}<p style="color:var(--danger)">${escapeHtml(state.sheetSentError)}</p>`;
      return;
    }
    sheetBodyEl.innerHTML = `${orig}<div class="sheet-prose">${formatSimpleMarkdown(state.sheetSentData?.explanation || '')}</div>`;
    return;
  }

  // Chat tab (language-aware quick starter prompts!)
  const langBase = normalizeLangCode(state.watchSourceLang);
  const hasHonorifics = langBase === 'ko' || langBase === 'ja';
  const starters = state.sheetWord
    ? hasHonorifics
      ? [`「${state.sheetWord}」平語還是敬語？`, `「${state.sheetWord}」常見搭配？`, '解釋這句']
      : [`「${state.sheetWord}」在這裡的語氣和用法？`, `「${state.sheetWord}」常見片語搭配？`, '解釋這句']
    : hasHonorifics
      ? ['解釋這句', '這句是平語還是敬語？', '再造 2 個類似例句']
      : ['解釋這句', '這句口語怎麼唸比較自然？', '再造 2 個類似例句'];

  sheetBodyEl.innerHTML = `
    <div style="font-size:12px;color:var(--muted)"${srcLangAttr}>${escapeHtml(state.sheetCue?.text || '')}</div>
    ${
      state.sheetChatMsgs.length === 0
        ? `<div class="pill-row">${starters
            .map((s) => `<button type="button" class="lang-pill" data-starter="${escapeHtml(s)}">${escapeHtml(s)}</button>`)
            .join('')}</div>`
        : ''
    }
    <div class="chat-msgs" id="sheetChatMsgs">
      ${state.sheetChatMsgs
        .map((m) => `<div class="chat-msg ${m.role === 'user' ? 'user' : 'ai'}">${formatSimpleMarkdown(m.text)}</div>`)
        .join('')}
      ${state.sheetChatLoading ? '<div style="font-size:12.5px;color:var(--muted)">AI 思考回覆中…</div>' : ''}
      ${state.sheetChatError ? `<div style="font-size:12.5px;color:var(--danger)">${escapeHtml(state.sheetChatError)}</div>` : ''}
    </div>
    <form class="chat-form" id="sheetChatForm">
      <input type="text" id="sheetChatInput" class="field-input" aria-label="輸入要追問 AI 的問題" placeholder="追問語氣、文法、同義詞…" ${state.sheetChatLoading ? 'disabled' : ''} />
      <button type="submit" class="primary-btn" style="padding:0 14px" ${state.sheetChatLoading ? 'disabled' : ''} aria-label="送出問題"><span aria-hidden="true">➤</span></button>
    </form>
  `;
  const msgsEl = document.getElementById('sheetChatMsgs');
  if (msgsEl) msgsEl.scrollTop = msgsEl.scrollHeight;
}

// --- TAB 3: LIBRARY ---
function matchesLibMasteryStatus(item, status, now = Date.now()) {
  if (!status || status === 'all') return true;
  const reps = Number(item?.srs?.reps || 0);
  const dueNow = Number(item?.srs?.nextReviewAt || 0) <= now;
  if (status === 'due') return dueNow;
  if (status === 'mastered') return reps >= 3 && !dueNow;
  if (status === 'learning') return reps < 3 && !dueNow;
  return true;
}

function renderMobileSavedItem(it, { showSource = false } = {}) {
  const isSent = it.type === 'sentence';
  const isGrammar = it.type === 'grammar';
  const isNf = it.platform === 'netflix';
  const safeSec = Math.max(0, Math.floor(Number(it.timestampSec) || 0));
  const itemLangAttr = langAttr(it.lang);
  const jump = safeHttpsUrl(buildVideoJumpUrl(it.platform, it.videoId, safeSec));
  const jumpAction =
    it.platform === 'youtube'
      ? `<button type="button" class="mini-btn" data-act="open-yt-watch" data-vid="${escapeHtml(it.videoId)}" data-sec="${safeSec}" aria-label="跳轉至影片 ${escapeHtml(formatMmSs(safeSec))}"><span aria-hidden="true">▶</span> ${escapeHtml(formatMmSs(safeSec))}</button>`
      : jump
        ? `<a class="mini-btn" href="${escapeHtml(jump)}" target="_blank" rel="noopener noreferrer" aria-label="開啟 Netflix ${escapeHtml(formatMmSs(safeSec))}"><span aria-hidden="true">▶</span> ${escapeHtml(formatMmSs(safeSec))}</a>`
        : '';

  const dueNow = Number(it.srs?.nextReviewAt || 0) <= Date.now();
  const reps = Number(it.srs?.reps || 0);
  const isMastered = !dueNow && reps >= 3;
  const statusPill = isMastered
    ? `<button type="button" class="pill pill-btn emerald" data-act="toggle-master" data-id="${escapeHtml(it.id)}" title="已熟練（點一下放回待複習）">✓ 已熟練</button>`
    : dueNow
      ? `<button type="button" class="pill pill-btn amber" data-act="toggle-master" data-id="${escapeHtml(it.id)}" title="點一下直接標記為已熟練">待複習</button>`
      : `<button type="button" class="pill pill-btn" data-act="toggle-master" data-id="${escapeHtml(it.id)}" title="點一下直接標記為已熟練">學習中 (${reps})</button>`;

  const isExpanded = state.libExpandAll || state.expandedItems.has(it.id);
  const isSelected = state.libSelectMode && state.selectedItems.has(it.id);
  const isMasked = state.libMaskMeaning;
  const isRevealed = state.revealedItems.has(it.id);
  const maskClass = isMasked ? `is-masked${isRevealed ? ' is-revealed' : ''}` : '';
  const meaningText = it.meaning || (isSent ? it.sentenceTranslation : '') || '';
  const metaLine = [
    it.pos,
    it.phonetic,
    it.lemma && it.lemma !== it.text ? `原型 ${it.lemma}` : '',
    showSource ? getLangDisplayName(it.lang) : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const sourceTag = showSource
    ? `<span class="saved-row-source"><span class="plat-pill ${isNf ? 'nf' : 'yt'}">${isNf ? 'NF' : 'YT'}</span>${escapeHtml(
        (it.videoTitle || it.videoId || '').slice(0, 14)
      )}</span>`
    : '';

  const rowMeaningHtml = !meaningText
    ? '<span class="saved-row-meaning is-empty">（點開看原句）</span>'
    : isMasked
      ? `<button type="button" class="saved-row-meaning ${maskClass}" data-act="reveal-meaning" data-id="${escapeHtml(it.id)}" aria-expanded="${isRevealed ? 'true' : 'false'}"><span class="masked-text" aria-hidden="${isRevealed ? 'false' : 'true'}">${escapeHtml(meaningText)}</span>${isRevealed ? '' : '<span class="sr-only">已遮蔽，按下揭曉釋義</span>'}</button>`
      : `<span class="saved-row-meaning">${escapeHtml(meaningText)}</span>`;

  const detailMeaningHtml = !meaningText
    ? ''
    : isMasked
      ? `<button type="button" class="saved-meaning ${maskClass}" data-act="reveal-meaning" data-id="${escapeHtml(it.id)}" aria-expanded="${isRevealed ? 'true' : 'false'}"><span class="masked-text" aria-hidden="${isRevealed ? 'false' : 'true'}">${escapeHtml(meaningText)}</span>${isRevealed ? '' : '<span class="sr-only">已遮蔽，按下揭曉釋義</span>'}</button>`
      : `<div class="saved-meaning">${escapeHtml(meaningText)}</div>`;

  return `
    <div class="saved-item${isExpanded ? ' is-expanded' : ''}${isSelected ? ' is-selected' : ''}" data-item-id="${escapeHtml(it.id)}">
      <div class="saved-row-head${state.libSelectMode ? ' has-checkbox' : ''}">
        ${
          state.libSelectMode
            ? `<input type="checkbox" class="saved-select-cb" data-act="toggle-select-item" data-id="${escapeHtml(it.id)}" ${isSelected ? 'checked' : ''} aria-label="選取「${escapeHtml(it.text)}」" />`
            : ''
        }
        <button type="button" class="saved-row-toggle" data-act="toggle-item" data-id="${escapeHtml(it.id)}" aria-expanded="${isExpanded ? 'true' : 'false'}">
          <svg class="sf saved-chevron" viewBox="0 0 24 24" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>
          <span class="saved-row-primary">
            <span class="saved-text"${itemLangAttr}>${escapeHtml(it.text)}</span>
            ${isGrammar ? '<span class="pill grammar">文法</span>' : it.pos ? `<span class="pill">${escapeHtml(it.pos)}</span>` : ''}
          </span>
        </button>
        <div class="saved-row-tools">
          ${statusPill}
          <button type="button" class="ap-circle-btn sm" data-act="speak" data-text="${escapeHtml(getSpeakableItemText(it))}" data-lang="${escapeHtml(it.lang)}" aria-label="朗讀「${escapeHtml(it.text)}」" title="朗讀發音">
            <svg class="sf sf-sm" viewBox="0 0 24 24" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a9.5 9.5 0 0 1 0 14"/></svg>
          </button>
        </div>
        <div class="saved-row-sub">
          ${rowMeaningHtml}
          ${sourceTag}
        </div>
      </div>

      <div class="saved-item-body">
        <div class="saved-detail-head">
          <span class="saved-detail-fulltext"${itemLangAttr}>${escapeHtml(it.text)}</span>
          <div style="display:flex;gap:5px;flex-shrink:0">
            ${jumpAction}
          </div>
        </div>
        ${metaLine ? `<div class="saved-detail-meta">${escapeHtml(metaLine)}</div>` : ''}
        ${isGrammar && it.formula ? `<div class="gram-formula-chip"${itemLangAttr}>${escapeHtml(it.formula)}</div>` : ''}
        ${detailMeaningHtml}
        ${it.nuance ? `<div class="saved-nuance">${formatSimpleMarkdown(it.nuance)}</div>` : ''}
        ${
          !isSent && it.sentence
            ? `<div class="saved-ctx">
                <div class="saved-ctx-label">影片原句</div>
                <div${itemLangAttr}>${highlightWordInSentence(it.sentence, it.text)}</div>
                ${it.sentenceTranslation ? `<div style="font-size:12px;color:var(--muted)">${escapeHtml(it.sentenceTranslation)}</div>` : ''}
              </div>`
            : ''
        }
        ${
          !isSent && Array.isArray(it.examples) && it.examples.length > 0
            ? `<div class="saved-examples">
                <div class="saved-examples-label">AI 生活例句</div>
                ${it.examples
                  .slice(0, 3)
                  .map(
                    (ex) =>
                      `<div>• <span${itemLangAttr}>${escapeHtml(ex.original)}</span> <span style="color:var(--muted)">— ${escapeHtml(
                        ex.translation
                      )}</span></div>`
                  )
                  .join('')}
              </div>`
            : ''
        }
        <div class="saved-detail-footer">
          <input type="text" class="note-input" data-note-id="${escapeHtml(it.id)}" value="${escapeHtml(it.note || '')}" aria-label="「${escapeHtml(it.text)}」的個人筆記" placeholder="補充個人筆記（自動同步）…" />
          <button type="button" class="mini-btn master-btn${isMastered ? ' is-mastered' : ''}" data-act="toggle-master" data-id="${escapeHtml(it.id)}" aria-pressed="${isMastered ? 'true' : 'false'}" title="${isMastered ? '取消熟練、放回待複習' : '直接標記為已熟練'}">${isMastered ? '✓ 已熟練' : '標已熟練'}</button>
          <button type="button" class="danger-btn" data-act="del-item" data-id="${escapeHtml(it.id)}" aria-label="刪除「${escapeHtml(it.text)}」">刪除</button>
        </div>
      </div>
    </div>
  `;
}

function updateMobileBulkBarUI() {
  if (!libBulkBarEl) return;
  const validSet = new Set(state.store.items.map((i) => i.id));
  for (const id of Array.from(state.selectedItems)) {
    if (!validSet.has(id)) state.selectedItems.delete(id);
  }
  const selCount = state.selectedItems.size;
  const visCount = state.libVisibleItemIds.length;
  const totalCount = state.store.items.length;

  libBulkBarEl.hidden = !state.libSelectMode;
  if (libSelectModeBtnEl) {
    libSelectModeBtnEl.classList.toggle('active', state.libSelectMode);
    libSelectModeBtnEl.setAttribute('aria-pressed', state.libSelectMode ? 'true' : 'false');
    libSelectModeBtnEl.innerHTML = state.libSelectMode
      ? '<svg class="sf sf-sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg><span>完成選取</span>'
      : '<svg class="sf sf-sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg><span>批次管理</span>';
  }
  if (libBulkCountEl) {
    libBulkCountEl.textContent = `已勾選 ${selCount} / ${visCount} 筆`;
  }
  if (libSelectAllBtnEl) {
    libSelectAllBtnEl.textContent = `全選目前 (${visCount})`;
    libSelectAllBtnEl.disabled = visCount === 0;
  }
  if (libClearSelBtnEl) {
    libClearSelBtnEl.disabled = selCount === 0;
  }
  if (libDeleteSelBtnEl) {
    libDeleteSelBtnEl.textContent = `刪除已選 (${selCount})`;
    libDeleteSelBtnEl.disabled = selCount === 0;
  }
  if (libDeleteAllBtnEl) {
    libDeleteAllBtnEl.textContent = `全部刪除 (${totalCount})`;
    libDeleteAllBtnEl.disabled = totalCount === 0;
  }
}

function renderLibraryView() {
  state.libLang = populateLangSelect(libLangSelectEl, state.libLang);
  libViewGroupEl?.querySelectorAll('button').forEach((b) => {
    const isAct = b.dataset.view === state.libView;
    b.classList.toggle('active', isAct);
    b.setAttribute('aria-pressed', isAct ? 'true' : 'false');
  });
  libTypeGroupEl.querySelectorAll('button').forEach((b) => {
    const isAct = b.dataset.type === state.libType;
    b.classList.toggle('active', isAct);
    b.setAttribute('aria-pressed', isAct ? 'true' : 'false');
  });
  if (libStatusSelectEl) libStatusSelectEl.value = state.libStatus;
  if (libMaskBtnEl) {
    libMaskBtnEl.classList.toggle('active', state.libMaskMeaning);
    libMaskBtnEl.setAttribute('aria-pressed', state.libMaskMeaning ? 'true' : 'false');
    libMaskBtnEl.innerHTML = state.libMaskMeaning
      ? '<svg class="sf sf-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg><span>顯示釋義</span>'
      : '<svg class="sf sf-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.94 17.94A10.1 10.1 0 0 1 12 20c-7 0-11-8-11-8a18.5 18.5 0 0 1 5.06-5.94"/><line x1="1" y1="1" x2="23" y2="23"/></svg><span>遮釋義速刷</span>';
  }
  if (libExpandAllBtnEl) {
    libExpandAllBtnEl.setAttribute('aria-pressed', state.libExpandAll ? 'true' : 'false');
    libExpandAllBtnEl.innerHTML = state.libExpandAll
      ? '<svg class="sf sf-sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="18 15 12 9 6 15"/></svg><span>全部精簡</span>'
      : '<svg class="sf sf-sm" viewBox="0 0 24 24" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg><span>全部展開</span>';
  }

  const isGrammarView = state.libView === 'grammar';
  const libScanRowEl = libTypeGroupEl?.closest('.lib-scan-row');
  if (libScanRowEl) libScanRowEl.hidden = isGrammarView;
  if (libTypeGroupEl) libTypeGroupEl.hidden = isGrammarView;
  if (libMaskBtnEl) libMaskBtnEl.hidden = isGrammarView;
  if (libExpandAllBtnEl) libExpandAllBtnEl.hidden = isGrammarView;
  if (libSelectModeBtnEl) libSelectModeBtnEl.hidden = isGrammarView;

  const now = Date.now();

  // CROSS-VIDEO GRAMMAR CODEX VIEW
  if (isGrammarView) {
    if (libBulkBarEl) libBulkBarEl.hidden = true;
    const allCatCodex = groupLibraryByGrammar(state.store, {
      langFilter: state.libLang,
      query: state.libQuery,
      statusFilter: state.libStatus,
      now,
    });
    const catCounts = countGrammarCategories(allCatCodex);
    const codex =
      state.libGrammarCat === 'all'
        ? allCatCodex
        : allCatCodex.filter((g) => g.category === state.libGrammarCat);
    const totalOccs = codex.reduce((sum, g) => sum + g.occurrences.length, 0);
    const activeCatMeta = GRAMMAR_CATEGORIES.find((c) => c.id === state.libGrammarCat) || null;
    libSummaryLineEl.textContent = activeCatMeta
      ? `文法圖鑑 · ${activeCatMeta.label}（${codex.length} 個句型 · ${totalOccs} 句真實語境）`
      : `文法圖鑑 · 共歸類 ${codex.length} 個跨影片文法句型（累積 ${totalOccs} 句真實語境）`;

    if (allCatCodex.length === 0) {
      libVideoListEl.innerHTML = `
        <div class="empty-card">
          <h3>文法圖鑑還是空的</h3>
          <p>在「看片」點「本片文法」（或在電腦版 YouTube／Netflix 側欄點「文法」），一鍵提煉 Top 5 文法並收藏，系統就會自動按「時態、語氣助詞、假設條件、連接子句」等基礎分類幫你歸檔。</p>
          <button type="button" class="primary-btn" style="margin-top:6px" data-act="go-watch-tab">去「看片」提煉文法</button>
        </div>
      `;
      return;
    }

    const catBarHtml = `
      <div class="grammar-cat-bar" role="group" aria-label="依基礎文法分類篩選">
        <div class="grammar-cat-pills">
          <button type="button" class="gram-cat-pill${state.libGrammarCat === 'all' ? ' active' : ''}" data-act="set-gram-cat" data-cat="all" aria-pressed="${state.libGrammarCat === 'all' ? 'true' : 'false'}">全部 <span class="gram-cat-cnt">${catCounts.all}</span></button>
          ${GRAMMAR_CATEGORIES.map((c) => {
            const cnt = catCounts[c.id] || 0;
            const isAct = state.libGrammarCat === c.id;
            return `<button type="button" class="gram-cat-pill${isAct ? ' active' : ''}${cnt === 0 ? ' is-zero' : ''}" data-act="set-gram-cat" data-cat="${escapeHtml(c.id)}" aria-pressed="${isAct ? 'true' : 'false'}" title="${escapeHtml(c.hint)}">${escapeHtml(c.label)} <span class="gram-cat-cnt">${cnt}</span></button>`;
          }).join('')}
        </div>
        ${
          activeCatMeta && codex.length > 0
            ? `<button type="button" class="mini-btn primary" data-act="drill-grammar-cat" data-cat="${escapeHtml(activeCatMeta.id)}">練「${escapeHtml(activeCatMeta.label)}」文法</button>`
            : ''
        }
      </div>
    `;

    if (codex.length === 0 && activeCatMeta) {
      libVideoListEl.innerHTML = `
        ${catBarHtml}
        <div class="empty-card">
          <h3>「${escapeHtml(activeCatMeta.label)}」還沒收錄句型</h3>
          <p>包含：${escapeHtml(activeCatMeta.hint)}。看片點「文法」收藏這類句型時，就會自動補齊這個分類！</p>
          <button type="button" class="ghost-btn" style="margin-top:6px" data-act="set-gram-cat" data-cat="all">回看全部文法</button>
        </div>
      `;
      return;
    }

    libVideoListEl.innerHTML = `
      ${catBarHtml}
      <div class="grammar-codex-list">
        ${codex
          .map((g) => {
            const gLangAttr = langAttr(g.lang);
            const catBadgeText =
              g.grammarTopic && g.grammarTopic !== g.categoryLabel
                ? `${g.categoryLabel} · ${g.grammarTopic}`
                : g.categoryLabel;
            const isGroupMastered = g.dueCount === 0 && g.masteredCount >= g.items.length && g.items.length > 0;
            const idsCsv = escapeHtml((g.itemIds || []).join(','));
            const statusPill = isGroupMastered
              ? `<button type="button" class="pill pill-btn emerald" data-act="toggle-master-group" data-ids="${idsCsv}" data-mastered="1" title="已熟練（點一下放回待複習）">✓ 已熟練</button>`
              : g.dueCount > 0
                ? `<button type="button" class="pill pill-btn amber" data-act="toggle-master-group" data-ids="${idsCsv}" data-mastered="0" title="點一下直接標記為已熟練">待複習</button>`
                : `<button type="button" class="pill pill-btn" data-act="toggle-master-group" data-ids="${idsCsv}" data-mastered="0" title="點一下直接標記為已熟練">學習中</button>`;
            const videoBadge =
              g.videoCount > 1
                ? `跨 ${g.videoCount} 支影片 · ${g.occurrences.length} 句`
                : `${g.occurrences.length} 句真實語境`;
            const occHtml = g.occurrences
              .map((occ) => {
                const isNf = occ.platform === 'netflix';
                const safeSec = Math.max(0, Math.floor(Number(occ.timestampSec) || 0));
                const jump = safeHttpsUrl(occ.jumpUrl || buildVideoJumpUrl(occ.platform, occ.videoId, safeSec));
                const jumpBtn =
                  occ.platform === 'youtube' && occ.videoId
                    ? `<button type="button" class="mini-btn" data-act="open-yt-watch" data-vid="${escapeHtml(occ.videoId)}" data-sec="${safeSec}">▶ ${escapeHtml(formatMmSs(safeSec))}</button>`
                    : jump
                      ? `<a class="mini-btn" href="${escapeHtml(jump)}" target="_blank" rel="noopener noreferrer">▶ ${escapeHtml(formatMmSs(safeSec))}</a>`
                      : '';
                const delBtn =
                  occ.itemType === 'grammar' && occ.itemId
                    ? `<button type="button" class="mini-btn gram-occ-del" data-act="del-item" data-id="${escapeHtml(occ.itemId)}" aria-label="移除這則文法紀錄" title="移除這則紀錄">×</button>`
                    : '';
                return `
                  <div class="gram-occ-row">
                    <div class="gram-occ-meta">
                      <span class="plat-pill ${isNf ? 'nf' : 'yt'}">${isNf ? 'NF' : 'YT'}</span>
                      <span class="gram-occ-title" title="${escapeHtml(occ.videoTitle)}">${escapeHtml(occ.videoTitle)}</span>
                      <div class="gram-occ-actions">
                        ${jumpBtn}
                        ${delBtn}
                      </div>
                    </div>
                    <div class="gram-occ-sent"${gLangAttr}>${escapeHtml(cleanCaptionText(occ.sentence))}</div>
                    ${occ.sentenceTranslation ? `<div class="gram-occ-trans">${escapeHtml(occ.sentenceTranslation)}</div>` : ''}
                  </div>
                `;
              })
              .join('');

            const examplesHtml =
              g.examples.length > 0
                ? `<div class="saved-examples">
                    <div class="saved-examples-label">生活套用例句</div>
                    ${g.examples
                      .slice(0, 2)
                      .map(
                        (ex) =>
                          `<div>• <span${gLangAttr}>${escapeHtml(ex.original)}</span>${ex.translation ? ` <span style="color:var(--muted)">— ${escapeHtml(ex.translation)}</span>` : ''}</div>`
                      )
                      .join('')}
                  </div>`
                : '';

            return `
              <article class="grammar-codex-card">
                <div class="grammar-codex-head">
                  <div class="grammar-codex-title-block">
                    <div class="grammar-codex-title-row">
                      <h3 class="grammar-codex-pattern"${gLangAttr}>${escapeHtml(g.pattern)}</h3>
                      <span class="pill cat-${escapeHtml(g.category)}">${escapeHtml(catBadgeText)}</span>
                      <span class="pill">${escapeHtml(getLangDisplayName(g.lang))}</span>
                      <span class="pill grammar">${escapeHtml(videoBadge)}</span>
                      ${statusPill}
                    </div>
                    ${g.formula ? `<div class="gram-formula-chip"${gLangAttr}>${escapeHtml(g.formula)}</div>` : ''}
                  </div>
                  <div class="grammar-codex-actions">
                    <button type="button" class="ap-circle-btn sm" data-act="speak" data-text="${escapeHtml(getSpeakableItemText(g))}" data-lang="${escapeHtml(g.lang)}" aria-label="朗讀「${escapeHtml(g.pattern)}」例句" title="朗讀原片例句">
                      <svg class="sf sf-sm" viewBox="0 0 24 24" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a9.5 9.5 0 0 1 0 14"/></svg>
                    </button>
                    <button type="button" class="mini-btn primary" data-act="drill-grammar" data-gkey="${escapeHtml(g.key)}" data-glang="${escapeHtml(g.lang)}">練這題文法</button>
                  </div>
                </div>
                ${g.meaning ? `<div class="grammar-codex-meaning">${escapeHtml(g.meaning)}</div>` : ''}
                ${g.nuance ? `<div class="saved-nuance">${formatSimpleMarkdown(g.nuance)}</div>` : ''}
                <div class="gram-occ-list">${occHtml}</div>
                ${examplesHtml}
              </article>
            `;
          })
          .join('')}
      </div>
    `;
    return;
  }

  let groups = groupLibraryByVideo(state.store, {
    langFilter: state.libLang,
    query: state.libQuery,
  }).filter((g) => g.items.length > 0);

  if (state.libType !== 'all' || state.libStatus !== 'all') {
    groups = groups
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (i) =>
            (state.libType === 'all' || i.type === state.libType) &&
            matchesLibMasteryStatus(i, state.libStatus, now)
        ),
      }))
      .filter((g) => g.items.length > 0);
  }

  // FLAT MASTER VIEW
  if (state.libView === 'flat') {
    const flatItems = groups.flatMap((g) => g.items);
    flatItems.sort((a, b) => {
      const aDue = Number(a.srs?.nextReviewAt || 0) <= now ? 0 : 1;
      const bDue = Number(b.srs?.nextReviewAt || 0) <= now ? 0 : 1;
      if (aDue !== bDue) return aDue - bDue;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    state.libVisibleItemIds = flatItems.map((i) => i.id);
    updateMobileBulkBarUI();

    const dueCnt = flatItems.filter((i) => Number(i.srs?.nextReviewAt || 0) <= now).length;
    const masteredCnt = flatItems.filter((i) => Number(i.srs?.reps || 0) >= 3 && Number(i.srs?.nextReviewAt || 0) > now).length;
    const learningCnt = Math.max(0, flatItems.length - dueCnt - masteredCnt);

    libSummaryLineEl.textContent = `總表 · 共 ${flatItems.length} 筆（${
      state.libSelectMode ? '勾選核取方塊即可批次刪除，點單字列展開原句' : '點任一列展開原句與 AI 例句'
    }${state.libMaskMeaning ? ' · 點模糊區看釋義' : ''}）`;

    if (flatItems.length === 0) {
      libVideoListEl.innerHTML =
        '<div class="empty-card"><h3>這個篩選條件下尚無筆記</h3><p>同步你在 Mac 存的 Netflix／YouTube 筆記，或去「看片」長按單字秒存。</p></div>';
      return;
    }

    libVideoListEl.innerHTML = `
      <div class="flat-table-card">
        <div class="flat-table-head">
          <div class="flat-table-stats">
            <span class="pill amber">待複習 ${dueCnt}</span>
            <span class="pill">學習中 ${learningCnt}</span>
            <span class="pill emerald">已熟練 ${masteredCnt}</span>
          </div>
          <button type="button" class="mini-btn" data-act="review-filtered">複習這批</button>
        </div>
        <div>${flatItems.map((it) => renderMobileSavedItem(it, { showSource: true })).join('')}</div>
      </div>
    `;
    return;
  }

  state.libVisibleItemIds = groups.flatMap((g) => g.items.map((i) => i.id));
  updateMobileBulkBarUI();

  const totalItems = state.libVisibleItemIds.length;
  libSummaryLineEl.textContent = `共 ${groups.length} 支影片 · ${totalItems} 筆收藏（${
    state.libSelectMode ? '勾選核取方塊，或點影片下方全選整支片' : '點單字列展開原句與 AI 例句'
  }${state.libMaskMeaning ? ' · 遮釋義速刷中' : ''}）`;

  if (groups.length === 0) {
    libVideoListEl.innerHTML =
      '<div class="empty-card"><h3>尚無筆記紀錄</h3><p>同步你在 Mac 存的 Netflix／YouTube 筆記，或去「看片」長按單字秒存。</p></div>';
    return;
  }

  libVideoListEl.innerHTML = groups
    .map((g) => {
      const isNf = g.platform === 'netflix';
      const safePos = Math.max(0, Math.floor(Number(g.lastPositionSec) || 0));
      const collapsed = state.collapsedVideos.has(g.key) || g.items.length === 0;
      const itemsHtml = g.items.map((it) => renderMobileSavedItem(it)).join('');
      const allVidSelected =
        state.libSelectMode &&
        g.items.length > 0 &&
        g.items.every((i) => state.selectedItems.has(i.id));
      const vidTitle = g.title || g.videoId;

      return `
        <article class="video-card ${collapsed ? 'collapsed' : ''}" data-vkey="${escapeHtml(g.key)}">
          <div class="video-head">
            <button type="button" class="video-head-toggle" data-act="toggle-vcard" data-vkey="${escapeHtml(g.key)}" aria-expanded="${collapsed ? 'false' : 'true'}">
              <span class="video-head-top">
                <span class="plat-pill ${isNf ? 'nf' : 'yt'}">${isNf ? 'Netflix' : 'YouTube'}</span>
                <span class="pill">${escapeHtml(getLangDisplayName(g.lang))}</span>
                <span class="video-title">${escapeHtml(vidTitle)}</span>
              </span>
              <span class="video-meta-row">
                <span>${escapeHtml(formatDurationZh(g.totalSec || 0))} · ${g.wordCount} 單字 · ${g.sentenceCount} 句型${g.grammarCount > 0 ? ` · ${g.grammarCount} 文法` : ''}</span>
              </span>
            </button>
            <div class="video-head-actions">
              ${
                state.libSelectMode && g.items.length > 0
                  ? `<button type="button" class="mini-btn" data-act="toggle-video-select" data-vkey="${escapeHtml(g.key)}" aria-pressed="${allVidSelected ? 'true' : 'false'}">${allVidSelected ? '<span aria-hidden="true">☑</span> 取消這片' : `<span aria-hidden="true">☐</span> 全選這片 (${g.items.length})`}</button>`
                  : ''
              }
              ${
                g.items.length > 0
                  ? `<button type="button" class="mini-btn" data-act="review-vid" data-vkey="${escapeHtml(g.key)}" aria-label="複習《${escapeHtml(vidTitle)}》的收藏">複習這支片</button>`
                  : ''
              }
              ${
                !isNf && g.videoId
                  ? `<button type="button" class="mini-btn" data-act="open-yt-watch" data-vid="${escapeHtml(g.videoId)}" data-sec="${safePos}" aria-label="播放《${escapeHtml(vidTitle)}》">播片</button>`
                  : ''
              }
            </div>
          </div>
          <div class="video-body">${itemsHtml}</div>
        </article>
      `;
    })
    .join('');
}

// --- TAB 4: STATS ---
function renderDailySvg(series, { isCustomRange = false } = {}) {
  if (!series || series.length === 0) {
    return '<div style="padding:24px 0;color:var(--muted);font-size:13px;text-align:center">尚無每日紀錄</div>';
  }
  const mins = series.map((d) => Math.round((d.seconds / 60) * 10) / 10);
  const rawMax = Math.max(...mins, 0);
  const maxMin = Math.max(10, Math.ceil(rawMax / 10) * 10);
  const avgMin = mins.reduce((s, v) => s + v, 0) / Math.max(1, series.length);
  const avgPct = avgMin > 0 ? Math.min(96, Math.max(4, (avgMin / maxMin) * 100)) : 0;
  const maxIdx = rawMax > 0 ? mins.indexOf(rawMax) : -1;
  const len = series.length;
  const tickStep = len <= 7 ? 1 : len <= 16 ? 2 : len <= 35 ? 5 : len <= 65 ? 10 : 15;
  const densityCls = len <= 7 ? 'is-d7' : len <= 16 ? 'is-d14' : 'is-d30';

  const barsHtml = series
    .map((d, i) => {
      const m = mins[i];
      const hasVal = m > 0;
      const pct = hasVal ? Math.max(4, (m / maxMin) * 100) : 0;
      const isPeak = hasVal && i === maxIdx;
      const barCls = !hasVal ? 'is-empty' : isPeak ? 'is-peak' : 'is-active';
      const valText = m >= 1 ? String(Math.round(m)) : hasVal ? '<1' : '';
      const valHtml =
        valText && len <= 16
          ? `<span class="st-bar-val">${escapeHtml(valText)}</span>`
          : '';
      const tipLabel = `${d.isToday ? '今天' : d.shortLabel} · ${formatDurationZh(d.seconds)}`;
      return `
        <div class="st-col${d.isToday ? ' is-today-col' : ''}" tabindex="0" aria-label="${escapeHtml(tipLabel)}">
          <div class="st-tooltip" aria-hidden="true">${escapeHtml(tipLabel)}</div>
          <div class="st-bar-slot">
            <div class="st-bar ${barCls}" style="height:${hasVal ? pct.toFixed(1) + '%' : '3px'}">${valHtml}</div>
          </div>
        </div>
      `;
    })
    .join('');

  const xAxisHtml = series
    .map((d, i) => {
      const show = (len - 1 - i) % tickStep === 0;
      const text = show ? (d.isToday ? '今天' : d.shortLabel) : '';
      return `<span class="st-xlabel${d.isToday && show ? ' is-today' : ''}">${escapeHtml(text)}</span>`;
    })
    .join('');

  const avgLineHtml =
    avgMin >= 0.5
      ? `<div class="st-avg-line" style="bottom:${avgPct.toFixed(1)}%" aria-hidden="true"></div>`
      : '';

  const totalSec = series.reduce((acc, d) => acc + (d.seconds || 0), 0);
  const activeDays = series.filter((d) => (d.seconds || 0) > 0).length;
  const bestDay = series.reduce((best, d) => ((d.seconds || 0) > (best?.seconds || 0) ? d : best), null);
  const periodLabel = isCustomRange
    ? `${series[0].shortLabel} 至 ${series[len - 1].shortLabel}`
    : `近 ${len} 天`;
  const summary =
    totalSec > 0
      ? `${periodLabel}共學習 ${formatDurationZh(totalSec)}，有 ${activeDays} 個活躍日，最高為 ${bestDay.shortLabel}（${formatDurationZh(bestDay.seconds)}）。`
      : `${periodLabel}尚無學習計時紀錄。`;

  return `
    <div class="st-chart st-daily ${densityCls}" role="img" aria-label="${escapeHtml(summary)}">
      <div class="st-plot">
        <div class="st-grid" aria-hidden="true">
          <div class="st-grid-row" style="top:0%"><span class="st-grid-line"></span><span class="st-grid-label">${maxMin} 分</span></div>
          <div class="st-grid-row" style="top:50%"><span class="st-grid-line"></span><span class="st-grid-label">${Math.round(maxMin / 2)} 分</span></div>
          <div class="st-grid-row is-base" style="top:100%"><span class="st-grid-line"></span><span class="st-grid-label">0</span></div>
        </div>
        ${avgLineHtml}
        <div class="st-bars">${barsHtml}</div>
      </div>
      <div class="st-xaxis" aria-hidden="true">${xAxisHtml}</div>
    </div>
    <p class="sr-only">${escapeHtml(summary)}</p>
  `;
}

function renderHourlySvg(hourly, peakHour) {
  const mins = hourly.map((h) => Math.round((h.seconds / 60) * 10) / 10);
  const rawMax = Math.max(...mins, 0);
  const maxMin = Math.max(5, Math.ceil(rawMax / 5) * 5);
  const activeMins = mins.filter((v) => v > 0);
  const avgMin = activeMins.length > 0 ? activeMins.reduce((s, v) => s + v, 0) / activeMins.length : 0;
  const avgPct = avgMin > 0 ? Math.min(96, Math.max(4, (avgMin / maxMin) * 100)) : 0;

  const barsHtml = hourly
    .map((h, i) => {
      const m = mins[i];
      const hasVal = m > 0;
      const pct = hasVal ? Math.max(4, (m / maxMin) * 100) : 0;
      const isPeak = hasVal && peakHour === h.hour;
      const barCls = !hasVal ? 'is-empty' : isPeak ? 'is-peak' : 'is-active';
      const valHtml =
        m >= 1 && (isPeak || m >= rawMax * 0.25)
          ? `<span class="st-bar-val">${Math.round(m)}</span>`
          : '';
      const tipLabel = `${String(h.hour).padStart(2, '0')}:00 · ${formatDurationZh(h.seconds)}`;
      return `
        <div class="st-col" tabindex="0" aria-label="${escapeHtml(tipLabel)}">
          <div class="st-tooltip" aria-hidden="true">${escapeHtml(tipLabel)}</div>
          <div class="st-bar-slot">
            <div class="st-bar ${barCls}" style="height:${hasVal ? pct.toFixed(1) + '%' : '3px'}">${valHtml}</div>
          </div>
        </div>
      `;
    })
    .join('');

  const xAxisHtml = hourly
    .map((h, i) => {
      const show = i % 6 === 0 || i === 23;
      const text = show ? `${String(h.hour).padStart(2, '0')}時` : '';
      return `<span class="st-xlabel${peakHour === h.hour && h.seconds > 0 && show ? ' is-today' : ''}">${escapeHtml(text)}</span>`;
    })
    .join('');

  const avgLineHtml =
    avgMin >= 0.5
      ? `<div class="st-avg-line" style="bottom:${avgPct.toFixed(1)}%" aria-hidden="true"></div>`
      : '';

  const totalH = hourly.reduce((acc, h) => acc + (h.seconds || 0), 0);
  const peakItem = peakHour >= 0 ? hourly[peakHour] : null;
  const summary =
    totalH > 0 && peakItem && peakItem.seconds > 0
      ? `24 小時學習時段分布，最常學習時段為 ${peakItem.label}（累積 ${formatDurationZh(peakItem.seconds)}）。`
      : '24 小時學習時段分布目前尚無紀錄。';

  return `
    <div class="st-chart st-hourly is-d24" role="img" aria-label="${escapeHtml(summary)}">
      <div class="st-plot">
        <div class="st-grid" aria-hidden="true">
          <div class="st-grid-row" style="top:0%"><span class="st-grid-line"></span><span class="st-grid-label">${maxMin} 分</span></div>
          <div class="st-grid-row" style="top:50%"><span class="st-grid-line"></span><span class="st-grid-label">${Math.round(maxMin / 2)} 分</span></div>
          <div class="st-grid-row is-base" style="top:100%"><span class="st-grid-line"></span><span class="st-grid-label">0</span></div>
        </div>
        ${avgLineHtml}
        <div class="st-bars">${barsHtml}</div>
      </div>
      <div class="st-xaxis" aria-hidden="true">${xAxisHtml}</div>
    </div>
    <p class="sr-only">${escapeHtml(summary)}</p>
  `;
}

function checkMobileLevelUps(byLang) {
  let seen = {};
  let hasPrior = false;
  try {
    const raw = localStorage.getItem(RPG_SEEN_LEVELS_KEY);
    if (raw) {
      seen = JSON.parse(raw) || {};
      hasPrior = true;
    }
  } catch {
    seen = {};
  }
  let celebrated = null;
  const nextSeen = { ...seen };
  for (const item of byLang) {
    const prof = computeLanguageRpgProfile(item.seconds);
    const prevLv = Number(seen[item.lang] || 0);
    if (hasPrior && prevLv > 0 && prof.level > prevLv && !celebrated) {
      const prevTier = JOB_TIERS.reduce((acc, j) => (prevLv >= j.minLevel ? j.tier : acc), 0);
      celebrated = {
        langLabel: item.label,
        prevLevel: prevLv,
        newLevel: prof.level,
        job: prof.job,
        jobAdvanced: prof.job.tier > prevTier,
      };
    }
    nextSeen[item.lang] = prof.level;
  }
  try {
    localStorage.setItem(RPG_SEEN_LEVELS_KEY, JSON.stringify(nextSeen));
  } catch {}
  if (celebrated) showLevelUpCelebration(celebrated);
}

function ensureCustomStatsRangeDefaults() {
  const todayKey = toLocalDateKey(Date.now());
  if (!state.statsCustomEnd) {
    state.statsCustomEnd = todayKey;
  }
  if (!state.statsCustomStart) {
    const startObj = new Date();
    startObj.setHours(12, 0, 0, 0);
    startObj.setDate(startObj.getDate() - 13);
    state.statsCustomStart = toLocalDateKey(startObj.getTime());
  }
}

function renderMobileFitnessRing(a) {
  if (!statsFitnessRingEl) return;
  const goalLang = state.statsLang || 'all';
  const goalMin = getDailyGoalMinutes(state.store, goalLang);
  const goalSec = goalMin * 60;
  const watchRatio = Math.min(1, (a.todaySec || 0) / goalSec);
  const watchPct = Math.round(watchRatio * 100);
  const outerCirc = 251.2;
  const outerOffset = (outerCirc * (1 - (a.todaySec > 0 ? Math.max(0.06, watchRatio) : 0))).toFixed(1);

  const totalSaved = state.store.items.length;
  const dueCount = getDueReviewItems(state.store).length;
  const reviewRatio = totalSaved > 0 ? Math.max(0, Math.min(1, (totalSaved - dueCount) / totalSaved)) : 0;
  const reviewPct = Math.round(reviewRatio * 100);
  const innerCirc = 163.3;
  const innerOffset = (innerCirc * (1 - (totalSaved > 0 ? Math.max(0.06, reviewRatio) : 0))).toFixed(1);

  const labelPrefix = goalLang !== 'all' ? `${getLangDisplayName(goalLang)}今日目標` : '今日沉浸目標';

  let editorHtml = '';
  if (state.statsGoalEditing) {
    const knownLangs = ['all', ...(a.byLang || []).map((b) => b.lang)];
    if (!knownLangs.includes(state.statsGoalEditLang)) {
      state.statsGoalEditLang = knownLangs.includes(goalLang) ? goalLang : 'all';
    }
    const editLang = state.statsGoalEditLang;
    const editMin = getDailyGoalMinutes(state.store, editLang);
    const hasLangCustom =
      editLang !== 'all' && Boolean(state.store.dailyGoals?.[editLang]?.minutes);
    const editLangLabel = editLang === 'all' ? '全部語言預設' : getLangDisplayName(editLang);
    const presets = [15, 30, 45, 60, 90];

    const langPillsHtml =
      knownLangs.length > 1
        ? `<div class="goal-lang-pills" role="group" aria-label="選擇要調整目標的語言">
            ${knownLangs
              .map((l) => {
                const isAct = l === editLang;
                const lName = l === 'all' ? '全部' : getLangDisplayName(l);
                const lMin = getDailyGoalMinutes(state.store, l);
                return `<button type="button" class="goal-chip${isAct ? ' active' : ''}" data-act="pick-goal-lang" data-goal-lang="${escapeHtml(l)}" aria-pressed="${isAct ? 'true' : 'false'}">${escapeHtml(lName)} · ${lMin}分</button>`;
              })
              .join('')}
          </div>`
        : '';

    editorHtml = `
      <div class="goal-editor">
        <div class="goal-editor-head">
          <span>設定「${escapeHtml(editLangLabel)}」每日目標${editLang !== 'all' && !hasLangCustom ? '（目前沿用預設）' : ''}</span>
        </div>
        ${langPillsHtml}
        <div class="goal-preset-row">
          ${presets
            .map(
              (m) =>
                `<button type="button" class="goal-chip${editMin === m ? ' active' : ''}" data-act="pick-goal-min" data-goal-min="${m}" aria-pressed="${editMin === m ? 'true' : 'false'}">${m} 分</button>`
            )
            .join('')}
        </div>
        <div class="goal-custom-row">
          <input type="number" class="goal-custom-input" data-goal-input min="1" max="480" step="5" value="${editMin}" aria-label="自訂每日目標分鐘數" />
          <span class="goal-unit">分鐘 / 天</span>
          <button type="button" class="goal-apply-btn" data-act="apply-custom-goal">套用</button>
        </div>
      </div>
    `;
  }

  statsFitnessRingEl.innerHTML = `
    <div class="ring-main-row">
      <svg class="ring-svg" viewBox="0 0 100 100" role="img" aria-label="${escapeHtml(labelPrefix)} ${watchPct}%，複習完成度 ${reviewPct}%">
        <circle cx="50" cy="50" r="40" class="ring-track" stroke-width="11" />
        <circle cx="50" cy="50" r="40" class="ring-outer" stroke-width="11" stroke-dasharray="${outerCirc}" stroke-dashoffset="${outerOffset}" />
        <circle cx="50" cy="50" r="26" class="ring-track" stroke-width="10" />
        <circle cx="50" cy="50" r="26" class="ring-inner" stroke-width="10" stroke-dasharray="${innerCirc}" stroke-dashoffset="${innerOffset}" />
      </svg>
      <div class="ring-info">
        <div class="ring-label-row">
          <div class="ring-label">${escapeHtml(labelPrefix)}（${goalMin} 分）</div>
          <button type="button" class="ring-goal-btn" data-act="toggle-goal-editor" aria-expanded="${state.statsGoalEditing ? 'true' : 'false'}">${state.statsGoalEditing ? '收合' : '調整目標'}</button>
        </div>
        <div class="ring-val">${escapeHtml(formatDurationZh(a.todaySec || 0))}</div>
        <div class="ring-sub">看片 ${watchPct}% · 待複習 ${dueCount} 張</div>
      </div>
    </div>
    ${editorHtml}
  `;
}

function renderMobileRpgGuild(a) {
  renderMobileFitnessRing(a);
  if (!rpgCardsGridEl) return;
  const list = a.byLang || [];
  if (list.length === 0) {
    rpgCardsGridEl.innerHTML =
      '<div class="rpg-char-card" style="padding:18px 20px"><p style="color:var(--muted);font-size:13px">開始看外語影片後，這裡會出現你的語言等級獎章（看 15 分鐘就升 Lv.2）。</p></div>';
    return;
  }

  checkMobileLevelUps(list);

  const visibleList =
    state.statsLang !== 'all'
      ? list.filter((item) => item.lang === state.statsLang)
      : list;
  const renderList = visibleList.length > 0 ? visibleList : list;
  rpgCardsGridEl.classList.toggle('single-focus', state.statsLang !== 'all' && renderList.length === 1);

  rpgCardsGridEl.innerHTML = renderList
    .map((item, idx) => {
      const rpg = computeLanguageRpgProfile(item.seconds);
      const isSelected = state.statsLang === item.lang;
      const mono = String(item.lang || '??').slice(0, 2).toUpperCase();
      const customGoalMin = state.store.dailyGoals?.[item.lang]?.minutes || 0;
      const nextLv = rpg.isMaxLevel
        ? '已登頂滿等'
        : `差 ${formatDurationZh(rpg.secToNextLevel)} 升 Lv.${rpg.level + 1}`;

      return `
        <div class="rpg-char-card${isSelected ? ' active' : ''}">
          <button type="button" class="rpg-card-hit" data-rpg-lang="${escapeHtml(item.lang)}" aria-pressed="${isSelected ? 'true' : 'false'}" title="${isSelected ? '點此回到全部語言' : '點此篩選此語言統計'}">
            <div class="rpg-card-top">
              <div class="rpg-char-id">
                <div class="award-medal c${idx % 5}" aria-hidden="true">${escapeHtml(mono)}</div>
                <div class="rpg-char-meta">
                  <div class="rpg-char-lang">${escapeHtml(item.label)}</div>
                  <div class="rpg-char-sub">${escapeHtml(rpg.job.rankLabel)} · ${escapeHtml(formatDurationZh(item.seconds))}</div>
                </div>
              </div>
              <div class="rpg-level-badge">
                <span class="rpg-lv-prefix">Lv.</span>
                <span class="rpg-lv-num">${rpg.level}</span>
              </div>
            </div>

            <div
              class="maple-exp-bar"
              role="progressbar"
              aria-label="${escapeHtml(item.label)}經驗值進度 ${rpg.progressPct.toFixed(0)}%"
              aria-valuenow="${Math.round(rpg.progressPct)}"
              aria-valuemin="0"
              aria-valuemax="100"
            >
              <div class="maple-exp-fill c${idx % 5}" style="width:${rpg.isMaxLevel ? 100 : Math.max(4, rpg.progressPct)}%"></div>
            </div>

            <div class="rpg-card-foot">
              <span>佔比 ${item.pct}%${customGoalMin ? ` · 日標 ${customGoalMin} 分` : ''}</span>
              <span class="rpg-foot-next">${escapeHtml(nextLv)}</span>
            </div>
          </button>
          <button type="button" class="rpg-purge-btn" data-purge-lang="${escapeHtml(item.lang)}" aria-label="清除${escapeHtml(item.label)}的計時紀錄" title="清除此語言的計時紀錄（保留已收藏筆記）"><span aria-hidden="true">×</span></button>
        </div>
      `;
    })
    .join('');
}

function renderStatsView() {
  const isCustom = state.statsDays === 'custom';
  if (isCustom) ensureCustomStatsRangeDefaults();

  const analyticsOpts = isCustom
    ? {
        langFilter: state.statsLang,
        startDate: state.statsCustomStart,
        endDate: state.statsCustomEnd,
      }
    : {
        langFilter: state.statsLang,
        daysCount: state.statsDays,
      };

  let a = computeStudyAnalytics(state.store, analyticsOpts);
  if (state.statsLang !== 'all' && !a.byLang.some((b) => b.lang === state.statsLang)) {
    state.statsLang = 'all';
    a = computeStudyAnalytics(state.store, { ...analyticsOpts, langFilter: 'all' });
  }

  renderMobileRpgGuild(a);

  const isFiltered = state.statsLang !== 'all';
  const filterTitle = isFiltered ? getLangDisplayName(state.statsLang) : '';
  const series = a.dailySeries || [];
  const rangeSec = a.rangeTotalSec ?? series.reduce((acc, d) => acc + (d.seconds || 0), 0);
  const rangeLabel =
    isCustom && series.length > 0
      ? `${series[0].shortLabel} – ${series[series.length - 1].shortLabel} `
      : `近 ${state.statsDays} 天`;
  const activeCount = isCustom ? a.rangeActiveDays : a.activeDaysCount;

  if (statsSummarySubEl) {
    const prefix = isFiltered ? `${filterTitle} · ` : '';
    statsSummarySubEl.textContent = `${prefix}${rangeLabel}累積 ${formatDurationZh(rangeSec)} · 共 ${activeCount} 個活躍日`;
  }
  if (statsResetLangBtnEl) {
    statsResetLangBtnEl.hidden = !isFiltered;
  }
  if (kpiStreakEl) {
    kpiStreakEl.textContent = String(a.streakDays || 0);
  }

  const isDaily = state.statsChartMode !== 'hourly';
  if (statsDaysGroupEl) {
    statsDaysGroupEl.hidden = !isDaily;
    statsDaysGroupEl.querySelectorAll('button[data-days]').forEach((b) => {
      const isAct = isCustom ? b.dataset.days === 'custom' : Number(b.dataset.days) === state.statsDays;
      b.classList.toggle('active', isAct);
      b.setAttribute('aria-pressed', isAct ? 'true' : 'false');
    });
  }
  if (statsCustomRangeBarEl) {
    statsCustomRangeBarEl.hidden = !(isDaily && isCustom);
    if (isDaily && isCustom) {
      const todayKey = toLocalDateKey(Date.now());
      if (statsStartDateEl) {
        statsStartDateEl.max = todayKey;
        if (statsStartDateEl.value !== a.rangeStartKey) statsStartDateEl.value = a.rangeStartKey || state.statsCustomStart;
      }
      if (statsEndDateEl) {
        statsEndDateEl.max = todayKey;
        if (statsEndDateEl.value !== a.rangeEndKey) statsEndDateEl.value = a.rangeEndKey || state.statsCustomEnd;
      }
    }
  }
  if (statsChartModeGroupEl) {
    statsChartModeGroupEl.querySelectorAll('button[data-chart]').forEach((b) => {
      const isAct = b.dataset.chart === (isDaily ? 'daily' : 'hourly');
      b.classList.toggle('active', isAct);
      b.setAttribute('aria-pressed', isAct ? 'true' : 'false');
    });
  }

  if (isDaily) {
    if (statsChartTitleEl) {
      statsChartTitleEl.textContent = isFiltered
        ? `${rangeLabel}學習趨勢（${filterTitle}）`
        : `${rangeLabel}學習趨勢`;
    }
    if (statsChartHintEl) {
      const rangeAvgSec = Math.round(rangeSec / Math.max(1, series.length));
      statsChartHintEl.innerHTML = `<span class="chart-avg-dot" aria-hidden="true"></span>日均 ${escapeHtml(formatDurationZh(rangeAvgSec))}${
        isCustom ? ` · 共 ${series.length} 天` : ''
      }`;
    }
    if (statsMainChartEl) {
      statsMainChartEl.innerHTML = renderDailySvg(series, { isCustomRange: a.isCustomRange });
    }
  } else {
    if (statsChartTitleEl) {
      statsChartTitleEl.textContent = isFiltered
        ? `24 小時學習節奏（${filterTitle}）`
        : '24 小時學習節奏';
    }
    if (statsChartHintEl) {
      const activeHours = (a.hourlySeries || []).filter((h) => (h.seconds || 0) > 0);
      const avgHourSec =
        activeHours.length > 0
          ? Math.round(activeHours.reduce((s, h) => s + h.seconds, 0) / activeHours.length)
          : 0;
      const peakStr =
        a.peakHour >= 0
          ? `黃金時段 ${String(a.peakHour).padStart(2, '0')}:00 – ${String((a.peakHour + 1) % 24).padStart(2, '0')}:00`
          : '全時段累積分布';
      statsChartHintEl.innerHTML =
        avgHourSec > 0
          ? `${escapeHtml(peakStr)} · <span class="chart-avg-dot" aria-hidden="true"></span>活躍時段均 ${escapeHtml(formatDurationZh(avgHourSec))}`
          : escapeHtml(peakStr);
    }
    if (statsMainChartEl) {
      statsMainChartEl.innerHTML = renderHourlySvg(a.hourlySeries, a.peakHour);
    }
  }

  const allSessions = a.recentSessions || [];
  const validSessions = allSessions.filter((s) => (s.seconds || 0) >= 10);
  const hiddenFragCount = allSessions.length - validSessions.length;
  const shownSessions = (statsShowFragments || validSessions.length === 0 ? allSessions : validSessions).slice(0, 30);

  if (statsSessionsCaptionEl) {
    statsSessionsCaptionEl.textContent =
      shownSessions.length > 0 ? `近期觀看（${shownSessions.length}）` : '近期觀看';
  }
  if (statsToggleFragmentsBtnEl) {
    statsToggleFragmentsBtnEl.hidden = hiddenFragCount === 0 || validSessions.length === 0;
    statsToggleFragmentsBtnEl.textContent = statsShowFragments ? '隱藏碎片' : `含 10 秒以下 (${hiddenFragCount})`;
  }

  statsSessionsWrapEl.innerHTML =
    shownSessions.length === 0
      ? '<div style="padding:18px;color:var(--muted);font-size:13.5px">尚無觀看明細</div>'
      : shownSessions
          .map((s) => {
            const dt = formatShortDateTime(s.startedAt || s.updatedAt);
            const title = s.title || s.videoId || '未命名影片';
            const isNf = s.platform === 'netflix';
            const delBtn = s.id
              ? `<button type="button" class="mini-btn session-del-btn" data-del-session="${escapeHtml(s.id)}" aria-label="刪除 ${escapeHtml(dt)} ${escapeHtml(title)} 的計時紀錄"><span aria-hidden="true">×</span></button>`
              : '';
            return `
              <div class="session-inset-row">
                <div class="session-inset-left">
                  <span class="plat-pill ${isNf ? 'nf' : 'yt'}">${isNf ? 'Netflix' : 'YouTube'}</span>
                  <div class="session-inset-meta">
                    <span class="session-inset-title">${escapeHtml(title)}</span>
                    <span class="session-inset-sub">${escapeHtml(dt)} · ${escapeHtml(getLangDisplayName(s.lang))}</span>
                  </div>
                </div>
                <div class="session-inset-right">
                  <span class="session-inset-dur">${escapeHtml(formatDurationZh(s.seconds))}</span>
                  ${delBtn}
                </div>
              </div>
            `;
          })
          .join('');
}

// --- TAB 5: SETTINGS ---
function syncNotifyFieldVisibility() {
  const ch = cfgNotifyChannelEl.value;
  groupNtfyEl.hidden = ch !== 'ntfy';
  groupDiscordEl.hidden = ch !== 'discord';
  groupTelegramEl.hidden = ch !== 'telegram';
}

function updateSettingsStatusBadges() {
  const hasSync = Boolean(state.config.gistToken || state.config.serverUrl);
  if (cfgSyncStatusBadgeEl) {
    cfgSyncStatusBadgeEl.textContent = hasSync ? '已連線' : '未設定';
    cfgSyncStatusBadgeEl.className = `ios-status-text${hasSync ? ' ok' : ''}`;
  }
  const ch = state.config.notifyChannel || 'ntfy';
  const hasNotify =
    (ch === 'ntfy' && Boolean(state.config.ntfyTopic)) ||
    (ch === 'discord' && Boolean(state.config.discordWebhook)) ||
    (ch === 'telegram' && Boolean(state.config.telegramBotToken && state.config.telegramChatId));
  if (cfgNotifyStatusSubEl) {
    const chLabel = ch === 'discord' ? 'Discord Webhook' : ch === 'telegram' ? 'Telegram Bot' : 'ntfy 手機鎖屏推播';
    cfgNotifyStatusSubEl.textContent = hasNotify && ch === 'ntfy' ? `ntfy · ${state.config.ntfyTopic}` : chLabel;
  }
  if (cfgNotifyStatusBadgeEl) {
    cfgNotifyStatusBadgeEl.textContent = hasNotify ? '開啟' : '未設定';
    cfgNotifyStatusBadgeEl.className = `ios-status-text${hasNotify ? ' ok' : ''}`;
  }
  const prov = state.config.provider === 'groq' ? 'Groq' : 'Gemini';
  const hasAiKey = state.config.provider === 'groq' ? Boolean(state.config.groqApiKey) : Boolean(state.config.apiKey);
  const tgtLabel = cfgTargetLangEl?.options?.[cfgTargetLangEl.selectedIndex]?.textContent || '繁體中文';
  if (cfgAiStatusSubEl) {
    cfgAiStatusSubEl.textContent = hasAiKey
      ? `${prov} · ${tgtLabel}`
      : `尚未設定 ${prov} Key · ${tgtLabel}`;
  }
  if (cfgAiStatusBadgeEl) {
    cfgAiStatusBadgeEl.textContent = hasAiKey ? '已就緒' : '去設定';
    cfgAiStatusBadgeEl.className = `ios-status-text${hasAiKey ? ' ok' : ' warn'}`;
  }
}

function renderSettingsView() {
  cfgGistTokenEl.value = state.config.gistToken || '';
  cfgGistIdEl.value = state.config.gistId || '';
  cfgServerUrlEl.value = state.config.serverUrl || '';
  cfgNotifyChannelEl.value = state.config.notifyChannel || 'ntfy';
  cfgNtfyTopicEl.value = state.config.ntfyTopic || '';
  cfgDiscordWebhookEl.value = state.config.discordWebhook || '';
  cfgTgTokenEl.value = state.config.telegramBotToken || '';
  cfgTgChatIdEl.value = state.config.telegramChatId || '';
  cfgProviderEl.value = state.config.provider || 'gemini';
  cfgGeminiKeyEl.value = state.config.apiKey || '';
  cfgGeminiModelEl.value = state.config.model || DEFAULT_MODEL;
  cfgGroqKeyEl.value = state.config.groqApiKey || '';
  if (cfgGroqModelEl) cfgGroqModelEl.value = state.config.groqModel || DEFAULT_GROQ_MODEL;
  cfgTargetLangEl.value = state.config.targetLang || 'zh-Hant';
  syncLastTextEl.textContent = state.config.lastSyncAt
    ? `上次同步：${formatShortDateTime(state.config.lastSyncAt)}`
    : state.config.gistToken || state.config.serverUrl
      ? '已設定同步來源'
      : '尚未同步';
  syncNotifyFieldVisibility();
  updateSettingsStatusBadges();
}

function collectConfigFromForm() {
  const prevServerUrl = state.config.serverUrl;
  const rawServerUrl = cfgServerUrlEl.value.trim().replace(/\/+$/, '');
  if (rawServerUrl && !isValidServerUrl(rawServerUrl)) {
    showToast('伺服器網址必須以 http:// 或 https:// 開頭，已忽略無效網址');
    state.config.serverUrl = '';
    cfgServerUrlEl.value = '';
  } else {
    state.config.serverUrl = rawServerUrl;
    if (rawServerUrl && hasMixedContentIssue(rawServerUrl)) {
      showToast('提醒：目前為 HTTPS 網頁，無法直接連線 http:// 區網網址（請用 HTTPS 代理或 GitHub Gist）');
    }
  }
  if (state.config.serverUrl !== prevServerUrl) {
    state.serverEngineCache = {};
  }

  state.config.gistToken = cfgGistTokenEl.value.trim();
  state.config.gistId = cfgGistIdEl.value.trim();
  state.config.notifyChannel = cfgNotifyChannelEl.value || 'ntfy';
  state.config.ntfyTopic = cfgNtfyTopicEl.value.trim();
  state.config.discordWebhook = cfgDiscordWebhookEl.value.trim();
  state.config.telegramBotToken = cfgTgTokenEl.value.trim();
  state.config.telegramChatId = cfgTgChatIdEl.value.trim();
  state.config.provider = cfgProviderEl.value === 'groq' ? 'groq' : 'gemini';
  state.config.apiKey = cfgGeminiKeyEl.value.trim();
  state.config.model = cfgGeminiModelEl.value.trim() || DEFAULT_MODEL;
  state.config.groqApiKey = cfgGroqKeyEl.value.trim();
  state.config.groqModel = cfgGroqModelEl?.value.trim() || DEFAULT_GROQ_MODEL;
  state.config.targetLang = cfgTargetLangEl.value || 'zh-Hant';
  webAiRouteHealth.clear();
  saveConfig();
  updateSettingsStatusBadges();
}

// --- Event Wiring ---
function bindNavClick(navEl) {
  navEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (btn) switchTab(btn.dataset.tab);
  });
}
bindNavClick(desktopNavEl);
bindNavClick(bottomNavEl);

syncNowBtnEl.addEventListener('click', () => syncNow(false));

// Review events
function clearReviewQuizState() {
  state.quizReqSeq++;
  state.quizLoading = false;
  state.quizError = '';
  state.quizQuestions = [];
  state.quizAnswers = {};
  clearGrammarDrillState();
}

reviewLangSelectEl.addEventListener('change', () => {
  state.reviewLang = reviewLangSelectEl.value || 'all';
  state.reviewVideoKey = '';
  state.reviewIncludeAll = false;
  state.reviewCustomIds = null;
  clearReviewQuizState();
  rebuildReviewQueue(true);
  renderReviewView();
});
reviewVideoSelectEl.addEventListener('change', () => {
  state.reviewVideoKey = reviewVideoSelectEl.value || '';
  state.reviewIncludeAll = Boolean(state.reviewVideoKey);
  state.reviewCustomIds = null;
  clearReviewQuizState();
  rebuildReviewQueue(true);
  renderReviewView();
});
reviewModeGroupEl.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-mode]');
  if (!b) return;
  state.reviewMode = b.dataset.mode;
  state.reviewFlipped = false;
  renderReviewView();
});
reviewModeGroupEl.addEventListener('keydown', (e) => {
  const radios = Array.from(reviewModeGroupEl.querySelectorAll('button[role="radio"]'));
  if (radios.length === 0) return;
  const curIdx = radios.indexOf(document.activeElement);
  if (curIdx === -1) return;
  let nextIdx = curIdx;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (curIdx + 1) % radios.length;
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIdx = (curIdx - 1 + radios.length) % radios.length;
  else if (e.key === 'Home') nextIdx = 0;
  else if (e.key === 'End') nextIdx = radios.length - 1;
  else return;
  e.preventDefault();
  const nextBtn = radios[nextIdx];
  state.reviewMode = nextBtn.dataset.mode;
  state.reviewFlipped = false;
  renderReviewView();
  nextBtn.focus();
});
reviewStageEl.addEventListener('click', (e) => {
  const actEl = e.target.closest('[data-act]');
  if (!actEl) return;
  const act = actEl.dataset.act;
  if (act === 'flip') {
    const card = state.reviewQueue[state.reviewIndex];
    state.reviewFlipped = true;
    renderReviewView({ focusTarget: 'back' });
    if (card) {
      const ans = state.reviewMode === 'cloze'
        ? `${card.text}。${card.meaning || ''}`
        : card.meaning || '已翻面顯示詳解';
      announce(`答案：${ans}`);
    }
  } else if (act === 'cycle-review-ex') {
    const card = state.reviewQueue[state.reviewIndex];
    if (card) {
      state.reviewExampleIdxById[card.id] = (state.reviewExampleIdxById[card.id] || 0) + 1;
      renderReviewView();
    }
  } else if (act === 'regen-review-ex') {
    const card = state.reviewQueue[state.reviewIndex];
    if (card) {
      generateReviewExamplesForCard(card, {
        forceNew: Array.isArray(card.examples) && card.examples.length > 0,
        silent: false,
      });
    }
  } else if (act === 'grade') {
    gradeCard(actEl.dataset.grade);
  } else if (act === 'practice-all') {
    state.reviewCustomIds = null;
    state.reviewIncludeAll = true;
    rebuildReviewQueue(true);
    renderReviewView({ focusTarget: 'front' });
  } else if (act === 'switch-quiz') {
    state.reviewMode = 'quiz';
    renderReviewView();
    generateReviewQuiz();
  } else if (act === 'gen-quiz') {
    generateReviewQuiz();
  } else if (act === 'quiz-ans') {
    const qi = Number(actEl.dataset.qi);
    const ci = Number(actEl.dataset.ci);
    if (!Number.isInteger(qi) || !Number.isInteger(ci) || qi in state.quizAnswers) return;
    state.quizAnswers[qi] = ci;
    const q = state.quizQuestions[qi];
    const gotRight = q && Number(q.correctIndex) === ci;
    renderReviewQuiz({ focusExplainQi: qi });
    announce(`${gotRight ? '答對！' : '答錯。'}${q?.explanation || ''}`);
  } else if (act === 'gen-grammar-drill') {
    generateGrammarDrill();
  } else if (act === 'clear-grammar-focus') {
    clearGrammarDrillState({ keepFocus: false });
    renderGrammarDrill();
  } else if (act === 'pick-drill-cat') {
    clearGrammarDrillState({ keepFocus: false });
    state.grammarDrillFocusCat = actEl.dataset.cat || '';
    renderGrammarDrill();
  } else if (act === 'gram-drill-ans') {
    const qi = Number(actEl.dataset.qi);
    const ci = Number(actEl.dataset.ci);
    if (!Number.isInteger(qi) || !Number.isInteger(ci) || qi in state.grammarDrillAnswers) return;
    state.grammarDrillAnswers[qi] = ci;
    const q = state.grammarDrillQuestions[qi];
    const gotRight = q && Number(q.correctIndex) === ci;
    syncGrammarDrillSrs(q, gotRight);
    renderGrammarDrill({ focusExplainQi: qi });
    announce(`${gotRight ? '答對！' : '答錯。'}${q?.explanation || ''}`);
  } else if (act === 'go-library-grammar') {
    state.libView = 'grammar';
    switchTab('library');
  } else if (act === 'speak') {
    speakText(actEl.dataset.text, actEl.dataset.lang);
  } else if (act === 'go-watch') {
    switchTab('watch');
  } else if (act === 'go-settings') {
    switchTab('settings');
  }
});

// Watch events
ytLoadFormEl.addEventListener('submit', (e) => {
  e.preventDefault();
  const { videoId, startSec } = extractYouTubeTarget(ytUrlInputEl.value);
  loadYouTubeVideo(videoId, startSec);
});
ytPasteBtnEl?.addEventListener('click', async () => {
  try {
    const txt = await navigator.clipboard.readText();
    if (!txt || !txt.trim()) {
      showToast('剪貼簿目前是空的');
      return;
    }
    ytUrlInputEl.value = txt.trim();
    const { videoId, startSec } = extractYouTubeTarget(txt);
    if (videoId) loadYouTubeVideo(videoId, startSec);
    else showToast('已貼上，但沒偵測到 YouTube 連結');
  } catch {
    ytUrlInputEl.focus();
    showToast('請長按上方輸入框按「貼上」');
  }
});
recentVideoChipsEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-vid]');
  if (!btn) return;
  const vid = btn.dataset.vid;
  const savedVid = state.store.videos?.[`youtube::${vid}`];
  const resumeSec = Math.max(0, Math.floor(Number(btn.dataset.sec || savedVid?.lastPositionSec || 0)));
  ytUrlInputEl.value = `https://www.youtube.com/watch?v=${vid}`;
  loadYouTubeVideo(vid, resumeSec);
});
function extractWatchPhraseFromRange(wordEls, startIdx, endIdx) {
  const lo = Math.min(startIdx, endIdx);
  const hi = Math.max(startIdx, endIdx);
  const firstEl = wordEls[lo];
  const lastEl = wordEls[hi];
  if (!watchOrigLineEl || !firstEl || !lastEl) return '';
  let collecting = false;
  let out = '';
  for (const node of watchOrigLineEl.childNodes) {
    if (node === firstEl) collecting = true;
    if (collecting) out += node.textContent || '';
    if (node === lastEl) break;
  }
  return out.replace(/\s+/g, ' ').trim();
}

function clearWatchPhraseSelection(exitMode = true) {
  if (exitMode) state.watchPhraseMode = false;
  state.watchPhraseStartIdx = -1;
  state.watchPhraseSelection = null;
  btnPhraseModeEl?.classList.toggle('active', state.watchPhraseMode);
  btnPhraseModeEl?.setAttribute('aria-pressed', state.watchPhraseMode ? 'true' : 'false');
  watchOrigLineEl.querySelectorAll('.sl-word.is-range').forEach((el) => el.classList.remove('is-range'));
  if (!watchPhraseBarEl) return;
  if (state.watchPhraseMode) {
    watchPhraseBarEl.hidden = false;
    watchPhraseTextEl.textContent = '點片語的第 1 個字…';
    watchPhraseSaveBtnEl.hidden = true;
    watchPhraseLookupBtnEl.hidden = true;
  } else {
    watchPhraseBarEl.hidden = true;
  }
}

function showWatchPhraseSelection(phrase, cue, wordEls, startIdx, endIdx) {
  const lo = Math.min(startIdx, endIdx);
  const hi = Math.max(startIdx, endIdx);
  wordEls.forEach((el, idx) => el.classList.toggle('is-range', idx >= lo && idx <= hi));
  state.watchPhraseSelection = { phrase, cue };
  if (watchPhraseBarEl) {
    watchPhraseBarEl.hidden = false;
    watchPhraseTextEl.textContent = `「${phrase}」`;
    watchPhraseSaveBtnEl.hidden = false;
    watchPhraseLookupBtnEl.hidden = false;
  }
}

let watchLongPressTimer = null;
let watchLongPressStart = null;
let watchLongPressSuppressUntil = 0;

function cancelWatchLongPress() {
  if (watchLongPressTimer) {
    clearTimeout(watchLongPressTimer);
    watchLongPressTimer = null;
  }
  watchLongPressStart = null;
}

btnPhraseModeEl?.addEventListener('click', () => {
  if (state.watchPhraseMode || state.watchPhraseSelection) {
    clearWatchPhraseSelection(true);
    return;
  }
  const cue = getActiveOrVisibleWatchCue();
  if (!cue) {
    showToast('目前尚無可框選的字幕句');
    return;
  }
  state.watchPhraseMode = true;
  clearWatchPhraseSelection(false);
});

watchPhraseCancelBtnEl?.addEventListener('click', () => {
  clearWatchPhraseSelection(true);
});

watchPhraseSaveBtnEl?.addEventListener('click', () => {
  const sel = state.watchPhraseSelection;
  if (!sel) return;
  clearWatchPhraseSelection(true);
  quickSaveWatchWord(sel.phrase, sel.cue);
});

watchPhraseLookupBtnEl?.addEventListener('click', () => {
  const sel = state.watchPhraseSelection;
  if (!sel) return;
  clearWatchPhraseSelection(true);
  openAiSheet({ mode: 'word', word: sel.phrase, cue: sel.cue });
});

// Mouse drag-select phrase across .sl-word spans (desktop / iPad trackpad)
watchOrigLineEl.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch' || e.button !== 0 || e.shiftKey) return;
  const startWordEl = e.target.closest('.sl-word');
  const cue = getActiveOrVisibleWatchCue();
  if (!startWordEl || !cue) return;
  const wordEls = Array.from(watchOrigLineEl.querySelectorAll('.sl-word'));
  const startIdx = wordEls.indexOf(startWordEl);
  if (startIdx === -1) return;

  let endIdx = startIdx;
  let draggedMulti = false;

  const onMove = (ev) => {
    const hit = document.elementFromPoint(ev.clientX, ev.clientY);
    const wEl = hit?.closest?.('.sl-word');
    if (!wEl || !watchOrigLineEl.contains(wEl)) return;
    const idx = wordEls.indexOf(wEl);
    if (idx === -1 || idx === endIdx) return;
    endIdx = idx;
    if (!draggedMulti && endIdx !== startIdx) draggedMulti = true;
    if (draggedMulti) {
      ev.preventDefault();
      const lo = Math.min(startIdx, endIdx);
      const hi = Math.max(startIdx, endIdx);
      wordEls.forEach((el, i) => el.classList.toggle('is-range', i >= lo && i <= hi));
    }
  };

  const onUp = () => {
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('pointercancel', onUp, true);
    if (draggedMulti && endIdx !== startIdx) {
      watchLongPressSuppressUntil = Date.now() + 300;
      const phrase = extractWatchPhraseFromRange(wordEls, startIdx, endIdx);
      if (phrase) showWatchPhraseSelection(phrase, cue, wordEls, startIdx, endIdx);
    }
  };

  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('pointercancel', onUp, true);
});

watchOrigLineEl.addEventListener(
  'touchstart',
  (e) => {
    if (state.watchPhraseMode) return;
    if (e.touches.length !== 1) return cancelWatchLongPress();
    const wEl = e.target.closest('.sl-word');
    if (!wEl) return cancelWatchLongPress();
    const touch = e.touches[0];
    watchLongPressStart = { x: touch.clientX, y: touch.clientY };
    const word = wEl.dataset.word || wEl.textContent;
    watchLongPressTimer = setTimeout(() => {
      watchLongPressTimer = null;
      watchLongPressSuppressUntil = Date.now() + 500;
      try {
        navigator.vibrate?.(18);
      } catch {
        // ignore
      }
      const cue = getActiveOrVisibleWatchCue();
      if (cue) quickSaveWatchWord(word, cue);
    }, 420);
  },
  { passive: true }
);

watchOrigLineEl.addEventListener(
  'touchmove',
  (e) => {
    if (!watchLongPressTimer || !watchLongPressStart || e.touches.length !== 1) return;
    const t = e.touches[0];
    if (Math.hypot(t.clientX - watchLongPressStart.x, t.clientY - watchLongPressStart.y) > 10) {
      cancelWatchLongPress();
    }
  },
  { passive: true }
);

watchOrigLineEl.addEventListener('touchend', cancelWatchLongPress, { passive: true });
watchOrigLineEl.addEventListener('touchcancel', cancelWatchLongPress, { passive: true });

watchOrigLineEl.addEventListener('mousedown', (e) => {
  if (!e.shiftKey && e.button !== 2 && !e.ctrlKey) return;
  if (!e.target.closest('.sl-word')) return;
  e.preventDefault();
  try {
    window.getSelection()?.removeAllRanges?.();
  } catch {
    // ignore
  }
});

watchOrigLineEl.addEventListener('selectstart', (e) => {
  if (e.target.closest?.('.sl-word') || e.target === watchOrigLineEl) {
    e.preventDefault();
  }
});

watchOrigLineEl.addEventListener('contextmenu', (e) => {
  const wEl = e.target.closest('.sl-word');
  if (!wEl) return;
  e.preventDefault();
  e.stopPropagation();
  if (Date.now() < watchLongPressSuppressUntil) return;
  watchLongPressSuppressUntil = Date.now() + 450;
  try {
    window.getSelection()?.removeAllRanges?.();
  } catch {
    // ignore
  }
  const cue = getActiveOrVisibleWatchCue();
  if (cue) quickSaveWatchWord(wEl.dataset.word || wEl.textContent, cue);
});

watchOrigLineEl.addEventListener('click', (e) => {
  if (Date.now() < watchLongPressSuppressUntil) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  if (e.button !== 0 || e.ctrlKey) return;
  const gotoBtn = e.target.closest('[data-watch-goto]');
  if (gotoBtn) {
    switchTab(gotoBtn.dataset.watchGoto);
    return;
  }
  const retryBtn = e.target.closest('[data-watch-retry]');
  if (retryBtn) {
    startWatchAiTranscribe({ autoStarted: false });
    return;
  }
  const wEl = e.target.closest('.sl-word');
  if (!wEl) return;
  const cue = getActiveOrVisibleWatchCue();
  if (!cue) return;
  const word = wEl.dataset.word || wEl.textContent;
  if (state.watchPhraseMode) {
    const wordEls = Array.from(watchOrigLineEl.querySelectorAll('.sl-word'));
    const idx = wordEls.indexOf(wEl);
    if (idx === -1) return;
    if (state.watchPhraseStartIdx === -1 || state.watchPhraseSelection) {
      state.watchPhraseStartIdx = idx;
      state.watchPhraseSelection = null;
      wordEls.forEach((el, i) => el.classList.toggle('is-range', i === idx));
      watchPhraseBarEl.hidden = false;
      watchPhraseTextEl.textContent = `起點「${word}」→ 再點片語最後 1 個字`;
      watchPhraseSaveBtnEl.hidden = true;
      watchPhraseLookupBtnEl.hidden = true;
    } else {
      const phrase = extractWatchPhraseFromRange(wordEls, state.watchPhraseStartIdx, idx);
      if (phrase) {
        showWatchPhraseSelection(phrase, cue, wordEls, state.watchPhraseStartIdx, idx);
      }
    }
    return;
  }
  if (e.shiftKey) {
    quickSaveWatchWord(word, cue);
    return;
  }
  openAiSheet({ mode: 'word', word, cue });
});
document.querySelector('.thumb-controls').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  if (act === 'prev' || act === 'replay' || act === 'next') jumpWatchCue(act);
  else if (act === 'autopause') {
    state.watchAutoPause = !state.watchAutoPause;
    controller.setAutoPause(state.watchAutoPause);
    syncWatchVisibilityUI();
    showToast(state.watchAutoPause ? '句末自動暫停：開' : '句末自動暫停：關');
  } else if (act === 'save-cue') {
    const cue = getActiveOrVisibleWatchCue();
    if (!cue) return showToast('目前尚無可收藏的字幕句');
    toggleSaveWatchCue(cue);
  } else if (act === 'explain-cue') {
    const cue = getActiveOrVisibleWatchCue();
    if (!cue) return showToast('目前尚無可解析的字幕句');
    openAiSheet({ mode: 'sentence', cue });
  } else if (act === 'hide-all') {
    state.watchHideAll = !state.watchHideAll;
    if (!state.watchHideAll) {
      state.watchHideTrans = false;
      state.watchHideOrig = false;
    }
    syncWatchVisibilityUI();
    showToast(state.watchHideAll ? '已隱藏全部字幕與翻譯' : '已恢復雙語全顯示');
  } else if (act === 'cycle-vis') {
    // Intuitive 3-way mobile touch cycle: 雙語 -> 藏翻譯 -> 藏原文 -> 雙語
    const hidingTrans = !state.watchHideAll && state.watchHideTrans && !state.watchHideOrig;
    const hidingOrig = !state.watchHideAll && state.watchHideOrig && !state.watchHideTrans;
    state.watchHideAll = false;
    if (!hidingTrans && !hidingOrig) {
      state.watchHideTrans = true;
      state.watchHideOrig = false;
      showToast('只藏翻譯・顯示原文');
    } else if (hidingTrans) {
      state.watchHideTrans = false;
      state.watchHideOrig = true;
      showToast('只藏原文・顯示翻譯');
    } else {
      state.watchHideTrans = false;
      state.watchHideOrig = false;
      showToast('已恢復雙語全顯示');
    }
    syncWatchVisibilityUI();
  }
});
watchTrackSelectEl.addEventListener('change', () => {
  const idx = Number(watchTrackSelectEl.value);
  const track = state.watchTracks[idx];
  if (track) fetchTrackFromBackend(track, state.watchSessionToken);
});
watchAiTranscribeBtnEl.addEventListener('click', () => startWatchAiTranscribe());
watchImportSubBtnEl.addEventListener('click', () => {
  watchImportSubInputEl.value = '';
  watchImportSubInputEl.click();
});
watchImportSubInputEl.addEventListener('change', async () => {
  const file = watchImportSubInputEl.files?.[0];
  if (!file) return;
  let text = '';
  try {
    text = await file.text();
  } catch {
    showToast('無法讀取選擇的字幕檔');
    return;
  }
  const normalized = text.replace(/(\d{1,2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
  const sample = normalized.slice(0, 1500);
  const guessedLang = /[\uAC00-\uD7AF]/.test(sample)
    ? 'ko'
    : /[\u3040-\u30FF]/.test(sample)
      ? 'ja'
      : inferTitleSpokenLang(state.watchTitle) || 'en';
  const cues = parseTimedText(normalized, { lang: guessedLang, isAsr: false });
  if (cues.length === 0) {
    showToast('無法解析此字幕檔格式');
    return;
  }
  // Cancel any active AI transcription or batch translation before applying imported subtitles
  state.watchTranscribeRunId++;
  state.watchTranslateRunId++;
  state.watchTranscribing = false;
  state.watchTranslating = false;
  setTranscribeBtnState(false, false);
  setWatchProgress(false);

  state.watchAiCompleted = true;
  state.watchAiChunks = {};
  state.watchActiveTrack = { kind: 'import', languageCode: guessedLang, name: file.name };
  if (watchLayoutEl) watchLayoutEl.hidden = false;
  if (watchEmptyCardEl) watchEmptyCardEl.hidden = true;
  if (!state.watchTitle && watchVideoTitleEl) {
    watchVideoTitleEl.textContent = file.name;
  }
  applyWatchCues(cues, guessedLang, file.name);
  showToast(`已載入 ${cues.length} 句字幕`);
  translateWatchCuesBatch(state.watchSessionToken);
});
watchSearchInputEl.addEventListener('input', () => {
  state.watchSearch = watchSearchInputEl.value;
  renderWatchTranscript();
});
watchFollowBtnEl.addEventListener('click', () => {
  state.watchFollow = !state.watchFollow;
  watchFollowBtnEl.classList.toggle('active', state.watchFollow);
  watchFollowBtnEl.setAttribute('aria-pressed', state.watchFollow ? 'true' : 'false');
  if (state.watchFollow) {
    const activeRow = watchTranscriptListEl?.querySelector('.t-row.active');
    if (activeRow) scrollTranscriptRowIntoContainer(activeRow);
  }
});
watchTranscriptListEl.addEventListener('click', (e) => {
  const starBtn = e.target.closest('[data-row-star]');
  if (starBtn) {
    e.stopPropagation();
    const cue = state.watchCues[Number(starBtn.dataset.rowStar)];
    if (cue) toggleSaveWatchCue(cue);
    return;
  }
  const jumpBtn = e.target.closest('[data-jump-idx]') || e.target.closest('.t-row[data-idx]');
  if (!jumpBtn) return;
  const idx = Number(jumpBtn.dataset.jumpIdx ?? jumpBtn.dataset.idx);
  const cue = state.watchCues[idx];
  if (cue && state.ytPlayer) {
    state.watchSeekLockUntil = Date.now() + 750;
    controller.notifyManualSeek(idx);
    state.ytPlayer.seekTo(Math.max(0, cue.startMs / 1000 + 0.02), true);
    state.ytPlayer.playVideo?.();
    renderWatchActiveCue(idx, true);
  }
});
watchAsideTabGroupEl?.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-aside]');
  if (!btn) return;
  setWatchAsideTab(btn.dataset.aside, true);
});
watchNotesPanelEl?.addEventListener('click', (e) => {
  const actEl = e.target.closest('[data-nact]');
  if (!actEl) return;
  const act = actEl.dataset.nact;
  if (act === 'toggle-mask') {
    state.watchNotesMask = !state.watchNotesMask;
    renderWatchNotesPanel();
    return;
  }
  const nid = actEl.dataset.nid;
  if (!nid) return;
  if (act === 'del-note') {
    e.stopPropagation();
    const target = state.store.items.find((i) => i.id === nid);
    state.store = removeSavedItem(state.store, nid).store;
    saveStore(true);
    if (state.watchDisplayedCueIndex >= 0) renderWatchActiveCue(state.watchDisplayedCueIndex, true);
    showToast(target?.text ? `已取消收藏「${target.text}」` : '已取消收藏');
    return;
  }
  if (act === 'jump-note') {
    const item = state.store.items.find((i) => i.id === nid);
    if (!item) return;
    state.watchActiveNoteId = item.id;
    renderWatchNotesPanel();
    const sec = Math.max(0, Number(item.timestampSec) || 0);
    const targetMs = sec * 1000;
    const needle = cleanCaptionText(item.type === 'sentence' ? item.text : item.sentence || '').toLowerCase();
    let idx = -1;
    if (needle && state.watchCues.length > 0) {
      let bestDiff = Infinity;
      state.watchCues.forEach((c, i) => {
        const cn = cleanCaptionText(c.text).toLowerCase();
        if (cn === needle || (needle.length >= 6 && (cn.includes(needle) || needle.includes(cn)))) {
          const d = Math.abs(c.startMs - targetMs);
          if (d < bestDiff) {
            bestDiff = d;
            idx = i;
          }
        }
      });
      if (bestDiff > 15000) idx = -1;
    }
    if (idx === -1 && state.watchCues.length > 0) {
      idx = state.watchCues.findIndex((c) => c.startMs <= targetMs && c.endMs >= targetMs);
      if (idx === -1) {
        let bestDiff = Infinity;
        state.watchCues.forEach((c, i) => {
          const d = Math.abs(c.startMs - targetMs);
          if (d < bestDiff) {
            bestDiff = d;
            idx = i;
          }
        });
      }
    }
    const seekSec = idx >= 0 ? Math.max(0, (state.watchCues[idx].startMs || 0) / 1000) : sec;
    if (state.ytPlayer) {
      state.watchSeekLockUntil = Date.now() + 750;
      if (idx >= 0) controller.notifyManualSeek(idx);
      state.ytPlayer.seekTo(seekSec, true);
      state.ytPlayer.playVideo?.();
      if (idx >= 0) renderWatchActiveCue(idx, true);
    }
  }
});
watchGrammarPanelEl?.addEventListener('click', (e) => {
  const actEl = e.target.closest('[data-gact]');
  if (!actEl) return;
  const act = actEl.dataset.gact;
  if (act === 'extract-gram') {
    extractWatchVideoGrammar({ forceRefresh: false });
  } else if (act === 'refresh-gram') {
    extractWatchVideoGrammar({ forceRefresh: true });
  } else if (act === 'save-gram') {
    const idx = Number(actEl.dataset.gidx);
    const pat = state.watchGrammarPatterns[idx];
    if (pat) {
      toggleSaveWatchGrammarPattern(pat);
      renderWatchGrammarPanel();
    }
  } else if (act === 'save-all-gram') {
    const lang = resolveWatchItemLang();
    let savedCount = 0;
    for (const pat of state.watchGrammarPatterns) {
      if (!findSavedWatchGrammar(pat.pattern, lang)) {
        toggleSaveWatchGrammarPattern(pat, { silentToast: true });
        savedCount++;
      }
    }
    if (savedCount > 0) showToast(`★ 已一次收藏 ${savedCount} 個文法進文法圖鑑`);
    renderWatchGrammarPanel();
  } else if (act === 'jump-sec') {
    const sec = Math.max(0, Number(actEl.dataset.sec || 0));
    const cueId = Number(actEl.dataset.cueId);
    let idx = Number.isInteger(cueId) ? state.watchCues.findIndex((c) => c.id === cueId) : -1;
    if (idx === -1 && state.watchCues.length > 0) {
      const targetMs = sec * 1000;
      idx = state.watchCues.findIndex((c) => c.startMs <= targetMs && c.endMs >= targetMs);
      if (idx === -1) {
        let bestDiff = Infinity;
        state.watchCues.forEach((c, i) => {
          const d = Math.abs(c.startMs - targetMs);
          if (d < bestDiff) {
            bestDiff = d;
            idx = i;
          }
        });
      }
    }
    if (state.ytPlayer) {
      state.watchSeekLockUntil = Date.now() + 750;
      if (idx >= 0) controller.notifyManualSeek(idx);
      state.ytPlayer.seekTo(sec, true);
      state.ytPlayer.playVideo?.();
      if (idx >= 0) renderWatchActiveCue(idx, true);
    }
  }
});

// Bottom Sheet AI events
sheetBackdropEl.addEventListener('click', () => closeAiSheet(true));
sheetCloseBtnEl.addEventListener('click', () => closeAiSheet(true));
sheetSpeakBtnEl.addEventListener('click', () => {
  const txt = state.sheetTab === 'word' && state.sheetWord ? state.sheetWord : state.sheetCue?.text;
  if (txt) speakText(txt, state.watchSourceLang || 'en');
});
sheetSaveBtnEl.addEventListener('click', () => {
  if (state.sheetTab === 'word') {
    const wordKey = String(state.sheetWord || '').trim();
    if (!wordKey) return;
    if (state.sheetWordLoading) {
      showToast('單字釋義載入中，稍等半秒再收藏');
      return;
    }
    const existing = findSavedWatchWord(wordKey, state.sheetCue?.text);
    if (existing) {
      state.store = removeSavedItem(state.store, existing.id).store;
      saveStore(true);
      showToast(`已取消收藏「${wordKey}」`);
      announce(`已取消收藏 ${wordKey}`, sheetLiveStatusEl);
    } else {
      const d = state.sheetWordData || {};
      const lemma =
        d.lemma ||
        (d.word && String(d.word).trim().toLowerCase() !== wordKey.toLowerCase() ? d.word : '');
      state.store = upsertSavedItem(state.store, {
        type: 'word',
        platform: 'youtube',
        videoId: state.watchVideoId,
        videoTitle: state.watchTitle || `YouTube ${state.watchVideoId}`,
        videoUrl: `https://www.youtube.com/watch?v=${state.watchVideoId}`,
        timestampSec: Math.floor((state.sheetCue?.startMs || 0) / 1000),
        lang: resolveWatchItemLang(),
        targetLang: state.config.targetLang,
        text: wordKey,
        lemma,
        phonetic: d.phonetic || '',
        pos: d.pos || '',
        meaning: d.meaningInContext || '',
        nuance: d.nuance || '',
        sentence: state.sheetCue?.text || '',
        sentenceTranslation: state.sheetCue?.translation || '',
        examples: Array.isArray(d.examples) ? d.examples : [],
      }).store;
      saveStore(true);
      showToast(
        d.meaningInContext
          ? `已收藏單字「${wordKey}」`
          : `已快速收藏單字「${wordKey}」（含影片原句）`
      );
      announce(`已收藏單字 ${wordKey}`, sheetLiveStatusEl);
    }
    if (state.watchDisplayedCueIndex >= 0) renderWatchActiveCue(state.watchDisplayedCueIndex, true);
    renderAiSheet();
  } else if (state.sheetCue) {
    toggleSaveWatchCue(state.sheetCue, state.sheetSentData);
  }
});
sheetTabsEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-stab]');
  if (!btn || btn.dataset.stab === state.sheetTab) return;
  state.sheetTab = btn.dataset.stab;
  if (state.sheetTab === 'sentence' && !state.sheetSentData && !state.sheetSentLoading) {
    fetchSheetSentence(state.sheetReqSeq);
  } else {
    renderAiSheet();
  }
});
sheetTabsEl.addEventListener('keydown', (e) => {
  const tabs = Array.from(sheetTabsEl.querySelectorAll('button[role="tab"]:not([hidden])'));
  if (tabs.length === 0) return;
  const curIdx = tabs.indexOf(document.activeElement);
  if (curIdx === -1) return;
  let nextIdx = curIdx;
  if (e.key === 'ArrowRight') nextIdx = (curIdx + 1) % tabs.length;
  else if (e.key === 'ArrowLeft') nextIdx = (curIdx - 1 + tabs.length) % tabs.length;
  else if (e.key === 'Home') nextIdx = 0;
  else if (e.key === 'End') nextIdx = tabs.length - 1;
  else return;
  e.preventDefault();
  const nextTab = tabs[nextIdx];
  state.sheetTab = nextTab.dataset.stab;
  if (state.sheetTab === 'sentence' && !state.sheetSentData && !state.sheetSentLoading) {
    fetchSheetSentence(state.sheetReqSeq);
  } else {
    renderAiSheet();
  }
  nextTab.focus();
});
sheetBodyEl.addEventListener('click', (e) => {
  const starter = e.target.closest('[data-starter]');
  if (starter) sendSheetChat(starter.dataset.starter);
});
sheetBodyEl.addEventListener('submit', (e) => {
  if (e.target.id === 'sheetChatForm') {
    e.preventDefault();
    const inp = document.getElementById('sheetChatInput');
    if (inp?.value) {
      const val = inp.value;
      inp.value = '';
      sendSheetChat(val);
    }
  }
});

// Library events
libSearchInputEl.addEventListener('input', () => {
  state.libQuery = libSearchInputEl.value;
  renderLibraryView();
});
libLangSelectEl.addEventListener('change', () => {
  state.libLang = libLangSelectEl.value || 'all';
  renderLibraryView();
});
libViewGroupEl?.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-view]');
  if (!b) return;
  state.libView = b.dataset.view;
  renderLibraryView();
});
libTypeGroupEl.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-type]');
  if (!b) return;
  state.libType = b.dataset.type;
  renderLibraryView();
});
libStatusSelectEl?.addEventListener('change', () => {
  state.libStatus = libStatusSelectEl.value || 'all';
  renderLibraryView();
});
libMaskBtnEl?.addEventListener('click', () => {
  state.libMaskMeaning = !state.libMaskMeaning;
  state.revealedItems.clear();
  renderLibraryView();
});
libExpandAllBtnEl?.addEventListener('click', () => {
  state.libExpandAll = !state.libExpandAll;
  if (!state.libExpandAll) state.expandedItems.clear();
  renderLibraryView();
});
libSelectModeBtnEl?.addEventListener('click', () => {
  state.libSelectMode = !state.libSelectMode;
  if (!state.libSelectMode) state.selectedItems.clear();
  renderLibraryView();
});
libSelectAllBtnEl?.addEventListener('click', () => {
  for (const id of state.libVisibleItemIds) state.selectedItems.add(id);
  renderLibraryView();
});
libClearSelBtnEl?.addEventListener('click', () => {
  state.selectedItems.clear();
  renderLibraryView();
});
function executeMobileBulkDelete(ids, confirmMsg) {
  const uniqueIds = Array.from(new Set((ids || []).filter(Boolean)));
  if (uniqueIds.length === 0) return;
  if (!window.confirm(confirmMsg)) return;
  const out = removeSavedItems(state.store, uniqueIds);
  state.store = out.store;
  for (const id of out.removedIds) {
    state.selectedItems.delete(id);
    state.expandedItems.delete(id);
  }
  if (state.store.items.length === 0) state.libSelectMode = false;
  saveStore(true);
  rebuildReviewQueue(false);
  renderLibraryView();
  showToast(`已刪除 ${out.removedCount} 筆收藏並排入同步`);
}
libDeleteSelBtnEl?.addEventListener('click', () => {
  const ids = Array.from(state.selectedItems);
  executeMobileBulkDelete(
    ids,
    `確定要刪除已勾選的 ${ids.length} 筆收藏嗎？（同步後其他裝置也會刪除；看片時數與等級會保留）`
  );
});
libDeleteAllBtnEl?.addEventListener('click', () => {
  const allIds = state.store.items.map((i) => i.id);
  executeMobileBulkDelete(
    allIds,
    `確定要「全部刪除」共 ${allIds.length} 筆單字與句型收藏嗎？（看片計時與等級紀錄會保留）`
  );
});
libVideoListEl.addEventListener('click', (e) => {
  const actEl = e.target.closest('[data-act]');
  if (!actEl) return;
  const act = actEl.dataset.act;
  if (act === 'toggle-select-item') {
    const id = actEl.dataset.id;
    if (!id) return;
    const isCb = actEl.matches('input[type="checkbox"]');
    if (isCb) {
      if (actEl.checked) state.selectedItems.add(id);
      else state.selectedItems.delete(id);
    } else {
      if (state.selectedItems.has(id)) state.selectedItems.delete(id);
      else state.selectedItems.add(id);
    }
    const checked = state.selectedItems.has(id);
    const card = actEl.closest('.saved-item');
    card?.classList.toggle('is-selected', checked);
    const cb = card?.querySelector('.saved-select-cb');
    if (cb) cb.checked = checked;
    const vCard = card?.closest('.video-card');
    const vSelBtn = vCard?.querySelector('[data-act="toggle-video-select"]');
    if (vCard && vSelBtn) {
      const rowIds = Array.from(vCard.querySelectorAll('.saved-item[data-item-id]'))
        .map((el) => el.dataset.itemId)
        .filter(Boolean);
      const allSel = rowIds.length > 0 && rowIds.every((rid) => state.selectedItems.has(rid));
      vSelBtn.setAttribute('aria-pressed', allSel ? 'true' : 'false');
      vSelBtn.innerHTML = allSel
        ? '<span aria-hidden="true">☑</span> 取消這片'
        : `<span aria-hidden="true">☐</span> 全選這片 (${rowIds.length})`;
    }
    updateMobileBulkBarUI();
  } else if (act === 'toggle-video-select') {
    e.stopPropagation();
    const vCard = actEl.closest('.video-card');
    const rowIds = Array.from(vCard?.querySelectorAll('.saved-item[data-item-id]') || [])
      .map((el) => el.dataset.itemId)
      .filter(Boolean);
    if (rowIds.length === 0) return;
    const allSel = rowIds.every((rid) => state.selectedItems.has(rid));
    for (const rid of rowIds) {
      if (allSel) state.selectedItems.delete(rid);
      else state.selectedItems.add(rid);
    }
    renderLibraryView();
  } else if (act === 'reveal-meaning') {
    e.stopPropagation();
    const id = actEl.dataset.id;
    if (!id) return;
    const nowRevealed = !state.revealedItems.has(id);
    if (nowRevealed) state.revealedItems.add(id);
    else state.revealedItems.delete(id);
    const card = actEl.closest('.saved-item');
    let revealedText = '';
    card?.querySelectorAll('.is-masked[data-act="reveal-meaning"]').forEach((btnEl) => {
      btnEl.classList.toggle('is-revealed', nowRevealed);
      btnEl.setAttribute('aria-expanded', nowRevealed ? 'true' : 'false');
      const txtSpan = btnEl.querySelector('.masked-text');
      if (txtSpan) {
        txtSpan.setAttribute('aria-hidden', nowRevealed ? 'false' : 'true');
        if (!revealedText) revealedText = txtSpan.textContent || '';
      }
      const srPrompt = btnEl.querySelector('.sr-only');
      if (nowRevealed && srPrompt) {
        srPrompt.remove();
      } else if (!nowRevealed && !srPrompt) {
        const s = document.createElement('span');
        s.className = 'sr-only';
        s.textContent = '已遮蔽，按下揭曉釋義';
        btnEl.appendChild(s);
      }
    });
    if (nowRevealed && revealedText) announce(`釋義：${revealedText}`);
    else if (!nowRevealed) announce('已重新遮蔽釋義');
  } else if (act === 'toggle-item') {
    const id = actEl.dataset.id;
    if (!id) return;
    const card = actEl.closest('.saved-item');
    const toggleBtn = card?.querySelector('.saved-row-toggle');
    if (state.libExpandAll) {
      state.libExpandAll = false;
      state.expandedItems.clear();
      libVideoListEl.querySelectorAll('.saved-item[data-item-id]').forEach((el) => {
        if (el.dataset.itemId && el.dataset.itemId !== id) {
          state.expandedItems.add(el.dataset.itemId);
        }
      });
      card?.classList.remove('is-expanded');
      toggleBtn?.setAttribute('aria-expanded', 'false');
      if (libExpandAllBtnEl) {
        libExpandAllBtnEl.setAttribute('aria-pressed', 'false');
        libExpandAllBtnEl.innerHTML = '<span aria-hidden="true">▾</span> 全部展開';
      }
      return;
    }
    if (state.expandedItems.has(id)) {
      state.expandedItems.delete(id);
      card?.classList.remove('is-expanded');
      toggleBtn?.setAttribute('aria-expanded', 'false');
    } else {
      state.expandedItems.add(id);
      card?.classList.add('is-expanded');
      toggleBtn?.setAttribute('aria-expanded', 'true');
    }
  } else if (act === 'review-filtered') {
    e.stopPropagation();
    state.reviewCustomIds = new Set(state.libVisibleItemIds);
    state.reviewVideoKey = '';
    state.reviewLang = state.libLang;
    state.reviewIncludeAll = true;
    state.reviewMode = 'flashcard';
    clearReviewQuizState();
    rebuildReviewQueue(true);
    switchTab('review');
  } else if (act === 'toggle-vcard') {
    const key = actEl.dataset.vkey;
    const card = actEl.closest('.video-card');
    if (card?.classList.contains('collapsed')) {
      state.collapsedVideos.delete(key);
      card.classList.remove('collapsed');
      actEl.setAttribute('aria-expanded', 'true');
    } else {
      state.collapsedVideos.add(key);
      card?.classList.add('collapsed');
      actEl.setAttribute('aria-expanded', 'false');
    }
  } else if (act === 'review-vid') {
    e.stopPropagation();
    state.reviewCustomIds = null;
    state.reviewVideoKey = actEl.dataset.vkey || '';
    state.reviewLang = 'all';
    state.reviewIncludeAll = true;
    state.reviewMode = 'flashcard';
    clearReviewQuizState();
    rebuildReviewQueue(true);
    switchTab('review');
  } else if (act === 'open-yt-watch') {
    e.stopPropagation();
    const vid = actEl.dataset.vid;
    const sec = Math.max(0, Math.floor(Number(actEl.dataset.sec || 0)));
    ytUrlInputEl.value = `https://www.youtube.com/watch?v=${vid}`;
    switchTab('watch');
    loadYouTubeVideo(vid, sec);
  } else if (act === 'set-gram-cat') {
    e.stopPropagation();
    state.libGrammarCat = actEl.dataset.cat || 'all';
    renderLibraryView();
  } else if (act === 'drill-grammar-cat') {
    e.stopPropagation();
    const catId = actEl.dataset.cat || '';
    clearGrammarDrillState({ keepFocus: false });
    state.reviewLang = state.libLang || 'all';
    state.reviewVideoKey = '';
    state.reviewCustomIds = null;
    state.grammarDrillFocusCat = catId;
    state.reviewMode = 'grammar';
    switchTab('review');
    generateGrammarDrill();
  } else if (act === 'drill-grammar') {
    e.stopPropagation();
    const gKey = actEl.dataset.gkey || '';
    const gLang = actEl.dataset.glang || 'all';
    clearGrammarDrillState({ keepFocus: false });
    state.reviewLang = gLang && gLang !== 'unknown' ? gLang : 'all';
    state.reviewVideoKey = '';
    state.reviewCustomIds = null;
    state.grammarDrillFocusKey = gKey;
    state.reviewMode = 'grammar';
    switchTab('review');
    generateGrammarDrill();
  } else if (act === 'go-watch-tab') {
    e.stopPropagation();
    switchTab('watch');
  } else if (act === 'speak') {
    e.stopPropagation();
    speakText(actEl.dataset.text, actEl.dataset.lang);
  } else if (act === 'toggle-master') {
    e.stopPropagation();
    const id = actEl.dataset.id;
    const target = state.store.items.find((i) => i.id === id);
    if (!target) return;
    const now = Date.now();
    const currentlyMastered =
      Number(target.srs?.nextReviewAt || 0) > now && Number(target.srs?.reps || 0) >= 3;
    target.srs = reviewItemSrs(target.srs, currentlyMastered ? 'unmaster' : 'master', now);
    target.updatedAt = now;
    state.store.updatedAt = now;
    saveStore(true);
    rebuildReviewQueue(false, { preserveActive: true });
    renderLibraryView();
    showToast(currentlyMastered ? `已將「${target.text}」放回待複習` : `✓ 已將「${target.text}」標記為已熟練`);
  } else if (act === 'toggle-master-group') {
    e.stopPropagation();
    const ids = String(actEl.dataset.ids || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (ids.length === 0) return;
    const currentlyMastered = actEl.dataset.mastered === '1';
    const now = Date.now();
    const grade = currentlyMastered ? 'unmaster' : 'master';
    let touched = 0;
    for (const id of ids) {
      const target = state.store.items.find((i) => i.id === id);
      if (target) {
        target.srs = reviewItemSrs(target.srs, grade, now);
        target.updatedAt = now;
        touched++;
      }
    }
    if (touched > 0) {
      state.store.updatedAt = now;
      saveStore(true);
      rebuildReviewQueue(false, { preserveActive: true });
      renderLibraryView();
      showToast(currentlyMastered ? '已放回待複習' : '✓ 已標記此文法為已熟練');
    }
  } else if (act === 'del-item') {
    e.stopPropagation();
    const targetItem = state.store.items.find((i) => i.id === actEl.dataset.id);
    const label = targetItem?.text ? `「${targetItem.text}」` : '這筆收藏';
    if (!window.confirm(`確定要刪除${label}嗎？（同步後其他裝置也會刪除）`)) {
      return;
    }
    state.store = removeSavedItem(state.store, actEl.dataset.id).store;
    saveStore(true);
    rebuildReviewQueue(false, { preserveActive: true });
    renderLibraryView();
    showToast('已刪除該筆收藏');
  }
});
libVideoListEl.addEventListener('change', (e) => {
  const inp = e.target.closest('input[data-note-id]');
  if (!inp) return;
  state.store = updateSavedItemNote(state.store, inp.dataset.noteId, inp.value).store;
  saveStore(true);
  showToast('筆記已儲存');
});
libExportAnkiEl.addEventListener('click', () => {
  if (state.store.items.length === 0) return showToast('尚無收藏');
  triggerDownload(`sublite-anki-${toLocalDateKey()}.csv`, exportItemsToAnkiCsv(state.store.items), 'text/csv;charset=utf-8');
});
libExportMdEl.addEventListener('click', () => {
  triggerDownload(`sublite-notes-${toLocalDateKey()}.md`, exportLibraryToMarkdown(state.store), 'text/markdown;charset=utf-8');
});
libExportJsonEl.addEventListener('click', () => {
  triggerDownload(`sublite-backup-${toLocalDateKey()}.json`, JSON.stringify(state.store, null, 2), 'application/json;charset=utf-8');
});
libImportJsonEl.addEventListener('click', () => {
  libImportJsonInputEl.value = '';
  libImportJsonInputEl.click();
});
libImportJsonInputEl.addEventListener('change', async () => {
  const f = libImportJsonInputEl.files?.[0];
  if (!f) return;
  try {
    const parsed = JSON.parse(await f.text());
    if (!isPlainStudyStoreBackup(parsed)) {
      showToast('這不是有效的 SubLite JSON 備份檔（缺少 version/days/videos/items）');
      return;
    }
    const itemCount = parsed.items.length;
    const dayCount = Object.keys(parsed.days).length;
    if (
      !window.confirm(
        `確定要用這份備份覆蓋目前本機資料嗎？\n備份內含 ${itemCount} 筆收藏與 ${dayCount} 天學習紀錄。`
      )
    ) {
      return;
    }
    state.store = ensureStudyStore(parsed);
    saveStore(true);
    rebuildReviewQueue(true);
    renderLibraryView();
    showToast('已還原 JSON 備份');
  } catch {
    showToast('JSON 格式錯誤');
  }
});

// Stats events
rpgCardsGridEl?.addEventListener('click', (e) => {
  const purgeBtn = e.target.closest('button[data-purge-lang]');
  if (purgeBtn) {
    e.stopPropagation();
    const lang = purgeBtn.dataset.purgeLang;
    const label = getLangDisplayName(lang);
    if (!window.confirm(`確定清除所有「${label}」的計時紀錄嗎？（已收藏的單字與句型會保留）`)) {
      return;
    }
    const out = purgeLangStudyTime(state.store, lang);
    state.store = out.store;
    try {
      const seen = JSON.parse(localStorage.getItem(RPG_SEEN_LEVELS_KEY) || '{}') || {};
      const normLang = normalizeLangCode(lang);
      delete seen[lang];
      delete seen[normLang];
      localStorage.setItem(RPG_SEEN_LEVELS_KEY, JSON.stringify(seen));
    } catch {
      // ignore
    }
    if (state.statsLang === lang) state.statsLang = 'all';
    saveStore(true);
    renderStatsView();
    showToast(`已清除「${label}」的計時紀錄並排入同步`);
    return;
  }
  const card = e.target.closest('.rpg-card-hit[data-rpg-lang]');
  if (!card) return;
  const lang = card.dataset.rpgLang;
  state.statsLang = state.statsLang === lang ? 'all' : lang;
  renderStatsView();
});
statsFitnessRingEl?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  if (act === 'toggle-goal-editor') {
    state.statsGoalEditing = !state.statsGoalEditing;
    if (state.statsGoalEditing) {
      state.statsGoalEditLang = state.statsLang || 'all';
    }
    renderStatsView();
  } else if (act === 'pick-goal-lang') {
    state.statsGoalEditLang = btn.dataset.goalLang || 'all';
    renderStatsView();
  } else if (act === 'pick-goal-min') {
    const mins = Number(btn.dataset.goalMin);
    if (!Number.isFinite(mins) || mins < 1) return;
    const out = setDailyGoalMinutes(state.store, state.statsGoalEditLang, mins);
    state.store = out.store;
    saveStore(true);
    renderStatsView();
    const label = out.lang === 'all' ? '全部語言預設' : getLangDisplayName(out.lang);
    showToast(`已設定「${label}」每日目標為 ${out.minutes} 分鐘`);
  } else if (act === 'apply-custom-goal') {
    const input = statsFitnessRingEl.querySelector('[data-goal-input]');
    const mins = Number(input?.value);
    if (!Number.isFinite(mins) || mins < 1) {
      showToast('請輸入 1 到 480 的分鐘數');
      return;
    }
    const out = setDailyGoalMinutes(state.store, state.statsGoalEditLang, mins);
    state.store = out.store;
    saveStore(true);
    renderStatsView();
    const label = out.lang === 'all' ? '全部語言預設' : getLangDisplayName(out.lang);
    showToast(`已設定「${label}」每日目標為 ${out.minutes} 分鐘`);
  }
});
statsFitnessRingEl?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches('[data-goal-input]')) {
    e.preventDefault();
    statsFitnessRingEl.querySelector('[data-act="apply-custom-goal"]')?.click();
  }
});
statsResetLangBtnEl?.addEventListener('click', () => {
  state.statsLang = 'all';
  renderStatsView();
});
statsDaysGroupEl?.addEventListener('click', (e) => {
  const b = e.target.closest('[data-days]');
  if (!b) return;
  if (b.dataset.days === 'custom') {
    state.statsDays = 'custom';
    ensureCustomStatsRangeDefaults();
  } else {
    state.statsDays = Number(b.dataset.days) || 7;
  }
  renderStatsView();
});
const applyCustomStatsDates = () => {
  const startVal = String(statsStartDateEl?.value || '').trim();
  const endVal = String(statsEndDateEl?.value || '').trim();
  if (!startVal || !endVal) return;
  if (startVal <= endVal) {
    state.statsCustomStart = startVal;
    state.statsCustomEnd = endVal;
  } else {
    state.statsCustomStart = endVal;
    state.statsCustomEnd = startVal;
  }
  state.statsDays = 'custom';
  renderStatsView();
};
statsStartDateEl?.addEventListener('change', applyCustomStatsDates);
statsEndDateEl?.addEventListener('change', applyCustomStatsDates);
statsCustomRangeBarEl?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-range-preset]');
  if (!btn) return;
  const preset = btn.dataset.rangePreset;
  const nowObj = new Date();
  nowObj.setHours(12, 0, 0, 0);
  if (preset === 'this-month') {
    const startObj = new Date(nowObj.getFullYear(), nowObj.getMonth(), 1, 12, 0, 0, 0);
    state.statsCustomStart = toLocalDateKey(startObj.getTime());
    state.statsCustomEnd = toLocalDateKey(nowObj.getTime());
  } else if (preset === 'last-month') {
    const startObj = new Date(nowObj.getFullYear(), nowObj.getMonth() - 1, 1, 12, 0, 0, 0);
    const endObj = new Date(nowObj.getFullYear(), nowObj.getMonth(), 0, 12, 0, 0, 0);
    state.statsCustomStart = toLocalDateKey(startObj.getTime());
    state.statsCustomEnd = toLocalDateKey(endObj.getTime());
  }
  state.statsDays = 'custom';
  renderStatsView();
});
statsChartModeGroupEl?.addEventListener('click', (e) => {
  const b = e.target.closest('[data-chart]');
  if (!b) return;
  state.statsChartMode = b.dataset.chart === 'hourly' ? 'hourly' : 'daily';
  renderStatsView();
});
statsSessionsWrapEl.addEventListener('click', (e) => {
  const delBtn = e.target.closest('button[data-del-session]');
  if (!delBtn) return;
  const sid = delBtn.dataset.delSession;
  if (!sid) return;
  if (!window.confirm('確定刪除此筆學習明細並扣除對應時數嗎？')) {
    return;
  }
  const out = removeStudySession(state.store, sid);
  if (out.removed) {
    state.store = out.store;
    saveStore(true);
    renderStatsView();
    showToast('已刪除此筆紀錄並同步扣除時數');
  }
});

// Settings events
cfgApplyPairBtnEl?.addEventListener('click', async () => {
  const raw = String(cfgPairInputEl?.value || '').trim();
  if (!raw) return showToast('請先貼上從 Mac 複製的配對連結');
  const hashIdx = raw.indexOf('#');
  const candidate = hashIdx >= 0 ? raw.slice(hashIdx) : `#setup=${raw.replace(/^setup=/, '')}`;
  const parsed = parsePairingHash(candidate);
  if (!parsed || Object.keys(parsed).length === 0) {
    return showToast('配對連結格式無效，請從 Mac 按「複製配對連結」再貼上');
  }
  state.config = { ...state.config, ...parsed };
  state.serverEngineCache = {};
  saveConfig();
  cfgPairInputEl.value = '';
  renderSettingsView();
  showToast('配對成功！正在同步你在 Mac 存的筆記…');
  await syncNow(false);
});
cfgNotifyChannelEl.addEventListener('change', syncNotifyFieldVisibility);
cfgSaveBtnEl.addEventListener('click', () => {
  collectConfigFromForm();
  showToast('設定已儲存！');
});
cfgSyncBtnEl.addEventListener('click', async () => {
  collectConfigFromForm();
  await syncNow(false);
});
cfgCopyPairBtnEl.addEventListener('click', async () => {
  collectConfigFromForm();
  const baseUrl = window.location.href.split('#')[0];
  const pairUrl = buildPairingUrl(baseUrl, state.config);
  try {
    await navigator.clipboard.writeText(pairUrl);
    showToast('已複製配對連結（含金鑰與同步設定）');
  } catch {
    showToast('複製失敗，請手動授權剪貼簿');
  }
});
cfgTestNotifyBtnEl.addEventListener('click', async () => {
  try {
    collectConfigFromForm();
    const webAppUrl = window.location.href.split('#')[0];
    const msg = buildReviewReminderMessage(state.store, { webAppUrl });
    const testPayload = {
      ...msg,
      title: msg.dueCount > 0 ? msg.title : 'SubLite 測試通知成功！',
      body:
        msg.dueCount > 0
          ? msg.body
          : '恭喜！你的手機推播已串接完成，之後有卡片到期會直接點亮螢幕提醒你！',
    };

    // For Discord/Telegram from web browser, ONLY proxy via local Mac server (NEVER a Cloudflare Worker!)
    const ch = state.config.notifyChannel;
    const base = String(state.config.serverUrl || '').trim().replace(/\/+$/, '');
    if ((ch === 'discord' || ch === 'telegram') && base && isValidServerUrl(base) && !hasMixedContentIssue(base)) {
      const engine = await detectServerEngine(base, true);
      if (engine === 'mlx-whisper') {
        try {
          const r = await fetch(`${base}/api/notify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              channel: ch,
              title: testPayload.title,
              body: testPayload.body,
              clickUrl: testPayload.clickUrl,
              discordWebhook: state.config.discordWebhook,
              telegramBotToken: state.config.telegramBotToken,
              telegramChatId: state.config.telegramChatId,
            }),
          });
          const d = await r.json().catch(() => ({}));
          if (r.ok && d.ok) return showToast('測試通知已發送！');
          return showToast(d.error || '通知發送失敗');
        } catch {
          // Fall through to direct send
        }
      }
    }

    const res = await sendExternalNotification(state.config, testPayload);
    showToast(res.ok ? '測試推播已送出！看看手機通知欄 📱' : res.error || '發送失敗');
  } catch (err) {
    showToast(err?.message || '發送測試推播失敗');
  }
});

// Keyboard shortcuts & Modal Focus Trap (iPad Magic Keyboard, Desktop & Screen Readers)
window.addEventListener('keydown', (e) => {
  // 1. Handle Escape & Tab focus trap inside AI Bottom Sheet FIRST (even inside chat input!)
  if (state.sheetOpen) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeAiSheet(true);
      return;
    }
    if (e.key === 'Tab') {
      const focusables = getSheetFocusableElements();
      if (focusables.length === 0) {
        e.preventDefault();
        aiSheetEl.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first || !aiSheetEl.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (document.activeElement === last || !aiSheetEl.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
      return;
    }
  }

  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;

  // Block Watch single-key playback shortcuts while AI sheet modal is open (keep R for save inside sheet)
  if (state.sheetOpen) {
    if (e.code === 'KeyR') {
      e.preventDefault();
      sheetSaveBtnEl.click();
    }
    return;
  }

  if (
    state.activeTab === 'review' &&
    state.reviewMode !== 'quiz' &&
    state.reviewMode !== 'grammar' &&
    state.reviewQueue.length > 0
  ) {
    if (e.code === 'Space') {
      if (e.target?.closest?.('button, a, [role="button"], [role="tab"], [role="radio"]')) return;
      e.preventDefault();
      if (!state.reviewFlipped) {
        const card = state.reviewQueue[state.reviewIndex];
        state.reviewFlipped = true;
        renderReviewView({ focusTarget: 'back' });
        if (card) {
          const ans = state.reviewMode === 'cloze'
            ? `${card.text}。${card.meaning || ''}`
            : card.meaning || card.sentenceTranslation || '已翻面顯示詳解';
          announce(`答案：${ans}`);
        }
      }
    } else if (state.reviewFlipped && e.key === '1') gradeCard('again');
    else if (state.reviewFlipped && e.key === '2') gradeCard('hard');
    else if (state.reviewFlipped && e.key === '3') gradeCard('good');
    else if (e.code === 'KeyR') {
      const c = state.reviewQueue[state.reviewIndex];
      if (c) speakText(getSpeakableItemText(c), c.lang);
    }
    return;
  }

  if (state.activeTab === 'watch' && state.watchVideoId) {
    if (e.code === 'KeyA') { e.preventDefault(); jumpWatchCue('prev'); }
    else if (e.code === 'KeyS') { e.preventDefault(); jumpWatchCue('replay'); }
    else if (e.code === 'KeyD') { e.preventDefault(); jumpWatchCue('next'); }
    else if (e.code === 'KeyQ') { e.preventDefault(); btnAutoPauseEl.click(); }
    else if (e.code === 'KeyE') { e.preventDefault(); btnHideAllEl.click(); }
    else if (e.code === 'KeyZ') { e.preventDefault(); btnCycleVisEl.click(); }
    else if (e.code === 'KeyR') {
      e.preventDefault();
      btnSaveCueEl.click();
    }
  }
});

// Watch playback sync (120ms, paused when hidden or video not playing) + Active study timer (1s)
setInterval(() => {
  if (
    document.visibilityState === 'hidden' ||
    state.activeTab !== 'watch' ||
    !state.ytPlayer ||
    state.watchCues.length === 0
  ) {
    return;
  }
  if (state.ytPlayer.getPlayerState?.() !== 1) return;
  syncWatchPlaybackOnce(false);
}, 120);

setInterval(() => {
  if (state.activeTab !== 'watch' || !state.watchVideoId || !state.ytPlayer) return;
  const playing = state.ytPlayer.getPlayerState?.() === 1 && document.visibilityState === 'visible';
  const targetLang = resolveWatchTimerLang();
  if (targetLang !== state.watchTimerLang) {
    if (!targetLang && state.watchTimerLang && state.watchFlushedOnce && state.watchPendingSec > 0) {
      flushWatchTimer();
    }
    state.watchTimerLang = targetLang;
    if (!targetLang) state.watchPendingSec = 0;
  }
  if (!state.watchTimerLang) {
    state.watchPendingSec = 0;
    watchTimerChipEl.textContent = isMotherTongue(state.watchSourceLang) ? '母語不計時' : '計時待機';
    return;
  }
  const todayKey = toLocalDateKey(Date.now());
  const normLang = normalizeLangCode(state.watchTimerLang);
  const todayBase = Number(state.store.days?.[todayKey]?.byLang?.[normLang] || 0);
  const totalSecNow = getTotalLangSecInStore(normLang) + state.watchPendingSec;
  const liveLv = computeLanguageRpgProfile(totalSecNow).level;
  if (playing) {
    state.watchPendingSec += 1;
    const totalNow = todayBase + state.watchPendingSec;
    watchTimerChipEl.textContent = `● ${getLangDisplayName(normLang)} Lv.${liveLv} · ${formatDurationZh(totalNow)}`;
    const threshold = state.watchFlushedOnce ? 10 : 15;
    if (state.watchPendingSec >= threshold) flushWatchTimer();
  } else {
    const totalNow = todayBase + state.watchPendingSec;
    watchTimerChipEl.textContent =
      totalNow > 0
        ? `${getLangDisplayName(normLang)} Lv.${liveLv} · ${formatDurationZh(totalNow)}`
        : `${getLangDisplayName(normLang)} Lv.${liveLv}`;
    if (state.watchPendingSec > 0) flushWatchTimer();
  }
}, 1000);

let lastAutoPullAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    flushWatchTimer();
  } else if (document.visibilityState === 'visible') {
    const now = Date.now();
    if (now - lastAutoPullAt > 10000 && (state.config.gistToken || state.config.serverUrl)) {
      lastAutoPullAt = now;
      syncNow(true);
    }
  }
});
window.addEventListener('pagehide', () => flushWatchTimer());

// --- Pairing Hash Confirmation & Hash Routing (C2) ---
function hasExistingSavedCredentials() {
  const c = state.config;
  return Boolean(
    c.apiKey ||
      c.groqApiKey ||
      c.gistToken ||
      c.gistId ||
      c.serverUrl ||
      c.ntfyTopic ||
      c.discordWebhook ||
      c.telegramBotToken
  );
}

function summarizePairingFields(paired) {
  const labels = {
    provider: 'AI 供應商',
    apiKey: 'Gemini API Key',
    groqApiKey: 'Groq API Key',
    model: 'Gemini 模型',
    groqModel: 'Groq 模型',
    targetLang: '母語設定',
    serverUrl: '伺服器網址',
    gistToken: 'GitHub Token',
    gistId: '私人 Gist ID',
    notifyChannel: '推播通道',
    ntfyTopic: 'ntfy 頻道名',
    ntfyServer: 'ntfy 伺服器',
    discordWebhook: 'Discord Webhook',
    telegramBotToken: 'Telegram Bot Token',
    telegramChatId: 'Telegram Chat ID',
  };
  return Object.keys(paired)
    .map((k) => {
      const name = labels[k] || k;
      if (k === 'serverUrl' || k === 'gistId' || k === 'provider' || k === 'targetLang') {
        return `• ${name}：${paired[k]}`;
      }
      return `• ${name}`;
    })
    .join('\n');
}

function applyPairingFromHash(hashStr) {
  const paired = parsePairingHash(hashStr);
  if (!paired || Object.keys(paired).length === 0) return false;

  // ALWAYS strip #setup=... immediately from URL bar so secrets never stay in browser history!
  history.replaceState(null, '', `${location.pathname}${location.search}#review`);

  if (hasExistingSavedCredentials()) {
    const summary = summarizePairingFields(paired);
    const ok = window.confirm(
      `偵測到配對連結（#setup），即將更新以下設定：\n\n${summary}\n\n確定要套用並覆蓋目前設定嗎？`
    );
    if (!ok) {
      showToast('已取消配對設定覆蓋');
      return false;
    }
  }

  state.config = { ...state.config, ...paired };
  state.serverEngineCache = {};
  saveConfig();
  if (state.activeTab === 'settings') renderSettingsView();
  return true;
}

window.addEventListener('hashchange', async () => {
  const hash = window.location.hash || '';
  if (hash.startsWith('#setup=')) {
    const applied = applyPairingFromHash(hash);
    if (applied) {
      showToast('手機配對成功！正在同步你在 Mac 存的筆記…');
      await syncNow(false);
    }
    return;
  }
  const tab = hash.replace(/^#/, '').trim();
  if (views[tab] && tab !== state.activeTab) {
    switchTab(tab, false);
  }
});

document.getElementById('cfgForceRefreshBtn')?.addEventListener('click', async () => {
  showToast('正在強制更新至最新版…');
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
  } catch {}
  const nextUrl = new URL(location.href);
  nextUrl.searchParams.set('v', String(Date.now()));
  location.replace(nextUrl.toString());
});

// --- Boot & Pairing ---
async function init() {
  initPwaTheme();
  // 1. Register offline PWA Service Worker with HTTP cache bypass & clean one-shot reload on update
  if (
    'serviceWorker' in navigator &&
    (location.protocol === 'https:' ||
      location.hostname === '127.0.0.1' ||
      location.hostname === 'localhost')
  ) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !window.__subliteSwReloaded) {
        window.__subliteSwReloaded = true;
        window.location.reload();
      }
    });
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {});
  }

  // 2. Handle 1-scan QR pairing `#setup=...` BEFORE auto-filling local serverUrl so brand-new LAN phones pair cleanly!
  const didPair = applyPairingFromHash(window.location.hash);

  // 3. Auto-detect local Mac server when served directly from `/app/`
  if (!state.config.serverUrl && location.pathname.startsWith('/app')) {
    state.config.serverUrl = location.origin;
    saveConfig();
  }

  updateGlobalBadges();
  rebuildReviewQueue(true);

  const hashTab = (window.location.hash || '').replace(/^#/, '').trim();
  const initialTab = views[hashTab] ? hashTab : 'review';
  switchTab(initialTab, false);

  if (didPair) {
    showToast('手機配對成功！正在拉取你在 Mac 存的筆記…');
  }

  // 4. Auto-pull latest synced data on launch
  if (state.config.gistToken || state.config.serverUrl) {
    await syncNow(!didPair);
  }
}

init();
