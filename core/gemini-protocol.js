export const RECOMMENDED_MODELS = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite（推薦：最快、免費額度高）',
  },
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash（理解最細膩、適合深度解析）',
  },
  {
    id: 'gemini-3.6-flash',
    label: 'Gemini 3.6 Flash（速度與品質平衡）',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash-Lite（超輕量）',
  },
];

export const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

export const GROQ_RECOMMENDED_MODELS = [
  {
    id: 'qwen/qwen3.8-27b',
    label: 'Qwen 3.8 27B（推薦：中日韓翻譯最自然・免費高配額）',
  },
  {
    id: 'openai/gpt-oss-120b',
    label: 'GPT-OSS 120B（語意精準・約 500 字/秒）',
  },
  {
    id: 'openai/gpt-oss-20b',
    label: 'GPT-OSS 20B（約 1000 字/秒極速・適合單純查詞）',
  },
  {
    id: 'llama-3.3-70b-versatile',
    label: 'Llama 3.3 70B（穩定多語・約 300 字/秒）',
  },
];

export const DEFAULT_GROQ_MODEL = 'qwen/qwen3.8-27b';

export const GEMINI_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.8-flash',
];

export const GROQ_FALLBACK_MODELS = [
  'qwen/qwen3.8-27b',
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
];

export const TARGET_LANGUAGES = [
  { code: 'zh-Hant', name: '繁體中文' },
  { code: 'zh-Hans', name: '简体中文' },
  { code: 'en', name: 'English' },
  { code: 'ja', name: '日本語' },
  { code: 'ko', name: '한국어' },
  { code: 'es', name: 'Español' },
  { code: 'fr', name: 'Français' },
  { code: 'de', name: 'Deutsch' },
  { code: 'pt', name: 'Português' },
  { code: 'it', name: 'Italiano' },
  { code: 'vi', name: 'Tiếng Việt' },
  { code: 'th', name: 'ไทย' },
  { code: 'id', name: 'Bahasa Indonesia' },
  { code: 'ar', name: 'العربية' },
  { code: 'hi', name: 'हिन्दी' },
  { code: 'ru', name: 'Русский' },
  { code: 'tr', name: 'Türkçe' },
  { code: 'nl', name: 'Nederlands' },
  { code: 'pl', name: 'Polski' },
  { code: 'uk', name: 'Українська' },
  { code: 'ms', name: 'Bahasa Melayu' },
  { code: 'tl', name: 'Filipino' },
];

export const TARGET_LANG_NAMES = {
  'zh-hant': '繁體中文',
  'zh-tw': '繁體中文',
  'zh-hk': '繁體中文',
  'zh-hans': '简体中文',
  'zh-cn': '简体中文',
  zh: '繁體中文',
  en: 'English',
  ja: '日本語',
  ko: '한국어',
  es: 'Español',
  fr: 'Français',
  de: 'Deutsch',
  pt: 'Português',
  it: 'Italiano',
  vi: 'Tiếng Việt',
  th: 'ไทย',
  id: 'Bahasa Indonesia',
  ar: 'العربية',
  hi: 'हिन्दी',
  ru: 'Русский',
  tr: 'Türkçe',
  nl: 'Nederlands',
  pl: 'Polski',
  uk: 'Українська',
  ms: 'Bahasa Melayu',
  tl: 'Filipino',
  fil: 'Filipino',
  sv: 'Svenska',
  el: 'Ελληνικά',
  cs: 'Čeština',
  ro: 'Română',
  hu: 'Magyar',
  da: 'Dansk',
  fi: 'Suomi',
  no: 'Norsk',
  he: 'עברית',
  iw: 'עברית',
  bn: 'বাংলা',
  ta: 'தமிழ்',
  fa: 'فارسی',
  ur: 'اردو',
};

export const TRANSCRIBE_LANGUAGES = [
  { code: 'auto', name: '自動偵測原音' },
  { code: 'ko', name: '韓文 (한국어)' },
  { code: 'ja', name: '日文 (日本語)' },
  { code: 'en', name: '英文 (English)' },
  { code: 'zh', name: '中文' },
  { code: 'es', name: '西班牙文 (Español)' },
  { code: 'fr', name: '法文 (Français)' },
];

export function getTargetLanguageName(code) {
  const raw = String(code || '').trim();
  if (!raw) return '繁體中文';
  const lower = raw.toLowerCase().replace(/_/g, '-');
  if (TARGET_LANG_NAMES[lower]) return TARGET_LANG_NAMES[lower];
  const base = lower.split('-')[0];
  if (TARGET_LANG_NAMES[base]) return TARGET_LANG_NAMES[base];
  const found = TARGET_LANGUAGES.find((l) => l.code.toLowerCase() === lower);
  return found ? found.name : raw;
}

export function getTranscribeLanguageName(code) {
  const found = TRANSCRIBE_LANGUAGES.find((l) => l.code === code);
  return found ? found.name : code || 'auto';
}

function getSentenceExplainPrompt(targetLang) {
  const lower = String(targetLang || 'zh-Hant').trim().toLowerCase();
  if (!lower || lower.startsWith('zh')) return '解釋這句';
  return 'Explain this sentence';
}

function getTargetLangStyleRule(targetLang) {
  const lower = String(targetLang || 'zh-Hant').trim().toLowerCase().replace(/_/g, '-');
  if (!lower || lower === 'zh' || lower === 'zh-hant' || lower === 'zh-tw') {
    return '- Use natural, idiomatic Taiwanese Traditional Chinese (台灣繁體中文日常口語); never output Simplified Chinese characters or Mainland China phrasing.';
  }
  return '';
}

export function getLowLatencyThinkingConfig(modelId) {
  const id = String(modelId || '').toLowerCase();
  if (!id) return null;
  if (id.includes('gemini-2.0') || id.includes('gemini-1.')) {
    return null;
  }
  if (id.includes('gemini-2.5')) {
    if (id.includes('flash')) {
      return { thinkingBudget: 0 };
    }
    return null;
  }
  if (id.includes('gemini-3') || id.includes('gemini-4')) {
    if (id.includes('flash-lite')) {
      return { thinkingLevel: 'MINIMAL' };
    }
    return { thinkingLevel: 'LOW' };
  }
  return null;
}

function extractBalancedJsonBlock(text) {
  const str = String(text || '');
  for (let start = 0; start < str.length; start++) {
    const open = str[start];
    if (open !== '{' && open !== '[') continue;
    const close = open === '{' ? '}' : ']';
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < str.length; i++) {
      const ch = str[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === open) {
        depth++;
      } else if (ch === close) {
        depth--;
        if (depth === 0) {
          const candidate = str.slice(start, i + 1);
          try {
            return JSON.parse(candidate);
          } catch {
            break;
          }
        }
      }
    }
  }
  return undefined;
}

function parseStructuredJson(rawText, providerLabel) {
  const trimmed = String(rawText || '').trim();
  const cleaned = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch (directErr) {
    const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
    if (fenceMatch && fenceMatch[1]) {
      try {
        return JSON.parse(fenceMatch[1].trim());
      } catch {
        // fall through to balanced extraction
      }
    }
    const balanced = extractBalancedJsonBlock(trimmed);
    if (balanced !== undefined) {
      return balanced;
    }
    throw new Error(`無法解析 ${providerLabel} JSON 回應：${directErr.message}`);
  }
}

export function buildBatchTranslateRequest({ cues, sourceLang, targetLang, videoTitle }) {
  const targetName = getTargetLanguageName(targetLang);
  const inputLines = cues.map((c) => ({ id: c.id, text: c.text }));
  const firstId = inputLines[0]?.id ?? 0;
  const lastId = inputLines[inputLines.length - 1]?.id ?? 0;

  const prompt = [
    `You are a subtitle translator helping a learner understand a video.`,
    videoTitle ? `Video title: ${videoTitle}` : '',
    `Source language: ${sourceLang || 'auto-detect'}`,
    `Target language: ${targetName}`,
    '',
    'Strict alignment rules:',
    `- There are exactly ${inputLines.length} input cues (ids ${firstId}..${lastId}). Return EXACTLY ${inputLines.length} items with the EXACT SAME integer id in the EXACT SAME order.`,
    '- Each cue is one timed subtitle fragment (it may begin or end mid-sentence). Translate ONLY the words belonging to that cue\'s "text" so every line aligns 1-to-1 with its audio timestamp.',
    '- Use adjacent cues ONLY to understand context, pronouns, and terminology. NEVER shift phrases across adjacent ids, NEVER merge two ids, and NEVER renumber ids starting from 0.',
    '- Keep translation natural and concise for subtitle reading; no notes or explanations.',
    getTargetLangStyleRule(targetLang),
    '',
    'Input JSON:',
    JSON.stringify(inputLines),
  ]
    .filter(Boolean)
    .join('\n');

  return {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.15,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          translations: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                id: { type: 'INTEGER' },
                text: { type: 'STRING' },
              },
              required: ['id', 'text'],
            },
          },
        },
        required: ['translations'],
      },
    },
  };
}

/**
 * Strictly validates LLM batch translation outputs against the exact cue ids requested.
 * Prevents out-of-range ids from overwriting earlier batches, detects 0/1-based counter resets
 * when item count matches 1-to-1, and flags severe id-drift / duplicate-id batches for split retry.
 */
export function validateBatchTranslations(requestedCues, rawItems) {
  const req = Array.isArray(requestedCues)
    ? requestedCues.filter((c) => c && Number.isInteger(Number(c.id)))
    : [];
  const items = Array.isArray(rawItems) ? rawItems : [];
  if (req.length === 0 || items.length === 0) {
    return { translations: {}, matchedCount: 0, requestedCount: req.length, needsSplitRetry: false };
  }

  const reqIds = req.map((c) => Number(c.id));
  const reqIdSet = new Set(reqIds);

  const parsed = [];
  for (const item of items) {
    const rawId = item?.id;
    if (rawId === null || rawId === undefined || rawId === '' || typeof rawId === 'boolean') {
      continue;
    }
    const id = Number(rawId);
    const text = typeof item?.text === 'string' ? item.text.trim() : '';
    if (Number.isInteger(id) && text) {
      parsed.push({ id, text });
    }
  }

  const translations = {};
  const seenValid = new Set();
  let duplicateValid = 0;
  let outOfRange = 0;
  let outOfOrder = 0;
  let lastValidPos = -1;
  const reqPos = new Map(reqIds.map((id, idx) => [id, idx]));

  for (const p of parsed) {
    if (!reqIdSet.has(p.id)) {
      outOfRange++;
      continue;
    }
    if (seenValid.has(p.id)) {
      duplicateValid++;
      continue;
    }
    seenValid.add(p.id);
    const pos = reqPos.get(p.id);
    if (pos < lastValidPos) outOfOrder++;
    lastValidPos = pos;
    translations[p.id] = p.text;
  }

  // Safe recovery: LLM translated all N items in exact order but reset id counter to 0..N-1 or 1..N
  if (
    seenValid.size === 0 &&
    parsed.length === req.length &&
    outOfRange === parsed.length
  ) {
    const isZeroBased = parsed.every((p, idx) => p.id === idx);
    const isOneBased = parsed.every((p, idx) => p.id === idx + 1);
    if (isZeroBased || isOneBased) {
      const remapped = {};
      for (let i = 0; i < req.length; i++) {
        remapped[reqIds[i]] = parsed[i].text;
      }
      return {
        translations: remapped,
        matchedCount: req.length,
        requestedCount: req.length,
        remapped: true,
        needsSplitRetry: false,
      };
    }
  }

  const matchedCount = Object.keys(translations).length;
  // Detect likely internal shift / merge / drop when batch has >= 6 cues
  const tooManyDuplicates = req.length >= 6 && duplicateValid >= 2;
  const tooManyOutOfRange = req.length >= 6 && outOfRange >= Math.max(2, Math.ceil(req.length * 0.25));
  const severeDrop = req.length >= 6 && matchedCount < Math.ceil(req.length * 0.75);
  const scrambledOrder = req.length >= 6 && outOfOrder >= Math.max(2, Math.ceil(req.length * 0.25));
  const needsSplitRetry =
    tooManyDuplicates || tooManyOutOfRange || severeDrop || scrambledOrder;

  return {
    translations: needsSplitRetry && req.length > 8 ? {} : translations,
    matchedCount,
    requestedCount: req.length,
    duplicateValid,
    outOfRange,
    needsSplitRetry,
  };
}

export function buildWordLookupRequest({
  word,
  sentence,
  prevSentence,
  nextSentence,
  sourceLang,
  targetLang,
}) {
  const targetName = getTargetLanguageName(targetLang);
  const contextLines = [
    prevSentence ? `Previous line: ${prevSentence}` : '',
    `Current line: ${sentence}`,
    nextSentence ? `Next line: ${nextSentence}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const targetText = String(word || '').trim();
  const isPhrase = /\s/.test(targetText);

  const prompt = isPhrase
    ? [
        `Concise phrase/idiom dictionary for a language learner watching a video. Explain everything in ${targetName}.`,
        `Selected phrase: "${targetText}" (${sourceLang || 'auto'})`,
        contextLines,
        'Strict rules:',
        `- word: return the exact selected phrase "${targetText}".`,
        `- lemma: canonical/dictionary pattern of this phrase (e.g. "in a row", "take sth for granted").`,
        `- pos: short category in ${targetName} (e.g. 片語, 慣用語, 句型, 固定搭配).`,
        `- meaningInContext: give ONLY the crisp meaning of THIS phrase in context (e.g. "連續地、接連不斷"). NEVER translate the whole sentence.`,
        '- nuance: 1 crisp line explaining tone, grammar pattern, or how native speakers use this phrase.',
        '- commonMeanings: 1-3 short equivalent expressions or nuances.',
        '- examples: write 3 BRAND-NEW, short everyday example sentences naturally using this phrase in different contexts. NEVER copy or repeat the current subtitle.',
      ].join('\n')
    : [
        `Concise word dictionary for a YouTube learner. Explain everything in ${targetName}.`,
        `Clicked word: "${targetText}" (${sourceLang || 'auto'})`,
        contextLines,
        'Strict rules:',
        `- pos: short part of speech written in ${targetName} (e.g. 動詞, 名詞, 形容詞, 副詞).`,
        '- meaningInContext: give ONLY the short meaning of THIS clicked word (2-10 chars, e.g. "結交了…呢"). NEVER translate the whole sentence.',
        '- nuance: 1 crisp line. For Korean/Japanese inflected words, show brief breakdown (e.g. "사귀다(交朋友) + 었(過去式) + 지(自問語氣)").',
        '- commonMeanings: 1-3 short dictionary meanings of the base lemma.',
        '- examples: write 3 BRAND-NEW, short everyday example sentences showing natural usages of this word/lemma in different contexts. NEVER copy or repeat the current subtitle.',
      ].join('\n');

  return {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.25,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          word: { type: 'STRING' },
          lemma: { type: 'STRING' },
          phonetic: { type: 'STRING' },
          pos: { type: 'STRING' },
          meaningInContext: { type: 'STRING' },
          commonMeanings: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
          nuance: { type: 'STRING' },
          examples: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                original: { type: 'STRING' },
                translation: { type: 'STRING' },
              },
              required: ['original', 'translation'],
            },
          },
        },
        required: [
          'word',
          'lemma',
          'phonetic',
          'pos',
          'meaningInContext',
          'commonMeanings',
          'nuance',
          'examples',
        ],
      },
    },
  };
}

export function buildSentenceExplainRequest({
  sentence,
  prevSentence,
  nextSentence,
  translation,
  sourceLang,
  targetLang,
}) {
  return buildContextChatRequest({
    word: '',
    sentence,
    prevSentence,
    nextSentence,
    translation,
    sourceLang,
    targetLang,
    history: [{ role: 'user', text: getSentenceExplainPrompt(targetLang) }],
  });
}

export function buildContextChatRequest({
  word,
  sentence,
  prevSentence,
  nextSentence,
  translation,
  sourceLang,
  targetLang,
  history = [],
}) {
  const targetName = getTargetLanguageName(targetLang);
  const contextBlock = [
    `Source language: ${sourceLang || 'auto-detect'}`,
    word ? `Focused word: "${word}"` : '',
    prevSentence ? `Previous line: ${prevSentence}` : '',
    sentence ? `Current subtitle: ${sentence}` : '',
    translation ? `Subtitle translation: ${translation}` : '',
    nextSentence ? `Next line: ${nextSentence}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const systemText = [
    `You are a sharp, friendly language tutor inside a YouTube subtitle player.`,
    `Always answer in ${targetName}.`,
    'Style rules:',
    '- Answer the user directly in the first sentence. Keep replies short, clear, and scannable.',
    '- Use short bullet points only when helpful; avoid long textbook walls of text.',
    '- Always ground your answer in the exact YouTube subtitle context below.',
    '',
    'Current video context:',
    contextBlock,
  ].join('\n');

  let contents = (Array.isArray(history) ? history : [])
    .filter((m) => m && typeof m.text === 'string' && m.text.trim())
    .slice(-12)
    .map((m) => ({
      role: m.role === 'model' ? 'model' : 'user',
      parts: [{ text: m.text.trim() }],
    }));

  while (contents.length > 0 && contents[0].role !== 'user') {
    contents.shift();
  }
  if (contents.length === 0) {
    contents = [
      {
        role: 'user',
        parts: [{ text: getSentenceExplainPrompt(targetLang) }],
      },
    ];
  }

  return {
    systemInstruction: {
      parts: [{ text: systemText }],
    },
    contents,
    generationConfig: {
      temperature: 0.4,
    },
  };
}

function extractGeminiCandidateText(apiResponse) {
  if (apiResponse?.error) {
    const err = new Error(apiResponse.error.message || 'Gemini API 回傳錯誤');
    err.apiCode = apiResponse.error.code || 0;
    err.apiStatus = apiResponse.error.status || '';
    throw err;
  }
  if (apiResponse?.promptFeedback?.blockReason) {
    throw new Error(`Gemini 拒絕生成內容（原因：${apiResponse.promptFeedback.blockReason}）`);
  }
  const candidate = apiResponse?.candidates?.[0];
  if (!candidate) {
    throw new Error('Gemini 沒有回傳內容，請稍後重試。');
  }
  const finishReason = String(candidate.finishReason || '').toUpperCase();
  if (
    finishReason === 'SAFETY' ||
    finishReason === 'RECITATION' ||
    finishReason === 'PROHIBITED_CONTENT' ||
    finishReason === 'BLOCKLIST'
  ) {
    throw new Error(`Gemini 內容被安全過濾攔截（原因：${finishReason}）`);
  }
  if (finishReason === 'MAX_TOKENS') {
    throw new Error('Gemini 回應超過長度上限而被截斷（MAX_TOKENS），請縮減批次或重試。');
  }
  const parts = candidate?.content?.parts;
  const rawText = Array.isArray(parts)
    ? parts
        .filter((p) => p && p.thought !== true && typeof p.text === 'string')
        .map((p) => p.text)
        .join('')
        .trim()
    : '';
  if (!rawText) {
    throw new Error(`Gemini 回傳為空（原因：${finishReason || 'UNKNOWN'}）`);
  }
  return rawText;
}

export function parseGeminiTextResponse(apiResponse) {
  return extractGeminiCandidateText(apiResponse);
}

export function buildTranscribeVideoChunkRequest({
  videoUrl,
  startSec,
  endSec,
  spokenLang = 'auto',
  targetLang = 'zh-Hant',
  videoTitle = '',
  fps = 1.0,
  anchorCues = [],
  anchorLang = '',
}) {
  const safeStart = Math.max(0, Math.floor(startSec || 0));
  const safeEnd = Math.max(safeStart + 5, Math.ceil(endSec || safeStart + 45));
  const clipDur = safeEnd - safeStart;
  const targetName = getTargetLanguageName(targetLang);
  const langInstruction =
    spokenLang && spokenLang !== 'auto'
      ? `Primary spoken language to transcribe: ${getTranscribeLanguageName(spokenLang)} (${spokenLang}).`
      : 'Detect the primary spoken language automatically and return its ISO 639-1 code in detectedLang (e.g. "ko", "ja", "en").';

  const hasAnchors = Array.isArray(anchorCues) && anchorCues.length > 0;
  const anchorSection = hasAnchors
    ? [
        '',
        `TIMING ANCHORS FROM EXISTING OFFICIAL SUBTITLES (${anchorLang || 'reference'}, hand-timed to ~0.1s, relative to clip start 0..${clipDur}s):`,
        JSON.stringify(anchorCues),
        'Anchor alignment rules:',
        '- Treat the anchor startSec/endSec above as your high-precision time ruler so your timestamps never drift.',
        '- Align each spoken utterance to its matching anchor time window (you may split/add cues for unsubtitled quick reactions or fine-tune by <=0.5s if speech clearly starts/ends slightly earlier or later).',
        '- NEVER translate from the anchor text — always transcribe the ACTUAL spoken audio (and verify spelling/names against burned-in on-screen captions).',
      ].join('\n')
    : '';

  const prompt = [
    'You are an expert subtitle transcriber for language learners watching a YouTube video.',
    videoTitle ? `Video title: ${videoTitle}` : '',
    langInstruction,
    `Target translation language: ${targetName}`,
    '',
    `IMPORTANT TIMING RULE: This video segment has been clipped to ${clipDur} seconds (from ${safeStart}s to ${safeEnd}s of the full video).`,
    `Output startSec and endSec as numbers in seconds RELATIVE TO THE START OF THIS CLIP (between 0 and ${clipDur}, to 1 decimal place like 2.4).`,
    anchorSection,
    '',
    'Transcription rules:',
    '- Transcribe every spoken utterance accurately in its original spoken language (keep natural speech, slang, and speaker nuance).',
    '- If there are burned-in on-screen captions matching the speech (e.g., Korean/Japanese variety show captions), use them to verify exact spelling, names, and slang.',
    '- Keep each subtitle cue concise (1 short sentence or clause, roughly 1.5–4.5 seconds) so it is comfortable for shadowing and clicking words.',
    '- Translate each cue naturally into the target language in the "translation" field.',
    '- Skip pure silence or background music with no speech. Do NOT fabricate dialogue.',
    '- Ensure cues are strictly ordered in time and non-overlapping (0 <= startSec < endSec <= ' +
      clipDur +
      ').',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    contents: [
      {
        role: 'user',
        parts: [
          {
            fileData: {
              fileUri: videoUrl,
              mimeType: 'video/*',
            },
            videoMetadata: {
              startOffset: `${safeStart}s`,
              endOffset: `${safeEnd}s`,
              fps,
            },
          },
          { text: prompt },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.15,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          detectedLang: { type: 'STRING' },
          cues: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                startSec: { type: 'NUMBER' },
                endSec: { type: 'NUMBER' },
                text: { type: 'STRING' },
                translation: { type: 'STRING' },
              },
              required: ['startSec', 'endSec', 'text', 'translation'],
            },
          },
        },
        required: ['detectedLang', 'cues'],
      },
    },
  };
}

export function buildLockedTranscribeChunkRequest({
  videoUrl,
  clipStartSec,
  clipEndSec,
  lockedCues = [],
  spokenLang = 'auto',
  targetLang = 'zh-Hant',
  videoTitle = '',
  fps = 1.0,
  anchorLang = '',
}) {
  const safeStart = Math.max(0, Math.floor(clipStartSec || 0));
  const safeEnd = Math.max(safeStart + 5, Math.ceil(clipEndSec || safeStart + 45));
  const targetName = getTargetLanguageName(targetLang);
  const langInstruction =
    spokenLang && spokenLang !== 'auto'
      ? `Original spoken language to transcribe: ${getTranscribeLanguageName(spokenLang)} (${spokenLang}).`
      : 'Detect the primary spoken language automatically and return its ISO 639-1 code in detectedLang (e.g. "ko", "ja", "en").';

  const slots = lockedCues.map((c) => ({
    id: c.id,
    approxOffset: `${Math.max(0, Math.round(((c.startMs / 1000) - safeStart) * 10) / 10)}s-${Math.max(
      0,
      Math.round(((c.endMs / 1000) - safeStart) * 10) / 10
    )}s`,
    ref: c.text,
  }));

  const prompt = [
    'You are an expert subtitle transcriber filling in original spoken-language subtitles onto LOCKED official subtitle time slots.',
    videoTitle ? `Video title: ${videoTitle}` : '',
    langInstruction,
    `Target translation language: ${targetName}`,
    '',
    `Below are the exact official subtitle slots (${anchorLang || 'reference'}) for this clip. Their timestamps are FIXED in our app.`,
    'Your ONLY job is to listen to the actual spoken audio (and read burned-in on-screen captions when they match speech/captions) and fill in the exact ORIGINAL spoken text for each slot id.',
    '',
    'Strict rules:',
    '- Return one item for EVERY input slot id, keeping the EXACT same integer id. Never invent, skip, or reorder ids.',
    '- Do NOT back-translate blindly from "ref" — listen to the actual spoken words & read on-screen native captions for accurate spelling, slang, and member names.',
    '- Use "ref" and "approxOffset" to know WHICH moment in the clip corresponds to each id.',
    '- Fill "text" with the original spoken/on-screen native language line (e.g., Korean hangul).',
    '- Fill "translation" with a concise, natural translation in the target language matching that spoken line.',
    '- If a slot is pure sound effect / music / silence with no words, keep a short tag like "[音樂]" or empty string.',
    '',
    'Locked subtitle slots JSON:',
    JSON.stringify(slots),
  ]
    .filter(Boolean)
    .join('\n');

  return {
    contents: [
      {
        role: 'user',
        parts: [
          {
            fileData: {
              fileUri: videoUrl,
              mimeType: 'video/*',
            },
            videoMetadata: {
              startOffset: `${safeStart}s`,
              endOffset: `${safeEnd}s`,
              fps,
            },
          },
          { text: prompt },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.15,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          detectedLang: { type: 'STRING' },
          items: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                id: { type: 'INTEGER' },
                text: { type: 'STRING' },
                translation: { type: 'STRING' },
              },
              required: ['id', 'text', 'translation'],
            },
          },
        },
        required: ['detectedLang', 'items'],
      },
    },
  };
}

export function mergeLockedTranscribedChunk(lockedCues, items) {
  if (!Array.isArray(lockedCues) || lockedCues.length === 0) return [];
  const byId = new Map();
  if (Array.isArray(items)) {
    for (const item of items) {
      if (item && item.id !== null && item.id !== undefined && item.id !== '') {
        const id = Number(item.id);
        if (Number.isFinite(id)) {
          byId.set(id, item);
        }
      }
    }
  }

  const result = [];
  for (const slot of lockedCues) {
    const matched = byId.get(Number(slot.id));
    const nativeText = typeof matched?.text === 'string' ? matched.text.trim() : '';
    const transText = typeof matched?.translation === 'string' ? matched.translation.trim() : '';
    const finalText = nativeText || slot.text || '';
    if (!finalText) continue;

    const finalTranslation = transText || (nativeText ? slot.text || '' : '');
    result.push({
      startMs: slot.startMs,
      endMs: slot.endMs,
      text: finalText,
      translation: finalTranslation,
      translationSource: finalTranslation ? 'gemini' : '',
    });
  }
  return result;
}

export function normalizeTranscribedChunk(rawCues, chunkStartSec, chunkEndSec) {
  if (!Array.isArray(rawCues) || rawCues.length === 0) return [];
  const startSec = Math.max(0, Number(chunkStartSec) || 0);
  const endSec = Math.max(startSec + 1, Number(chunkEndSec) || startSec + 120);
  const clipDur = endSec - startSec;

  const validRaw = rawCues.filter(
    (c) =>
      c &&
      typeof c.startSec === 'number' &&
      Number.isFinite(c.startSec) &&
      typeof c.text === 'string' &&
      c.text.trim().length > 0
  );
  if (validRaw.length === 0) return [];

  // Detect if the model returned absolute video seconds instead of relative clip seconds
  let looksAbsolute = false;
  if (startSec >= 15) {
    const insideAbsCount = validRaw.filter(
      (c) => c.startSec >= startSec - 2 && c.startSec <= endSec + 2
    ).length;
    const insideRelCount = validRaw.filter(
      (c) => c.startSec >= -0.5 && c.startSec <= clipDur + 2
    ).length;
    if (insideAbsCount > insideRelCount) {
      looksAbsolute = true;
    } else if (
      insideAbsCount === insideRelCount &&
      insideAbsCount > 0 &&
      validRaw.every((c) => c.startSec >= startSec && c.startSec <= endSec)
    ) {
      looksAbsolute = true;
    }
  }

  const minMs = Math.round(startSec * 1000);
  const maxMs = Math.round(endSec * 1000);

  const normalized = validRaw
    .map((c) => {
      const baseStartSec = looksAbsolute ? c.startSec : startSec + c.startSec;
      const rawEnd =
        typeof c.endSec === 'number' && Number.isFinite(c.endSec) && c.endSec > c.startSec
          ? c.endSec
          : c.startSec + 2.5;
      const baseEndSec = looksAbsolute ? rawEnd : startSec + rawEnd;

      const sMs = Math.max(minMs, Math.min(maxMs - 400, Math.round(baseStartSec * 1000)));
      const eMs = Math.min(maxMs, Math.max(sMs + 400, Math.round(baseEndSec * 1000)));
      const translation = typeof c.translation === 'string' ? c.translation.trim() : '';

      return {
        startMs: sMs,
        endMs: eMs,
        text: c.text.trim(),
        translation,
        translationSource: translation ? 'gemini' : '',
      };
    })
    .sort((a, b) => a.startMs - b.startMs);

  // Clamp overlaps cleanly
  for (let i = 0; i < normalized.length - 1; i++) {
    if (
      normalized[i + 1].startMs > normalized[i].startMs &&
      normalized[i].endMs > normalized[i + 1].startMs
    ) {
      normalized[i].endMs = Math.min(normalized[i].endMs, normalized[i + 1].startMs);
    }
  }

  return normalized;
}

export function parseGeminiJsonResponse(apiResponse) {
  const rawText = extractGeminiCandidateText(apiResponse);
  return parseStructuredJson(rawText, 'Gemini');
}

export function classifyGeminiError(status, message = '') {
  const raw = String(message || '');
  const lower = raw.toLowerCase();
  if (status === 400 && (lower.includes('api key') || lower.includes('api_key'))) {
    return {
      code: 'INVALID_KEY',
      message: 'API Key 無效，請點擊擴充功能圖示檢查設定。',
    };
  }
  if (
    (status === 400 || status === 403 || status === 404) &&
    /\b(?:video|youtube|private|unplayable|file_?data|file_?uri|uri)\b/i.test(raw)
  ) {
    return {
      code: 'VIDEO_UNSUPPORTED',
      message: 'Gemini 無法讀取這支影片（可能是私人／會員／年齡限制影片，或所選模型不支援影音輸入）。',
    };
  }
  if (status === 401 || status === 403) {
    return {
      code: 'AUTH_ERROR',
      message: 'API Key 權限不足或已失效，請到 Google AI Studio 確認。',
    };
  }
  if (status === 404 || lower.includes('not found') || lower.includes('not supported')) {
    return {
      code: 'MODEL_NOT_FOUND',
      message: '找不到所選的 Gemini 模型，請在設定中點「刷新可用模型」切換。',
    };
  }
  if (
    status === 429 ||
    /\brate[\s_-]*limit|\bquota\b|\btoo many requests\b/i.test(raw)
  ) {
    return {
      code: 'RATE_LIMITED',
      message: '已達 Gemini 免費額度速率上限，稍等幾秒將自動恢復。',
    };
  }
  return {
    code: 'API_ERROR',
    message: message || `Gemini 請求失敗（HTTP ${status || '未知'}）`,
  };
}

// --- Groq (OpenAI-compatible ultra-fast LPU) protocol helpers ---

function withGroqFastParams(body, modelId) {
  const id = String(modelId || '').toLowerCase();
  if (id.includes('gpt-oss') || id.includes('qwen')) {
    return { ...body, reasoning_effort: 'low' };
  }
  return body;
}

export function applyGroqModelToRequest(body, modelId) {
  const resolvedModel = String(modelId || DEFAULT_GROQ_MODEL).trim() || DEFAULT_GROQ_MODEL;
  const next = { ...(body || {}), model: resolvedModel };
  delete next.reasoning_effort;
  return withGroqFastParams(next, resolvedModel);
}

function dedupeModelIds(models) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(models) ? models : []) {
    const id = String(raw || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * Builds an ordered multi-model & cross-provider failover route plan.
 * Keeps latency low by trying at most `maxPrimaryModelsBeforeCrossProvider` models
 * on the primary provider before failing over to the backup provider (if its key is configured),
 * while still retaining remaining primary-provider models as a final reserve.
 */
export function buildAiFallbackPlan({
  provider = 'gemini',
  geminiApiKey = '',
  geminiModel = DEFAULT_MODEL,
  groqApiKey = '',
  groqModel = DEFAULT_GROQ_MODEL,
  allowCrossProvider = true,
  forceGemini = false,
  maxPrimaryModelsBeforeCrossProvider = 3,
} = {}) {
  const hasGemini = Boolean(String(geminiApiKey || '').trim());
  const hasGroq = !forceGemini && Boolean(String(groqApiKey || '').trim());
  const primaryProvider = forceGemini ? 'gemini' : provider === 'groq' ? 'groq' : 'gemini';

  const geminiModels = dedupeModelIds([
    String(geminiModel || DEFAULT_MODEL).trim() || DEFAULT_MODEL,
    ...GEMINI_FALLBACK_MODELS,
  ]);
  const rawGroqModel = String(groqModel || '').trim();
  // When failing over from Gemini to Groq, avoid letting the legacy 'openai/gpt-oss-20b' default
  // cut ahead of higher-quality CJK translation models (Qwen 3.8 27B / GPT-OSS 120B).
  const groqPreferredFirst =
    primaryProvider === 'gemini' && (!rawGroqModel || rawGroqModel === 'openai/gpt-oss-20b')
      ? DEFAULT_GROQ_MODEL
      : rawGroqModel || DEFAULT_GROQ_MODEL;
  const groqModels = dedupeModelIds([groqPreferredFirst, ...GROQ_FALLBACK_MODELS]);

  const primaryList =
    primaryProvider === 'groq'
      ? hasGroq
        ? groqModels.map((model) => ({ provider: 'groq', model }))
        : []
      : hasGemini
        ? geminiModels.map((model) => ({ provider: 'gemini', model }))
        : [];

  const secondaryList =
    !allowCrossProvider || forceGemini
      ? []
      : primaryProvider === 'groq'
        ? hasGemini
          ? geminiModels.map((model) => ({ provider: 'gemini', model }))
          : []
        : hasGroq
          ? groqModels.map((model) => ({ provider: 'groq', model }))
          : [];

  const splitAt = Math.max(1, Number(maxPrimaryModelsBeforeCrossProvider) || 3);
  const ordered =
    secondaryList.length > 0
      ? [
          ...primaryList.slice(0, splitAt),
          ...secondaryList,
          ...primaryList.slice(splitAt),
        ]
      : primaryList;

  return ordered.map((route, idx) => ({
    ...route,
    isPrimary: idx === 0 && route.provider === primaryProvider,
  }));
}

/**
 * Classifies a failed AI route response into a failover action and cooldown duration.
 */
export function classifyFallbackAction(result) {
  if (!result || result.ok) {
    return { action: 'abort', cooldownMs: 0 };
  }
  const code = String(result.errorCode || '').toUpperCase();
  const status = Number(result.httpStatus ?? result.status ?? 0) || 0;
  const msg = String(result.error || result.rawError || '');

  if (code === 'NO_API_KEY' || code === 'INVALID_KEY' || code === 'AUTH_ERROR') {
    return { action: 'skip_provider', cooldownMs: 0 };
  }
  if (code === 'VIDEO_UNSUPPORTED') {
    return { action: 'abort', cooldownMs: 0 };
  }
  if (code === 'PARSE_ERROR') {
    if (/安全過濾|拒絕生成|SAFETY|RECITATION|PROHIBITED_CONTENT|CONTENT_FILTER|BLOCKLIST/i.test(msg)) {
      return { action: 'abort', cooldownMs: 0 };
    }
    return { action: 'next_route', cooldownMs: 15000 };
  }
  if (code === 'RATE_LIMITED' || status === 429) {
    const retrySec = Math.max(15, Math.min(120, Number(result.retryAfterSec) || 45));
    return { action: 'next_route', cooldownMs: retrySec * 1000 };
  }
  if (code === 'MODEL_NOT_FOUND' || status === 404) {
    return { action: 'next_route', cooldownMs: 10 * 60 * 1000 };
  }
  if (
    status >= 500 ||
    /\b(?:500|502|503|504)\b|overloaded|unavailable|high demand|capacity|temporarily|try again later|internal error/i.test(
      msg
    )
  ) {
    return { action: 'next_route', cooldownMs: 60000 };
  }
  if (
    code === 'NETWORK_ERROR' ||
    /逾時|timeout|timed out|failed to fetch|network|econnreset|socket/i.test(msg)
  ) {
    return { action: 'next_route', cooldownMs: 45000 };
  }
  return { action: 'abort', cooldownMs: 0 };
}

/**
 * Lightweight in-memory circuit breaker that puts degraded routes on a short cooldown
 * so consecutive subtitle translation batches skip congested models immediately.
 */
export function createAiRouteHealthTracker({ now = () => Date.now() } = {}) {
  const cooldownUntil = new Map();
  const keyOf = (provider, model) => `${provider}::${model}`;

  function prune(ts) {
    for (const [k, exp] of cooldownUntil.entries()) {
      if (exp <= ts) cooldownUntil.delete(k);
    }
  }

  return {
    markUnhealthy(provider, model, cooldownMs) {
      const ms = Number(cooldownMs) || 0;
      if (!provider || !model || ms <= 0) return;
      const ts = now();
      prune(ts);
      const nextExp = ts + ms;
      const prevExp = cooldownUntil.get(keyOf(provider, model)) || 0;
      if (nextExp > prevExp) {
        cooldownUntil.set(keyOf(provider, model), nextExp);
      }
    },
    markHealthy(provider, model) {
      if (!provider || !model) return;
      cooldownUntil.delete(keyOf(provider, model));
    },
    getRemainingCooldownMs(provider, model) {
      const ts = now();
      const exp = cooldownUntil.get(keyOf(provider, model)) || 0;
      if (exp <= ts) {
        cooldownUntil.delete(keyOf(provider, model));
        return 0;
      }
      return exp - ts;
    },
    selectRoutes(routes) {
      const list = Array.isArray(routes) ? routes : [];
      if (list.length === 0) return [];
      const ts = now();
      prune(ts);
      const healthy = [];
      const cooling = [];
      for (const route of list) {
        const exp = cooldownUntil.get(keyOf(route.provider, route.model)) || 0;
        if (exp > ts) {
          cooling.push({ route, exp });
        } else {
          healthy.push(route);
        }
      }
      if (healthy.length > 0) return healthy;
      cooling.sort((a, b) => a.exp - b.exp);
      return [cooling[0].route];
    },
    clear() {
      cooldownUntil.clear();
    },
  };
}

export function buildGroqBatchTranslateRequest({
  cues,
  sourceLang,
  targetLang,
  videoTitle,
  model,
}) {
  const targetName = getTargetLanguageName(targetLang);
  const inputLines = cues.map((c) => ({ id: c.id, text: c.text }));
  const firstId = inputLines[0]?.id ?? 0;
  const lastId = inputLines[inputLines.length - 1]?.id ?? 0;

  const sysPrompt = [
    `You are a subtitle translator for video language learners. Translate into natural, concise ${targetName}.`,
    getTargetLangStyleRule(targetLang),
    'Output ONLY a valid JSON object matching: {"translations":[{"id":0,"text":"..."}]}.',
    `Return EXACTLY ${inputLines.length} items with the EXACT same integer ids (${firstId}..${lastId}) in the exact same order.`,
    'Each cue is a timed fragment (may start/end mid-sentence). Translate ONLY that cue\'s words 1-to-1; use neighbors only for context, NEVER shift text across ids, merge ids, or renumber from 0.',
  ]
    .filter(Boolean)
    .join('\n');

  const userPrompt = [
    videoTitle ? `Video: ${videoTitle}` : '',
    `Source language: ${sourceLang || 'auto'}`,
    'Input JSON:',
    JSON.stringify(inputLines),
  ]
    .filter(Boolean)
    .join('\n');

  const resolvedModel = model || DEFAULT_GROQ_MODEL;
  return withGroqFastParams(
    {
      model: resolvedModel,
      temperature: 0.15,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: sysPrompt },
        { role: 'user', content: userPrompt },
      ],
    },
    resolvedModel
  );
}

export function buildGroqWordLookupRequest({
  word,
  sentence,
  prevSentence,
  nextSentence,
  sourceLang,
  targetLang,
  model,
}) {
  const targetName = getTargetLanguageName(targetLang);
  const contextLines = [
    prevSentence ? `Previous line: ${prevSentence}` : '',
    `Current line: ${sentence}`,
    nextSentence ? `Next line: ${nextSentence}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const targetText = String(word || '').trim();
  const isPhrase = /\s/.test(targetText);

  const sysPrompt = isPhrase
    ? [
        `You are a concise phrase/idiom dictionary for video language learners. Write all explanations in ${targetName}.`,
        'Output ONLY valid JSON with exact keys:',
        '{"word":"string","lemma":"string","phonetic":"string","pos":"string","meaningInContext":"string","commonMeanings":["string"],"nuance":"string","examples":[{"original":"string","translation":"string"}]}',
        'Strict rules:',
        `- pos: short category in ${targetName} (e.g. 片語, 慣用語, 句型).`,
        '- meaningInContext: ONLY the crisp meaning of THIS selected phrase as a whole. NEVER translate the whole sentence.',
        '- nuance: 1 short line on tone or grammar pattern.',
        '- commonMeanings: 1-3 short meanings of this phrase.',
        '- examples: 3 BRAND-NEW short everyday sentences naturally using this phrase with translations. NEVER copy the current subtitle.',
      ].join('\n')
    : [
        `You are a concise word dictionary for YouTube language learners. Write all explanations in ${targetName}.`,
        'Output ONLY valid JSON with exact keys:',
        '{"word":"string","lemma":"string","phonetic":"string","pos":"string","meaningInContext":"string","commonMeanings":["string"],"nuance":"string","examples":[{"original":"string","translation":"string"}]}',
        'Strict rules:',
        `- pos: short part of speech in ${targetName} (e.g. 動詞, 名詞, 形容詞).`,
        '- meaningInContext: ONLY the short meaning of THIS clicked word (2-10 chars). NEVER translate the whole sentence.',
        '- nuance: 1 short line. For Korean/Japanese inflected words, break down stem + endings.',
        '- commonMeanings: 1-3 short meanings of the base lemma.',
        '- examples: 3 BRAND-NEW short everyday sentences in the source language with translations. NEVER copy the current subtitle.',
      ].join('\n');

  const userPrompt = `${isPhrase ? 'Selected phrase' : 'Clicked word'}: "${targetText}" (${sourceLang || 'auto'})\n${contextLines}`;

  const resolvedModel = model || DEFAULT_GROQ_MODEL;
  return withGroqFastParams(
    {
      model: resolvedModel,
      temperature: 0.25,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: sysPrompt },
        { role: 'user', content: userPrompt },
      ],
    },
    resolvedModel
  );
}

export function buildGroqSentenceExplainRequest({
  sentence,
  prevSentence,
  nextSentence,
  translation,
  sourceLang,
  targetLang,
  model,
}) {
  return buildGroqContextChatRequest({
    word: '',
    sentence,
    prevSentence,
    nextSentence,
    translation,
    sourceLang,
    targetLang,
    history: [{ role: 'user', text: getSentenceExplainPrompt(targetLang) }],
    model,
  });
}

export function buildGroqContextChatRequest({
  word,
  sentence,
  prevSentence,
  nextSentence,
  translation,
  sourceLang,
  targetLang,
  history = [],
  model,
}) {
  const targetName = getTargetLanguageName(targetLang);
  const contextBlock = [
    `Source language: ${sourceLang || 'auto-detect'}`,
    word ? `Focused word: "${word}"` : '',
    prevSentence ? `Previous line: ${prevSentence}` : '',
    sentence ? `Current subtitle: ${sentence}` : '',
    translation ? `Subtitle translation: ${translation}` : '',
    nextSentence ? `Next line: ${nextSentence}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const systemText = [
    `You are a sharp, friendly language tutor inside a YouTube subtitle player. Always answer in ${targetName}.`,
    'Answer directly in the first sentence. Keep replies short, clear, and scannable.',
    '',
    'Current video context:',
    contextBlock,
  ].join('\n');

  const validHistory = (Array.isArray(history) ? history : [])
    .filter((m) => m && typeof m.text === 'string' && m.text.trim())
    .slice(-12);

  const messages = [{ role: 'system', content: systemText }];
  if (validHistory.length === 0) {
    messages.push({
      role: 'user',
      content: getSentenceExplainPrompt(targetLang),
    });
  } else {
    for (const m of validHistory) {
      messages.push({
        role: m.role === 'model' || m.role === 'assistant' ? 'assistant' : 'user',
        content: m.text.trim(),
      });
    }
  }

  const resolvedModel = model || DEFAULT_GROQ_MODEL;
  return withGroqFastParams(
    {
      model: resolvedModel,
      temperature: 0.4,
      messages,
    },
    resolvedModel
  );
}

export function parseGroqResponse(apiResponse, expectText = false) {
  if (apiResponse?.error) {
    throw new Error(apiResponse.error.message || 'Groq API 回傳錯誤');
  }
  const choice = apiResponse?.choices?.[0];
  const finishReason = String(choice?.finish_reason || '').toLowerCase();
  if (finishReason === 'length') {
    throw new Error('Groq 回應超過長度上限而被截斷（length），請縮減批次或重試。');
  }
  const rawContent = String(choice?.message?.content || '');
  const rawText = rawContent.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  if (!rawText) {
    throw new Error('Groq 沒有回傳內容，請稍後重試。');
  }
  if (expectText) return rawText;

  return parseStructuredJson(rawText, 'Groq');
}

export function classifyGroqError(status, message = '') {
  const lower = String(message || '').toLowerCase();
  if (status === 401 || status === 403 || lower.includes('invalid api key')) {
    return {
      code: 'INVALID_KEY',
      message: 'Groq API Key 無效，請點右上角 SubLite 圖示檢查設定。',
    };
  }
  if (status === 404 || lower.includes('model_not_found') || lower.includes('does not exist')) {
    return {
      code: 'MODEL_NOT_FOUND',
      message: '找不到所選的 Groq 模型，請在設定中點「刷新可用模型」切換。',
    };
  }
  if (status === 429 || lower.includes('rate_limit') || lower.includes('rate limit')) {
    return {
      code: 'RATE_LIMITED',
      message: '已達 Groq 免費速率上限，稍等幾秒將自動恢復。',
    };
  }
  return {
    code: 'API_ERROR',
    message: message || `Groq 請求失敗（HTTP ${status || '未知'}）`,
  };
}

// --- AI Review Mini-Quiz & Everyday Example Generators (Gemini & Groq) ---

export function buildReviewQuizRequest({ items = [], targetLang = 'zh-Hant' }) {
  const targetName = getTargetLanguageName(targetLang);
  const sample = items.slice(0, 8).map((i) => ({
    text: i.text,
    type: i.type || 'word',
    ...(i.formula ? { formula: i.formula } : {}),
    meaning: i.meaning,
    lang: i.lang,
  }));

  const prompt = [
    `Create a fun, practical 3-question multiple-choice quiz to help a learner review their saved vocabulary/expressions.`,
    `Write instructions and explanations in ${targetName}.`,
    'Rules:',
    '- Generate exactly 3 questions using the saved items below.',
    '- Write 100% BRAND-NEW, complete, natural everyday mini-dialogues or fill-in-the-blank sentences in the learning language.',
    '- NEVER quote, copy, or reuse raw video subtitles or fragments.',
    '- Provide 4 short choices (index 0..3) and exact correctIndex.',
    '- Keep explanation crisp (1 short sentence).',
    '',
    'Saved items JSON:',
    JSON.stringify(sample),
  ].join('\n');

  return {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.45,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          questions: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                prompt: { type: 'STRING' },
                hint: { type: 'STRING' },
                choices: { type: 'ARRAY', items: { type: 'STRING' } },
                correctIndex: { type: 'INTEGER' },
                explanation: { type: 'STRING' },
              },
              required: ['prompt', 'hint', 'choices', 'correctIndex', 'explanation'],
            },
          },
        },
        required: ['questions'],
      },
    },
  };
}

export function buildGroqReviewQuizRequest({ items = [], targetLang = 'zh-Hant', model }) {
  const targetName = getTargetLanguageName(targetLang);
  const sample = items.slice(0, 8).map((i) => ({
    text: i.text,
    type: i.type || 'word',
    ...(i.formula ? { formula: i.formula } : {}),
    meaning: i.meaning,
    lang: i.lang,
  }));

  const sysPrompt = [
    `Create a 3-question multiple-choice language review quiz in ${targetName}.`,
    'Output ONLY valid JSON matching:',
    '{"questions":[{"prompt":"string","hint":"string","choices":["a","b","c","d"],"correctIndex":0,"explanation":"string"}]}',
    'Write 100% BRAND-NEW, complete, natural everyday sentences or mini-dialogues. NEVER copy raw video subtitles.',
    'Keep prompts natural and explanations to 1 short sentence.',
  ].join('\n');

  const resolvedModel = model || DEFAULT_GROQ_MODEL;
  return withGroqFastParams(
    {
      model: resolvedModel,
      temperature: 0.45,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: sysPrompt },
        { role: 'user', content: JSON.stringify(sample) },
      ],
    },
    resolvedModel
  );
}

export function buildReviewExamplesRequest({
  item = {},
  targetLang = 'zh-Hant',
  avoidOriginals = [],
}) {
  const targetName = getTargetLanguageName(targetLang);
  const itemType = item?.type === 'grammar' ? 'grammar' : item?.type === 'sentence' ? 'sentence' : 'word';
  const targetText = String(item?.text || '').trim();
  const formula = String(item?.formula || '').trim();
  const meaning = String(item?.meaning || '').trim();
  const lang = String(item?.lang || 'auto').trim() || 'auto';
  const avoidList = (Array.isArray(avoidOriginals) ? avoidOriginals : [])
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .slice(0, 6);

  const typeRule =
    itemType === 'grammar'
      ? `- Target grammar pattern: "${targetText}"${formula && formula !== targetText ? ` (formula: ${formula})` : ''}. Every example MUST naturally use this grammar pattern in everyday spoken language.`
      : itemType === 'sentence'
        ? `- Target expression/sentence idea: "${targetText}". Write 3 clean, complete, natural everyday spoken sentences expressing the same core idiom or meaning (never broken ASR fragments).`
        : `- Target word/phrase: "${targetText}". CRITICAL: Every example sentence MUST include the exact word/phrase "${targetText}" naturally (matching spelling so fill-in-the-blank works cleanly).`;

  const prompt = [
    `You are a practical language coach creating fresh flashcard & cloze review examples.`,
    `Write meanings, nuance, and translations in ${targetName}.`,
    `Learning language: ${lang}.`,
    typeRule,
    meaning ? `- Existing meaning reference: ${meaning}` : '- Provide a concise, natural meaning in ' + targetName + '.',
    '- Generate exactly 3 BRAND-NEW, complete, natural everyday spoken sentences (friends, work, daily life, messaging; 6-16 words in English or concise equivalent).',
    '- Each sentence must be self-contained with proper capitalization and punctuation. NEVER copy raw video captions or incomplete fragments.',
    avoidList.length > 0
      ? `- Do NOT repeat or closely paraphrase these previous sentences: ${JSON.stringify(avoidList)}`
      : '',
    '- Keep nuance to 1 crisp practical sentence (tone/collocation tip). Leave phonetic/pos empty if not applicable.',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.55,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          meaning: { type: 'STRING' },
          phonetic: { type: 'STRING' },
          pos: { type: 'STRING' },
          nuance: { type: 'STRING' },
          examples: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                original: { type: 'STRING' },
                translation: { type: 'STRING' },
              },
              required: ['original', 'translation'],
            },
          },
        },
        required: ['meaning', 'examples'],
      },
    },
  };
}

export function buildGroqReviewExamplesRequest({
  item = {},
  targetLang = 'zh-Hant',
  avoidOriginals = [],
  model,
}) {
  const targetName = getTargetLanguageName(targetLang);
  const itemType = item?.type === 'grammar' ? 'grammar' : item?.type === 'sentence' ? 'sentence' : 'word';
  const targetText = String(item?.text || '').trim();
  const formula = String(item?.formula || '').trim();
  const meaning = String(item?.meaning || '').trim();
  const lang = String(item?.lang || 'auto').trim() || 'auto';
  const avoidList = (Array.isArray(avoidOriginals) ? avoidOriginals : [])
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .slice(0, 6);

  const sysPrompt = [
    `You are a practical language coach creating fresh flashcard & cloze review examples. Write explanations/translations in ${targetName}.`,
    'Output ONLY valid JSON matching:',
    '{"meaning":"string","phonetic":"string","pos":"string","nuance":"string","examples":[{"original":"string","translation":"string"}]}',
    'Rules:',
    '- Generate exactly 3 BRAND-NEW, complete, natural everyday spoken sentences in the learning language.',
    itemType === 'word'
      ? `- CRITICAL: Every example MUST contain the exact target word/phrase "${targetText}" naturally so fill-in-the-blank works.`
      : itemType === 'grammar'
        ? `- Every example MUST naturally demonstrate the grammar pattern "${formula || targetText}".`
        : '- Write 3 clean, complete everyday sentences expressing the same core idiom/meaning (never fragments).',
    '- NEVER copy raw video subtitles or fragments. Keep nuance to 1 crisp sentence.',
  ].join('\n');

  const userPayload = {
    type: itemType,
    text: targetText,
    ...(formula ? { formula } : {}),
    ...(meaning ? { meaning } : {}),
    lang,
    ...(avoidList.length > 0 ? { avoidOriginals: avoidList } : {}),
  };

  const resolvedModel = model || DEFAULT_GROQ_MODEL;
  return withGroqFastParams(
    {
      model: resolvedModel,
      temperature: 0.55,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: sysPrompt },
        { role: 'user', content: JSON.stringify(userPayload) },
      ],
    },
    resolvedModel
  );
}

// --- Video Top 5 Spoken Grammar Extractor & Grammar Scenario Drill (Gemini & Groq) ---

function cleanCaptionLineForPrompt(text) {
  return String(text || '')
    .replace(/(?:^|\s)>>+\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sampleTranscriptForGrammar(cues = [], maxLines = 130) {
  const valid = (Array.isArray(cues) ? cues : [])
    .map((c, idx) => {
      const text = cleanCaptionLineForPrompt(c?.text || '');
      const sec = Math.max(0, Math.floor((Number(c?.startMs) || 0) / 1000));
      return {
        id: c?.id ?? idx,
        sec,
        text,
        translation: cleanCaptionLineForPrompt(c?.translation || ''),
      };
    })
    .filter((c) => c.text.length >= 4 && !/^[\[\(（【][^\]\)）】]{1,24}[\]\)）】]$/.test(c.text));

  if (valid.length <= maxLines) return valid;
  const step = valid.length / maxLines;
  const sampled = [];
  for (let i = 0; i < maxLines; i++) {
    const pick = valid[Math.min(valid.length - 1, Math.floor(i * step))];
    if (pick && (sampled.length === 0 || sampled[sampled.length - 1].id !== pick.id)) {
      sampled.push(pick);
    }
  }
  return sampled;
}

export function buildVideoGrammarExtractRequest({
  cues = [],
  sourceLang = 'auto',
  targetLang = 'zh-Hant',
  videoTitle = '',
}) {
  const targetName = getTargetLanguageName(targetLang);
  const sampled = sampleTranscriptForGrammar(cues, 130);
  const linesText = sampled
    .map(
      (c) =>
        `[id=${c.id}, t=${c.sec}s] ${c.text}${c.translation ? `  || ${c.translation}` : ''}`
    )
    .join('\n');

  const prompt = [
    `You are an engaging spoken-language coach extracting the TOP 3 to 5 most useful, reusable grammar patterns / sentence structures from a real video transcript.`,
    `Explain EVERYTHING in concise, natural ${targetName} (zero textbook jargon, zero long paragraphs).`,
    videoTitle ? `Video: ${videoTitle}` : '',
    `Learning language: ${sourceLang || 'auto-detect'}`,
    'Strict rules:',
    '- Pick 3 to 5 COMPLETELY DISTINCT, reusable grammar structures actually used in the transcript — naturally balancing core grammar (verb tenses/aspects, modals, conditionals, clauses, passives) AND reusable sentence patterns.',
    '- NEVER pick plain vocabulary words, single slang words, or simple verb-noun collocations (e.g. NEVER pick "lowkey", "vibes", "literally", "clearance", "grab coffee"). Every item MUST have a clear reusable grammar formula.',
    '- NEVER output duplicate, overlapping, or variant patterns in the same list (e.g. do NOT output both "going to" and "be going to", or both "used to" and "didn\'t use to"). Pick each pattern from a DIFFERENT subtitle line whenever possible.',
    '- pattern: concise canonical pattern name in the learning language (e.g. "have been + V-ing", "be supposed to", "used to + V", "end up + V-ing", "~(으)ㄹ 것 같다", "~てしまう").',
    `- formula: 1 crisp formula line showing how to plug words in (e.g. "be (not) supposed to + 原形動詞", "have/has been + V-ing").`,
    '- category: MUST be strictly one of:',
    '  * "tense": ONLY core verb tenses & aspects (現在進行/過去/未來/現在完成/過去完成/完成進行, e.g. "have been + V-ing", "had + p.p.", "will be + V-ing", "~고 있다", "~ている"). NEVER put "used to" in "tense"!',
    '  * "modal": modals, semi-modals, obligation, speculation, past habit, honorifics (e.g. "used to + V", "be supposed to", "should have", "might", "-(으)ㄹ 것 같다", "~はず").',
    '  * "conditional": if-clauses, hypotheticals, wishes (e.g. "would have + p.p.", "even if", "~(으)면", "~たら").',
    '  * "clause": relative clauses, noun clauses, conjunction clauses (e.g. "even though", "what + S + V", "~는데", "~のに").',
    '  * "passive": passive voice or causative (e.g. "get + p.p.", "make/let/have + O + V", "~させる").',
    '  * "structure": reusable spoken sentence structures (e.g. "end up + V-ing", "be used to + V-ing", "the more..., the more...").',
    `- grammarTopic: 1 short familiar grammar label in ${targetName} (2-8 chars, e.g. "現在完成進行式", "助動詞・過去習慣", "助動詞・規定", "假設語氣", "關係子句", "高頻句型").`,
    `- meaning: 1 short, intuitive explanation in ${targetName} (<= 24 chars).`,
    `- nuance: 1 short practical tip on spoken tone, common mistake, or when native speakers use it.`,
    '- cueId & timestampSec: MUST match the exact [id=..., t=...s] line where the pattern appears.',
    '- sentence: exact original subtitle line (without >> markers).',
    `- sentenceTranslation: natural ${targetName} translation of that subtitle line.`,
    '- exampleOriginal & exampleTranslation: 1 BRAND-NEW everyday spoken sentence applying the same formula in a different daily situation.',
    '- level: short tag like "高頻口語", "實用句型", "語氣加分".',
    '',
    'Video transcript:',
    linesText,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.3,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          patterns: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                pattern: { type: 'STRING' },
                formula: { type: 'STRING' },
                category: {
                  type: 'STRING',
                  enum: ['tense', 'modal', 'conditional', 'clause', 'passive', 'structure'],
                },
                grammarTopic: { type: 'STRING' },
                meaning: { type: 'STRING' },
                nuance: { type: 'STRING' },
                cueId: { type: 'INTEGER' },
                timestampSec: { type: 'INTEGER' },
                sentence: { type: 'STRING' },
                sentenceTranslation: { type: 'STRING' },
                exampleOriginal: { type: 'STRING' },
                exampleTranslation: { type: 'STRING' },
                level: { type: 'STRING' },
              },
              required: [
                'pattern',
                'formula',
                'category',
                'grammarTopic',
                'meaning',
                'nuance',
                'cueId',
                'timestampSec',
                'sentence',
                'sentenceTranslation',
                'exampleOriginal',
                'exampleTranslation',
                'level',
              ],
            },
          },
        },
        required: ['patterns'],
      },
    },
  };
}

export function buildGroqVideoGrammarExtractRequest({
  cues = [],
  sourceLang = 'auto',
  targetLang = 'zh-Hant',
  videoTitle = '',
  model,
}) {
  const targetName = getTargetLanguageName(targetLang);
  const sampled = sampleTranscriptForGrammar(cues, 110);
  const linesText = sampled
    .map(
      (c) =>
        `[id=${c.id}, t=${c.sec}s] ${c.text}${c.translation ? ` || ${c.translation}` : ''}`
    )
    .join('\n');

  const sysPrompt = [
    `Extract 3 to 5 COMPLETELY DISTINCT, reusable grammar structures from a video transcript. Write explanations in crisp ${targetName}.`,
    'Output ONLY valid JSON matching:',
    '{"patterns":[{"pattern":"string","formula":"string","category":"tense|modal|conditional|clause|passive|structure","grammarTopic":"現在完成進行式","meaning":"string","nuance":"string","cueId":0,"timestampSec":0,"sentence":"string","sentenceTranslation":"string","exampleOriginal":"string","exampleTranslation":"string","level":"高頻句型"}]}',
    'Strict rules:',
    '- NEVER pick plain vocabulary words, slang, or simple phrases (no "lowkey", "vibes", "grab coffee"). Every pattern MUST be a reusable grammar structure.',
    '- NEVER return duplicate or overlapping patterns (each must be distinct and ideally from a different subtitle line).',
    '- "tense" is STRICTLY for core verb tenses/aspects (Progressive, Perfect, Future, Past). Put "used to + V" (過去習慣) under "modal", NOT "tense"!',
    '- Use exact cueId & timestampSec, 1-line formula, 1-line explanation, and 1 brand-new everyday example.',
  ].join('\n');

  const userPrompt = [
    videoTitle ? `Video: ${videoTitle}` : '',
    `Language: ${sourceLang || 'auto'}`,
    linesText,
  ]
    .filter(Boolean)
    .join('\n');

  const resolvedModel = model || DEFAULT_GROQ_MODEL;
  return withGroqFastParams(
    {
      model: resolvedModel,
      temperature: 0.3,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: sysPrompt },
        { role: 'user', content: userPrompt },
      ],
    },
    resolvedModel
  );
}

export function buildGrammarDrillRequest({ patterns = [], targetLang = 'zh-Hant' }) {
  const targetName = getTargetLanguageName(targetLang);
  const sample = (Array.isArray(patterns) ? patterns : []).slice(0, 6).map((p) => ({
    pattern: p.pattern || p.text || '',
    formula: p.formula || '',
    meaning: p.meaning || '',
    lang: p.lang || '',
    sentence: p.sentence || p.occurrences?.[0]?.sentence || '',
  }));

  const prompt = [
    `Create a practical 3-question Grammar Application Drill so the learner can actively apply their saved video grammar patterns in real-life situations.`,
    `Write scenarios, explanations, and tips in crisp ${targetName}.`,
    'Strict rules:',
    '- Generate exactly 3 questions covering the saved grammar patterns below.',
    `- scenario: 1 short vivid everyday situation in ${targetName} (e.g. "朋友想帶外食進咖啡廳，你想提醒他規定不能帶").`,
    '- targetPattern & formula: the exact grammar pattern & formula being practiced.',
    '- prompt: a natural sentence in the learning language with ONE blank written as "______" where the grammar pattern applies.',
    '- choices: 4 realistic short options (index 0..3). Distractors should test real grammar traps (wrong verb form, missing auxiliary, wrong particle, wrong conjugation).',
    '- correctIndex: integer 0..3.',
    `- explanation: 1 crisp sentence in ${targetName} explaining WHY the right form fits the formula.`,
    `- nativeTip: 1 short casual speaking/pronunciation tip in ${targetName} (<= 24 chars).`,
    '',
    'Saved grammar patterns JSON:',
    JSON.stringify(sample),
  ].join('\n');

  return {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.45,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          questions: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                targetPattern: { type: 'STRING' },
                formula: { type: 'STRING' },
                scenario: { type: 'STRING' },
                prompt: { type: 'STRING' },
                choices: { type: 'ARRAY', items: { type: 'STRING' } },
                correctIndex: { type: 'INTEGER' },
                explanation: { type: 'STRING' },
                nativeTip: { type: 'STRING' },
              },
              required: [
                'targetPattern',
                'formula',
                'scenario',
                'prompt',
                'choices',
                'correctIndex',
                'explanation',
                'nativeTip',
              ],
            },
          },
        },
        required: ['questions'],
      },
    },
  };
}

export function buildGroqGrammarDrillRequest({ patterns = [], targetLang = 'zh-Hant', model }) {
  const targetName = getTargetLanguageName(targetLang);
  const sample = (Array.isArray(patterns) ? patterns : []).slice(0, 6).map((p) => ({
    pattern: p.pattern || p.text || '',
    formula: p.formula || '',
    meaning: p.meaning || '',
    lang: p.lang || '',
    sentence: p.sentence || p.occurrences?.[0]?.sentence || '',
  }));

  const sysPrompt = [
    `Create a 3-question Grammar Application Drill in ${targetName} based on the learner's saved video grammar patterns.`,
    'Output ONLY valid JSON matching:',
    '{"questions":[{"targetPattern":"string","formula":"string","scenario":"string","prompt":"sentence with ______","choices":["a","b","c","d"],"correctIndex":0,"explanation":"string","nativeTip":"string"}]}',
    'Distractors must test real grammar form traps (verb form, particle, conjugation). Keep explanations to 1 crisp sentence.',
  ].join('\n');

  const resolvedModel = model || DEFAULT_GROQ_MODEL;
  return withGroqFastParams(
    {
      model: resolvedModel,
      temperature: 0.45,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: sysPrompt },
        { role: 'user', content: JSON.stringify(sample) },
      ],
    },
    resolvedModel
  );
}
