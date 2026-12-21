(function (globalScope) {
  'use strict';

  const WORD_CHAR_RE = /[\p{L}\p{N}\p{M}]/u;
  const COMPOUND_SCRIPT_RE = /^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}\p{M}]+$/u;

  function normalizeLocale(lang, text = '') {
    const raw = String(lang || '')
      .trim()
      .replace(/^a\./i, '')
      .replace(/_/g, '-');
    const lower = raw.toLowerCase();
    if (!raw || lower === 'auto' || lower === 'unknown' || lower === 'und') {
      const sample = String(text || '');
      if (/[\u3040-\u309F\u30A0-\u30FF]/.test(sample)) return 'ja';
      if (/[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/.test(sample)) return 'ko';
      if (/[\u0E00-\u0E7F]/.test(sample)) return 'th';
      if (/[\u4E00-\u9FFF\u3400-\u4DBF]/.test(sample)) return 'zh';
      return 'en';
    }
    return raw;
  }

  function fallbackTokenize(text) {
    const tokens = [];
    const re = /([\p{L}\p{N}\p{M}]+)|(['’-])|([^\p{L}\p{N}\p{M}'’-]+)/gu;
    let m;
    while ((m = re.exec(text)) !== null) {
      if (m[1]) {
        tokens.push({ text: m[1], isWord: true });
      } else if (m[2]) {
        tokens.push({ text: m[2], isWord: false });
      } else if (m[3]) {
        tokens.push({ text: m[3], isWord: false });
      }
    }
    return mergeCompoundWords(tokens);
  }

  function mergeCompoundWords(rawTokens) {
    const merged = [];
    for (let i = 0; i < rawTokens.length; i++) {
      const curr = rawTokens[i];
      const next = rawTokens[i + 1];
      const afterNext = rawTokens[i + 2];

      // Merge hyphenated compounds like "well-known" or apostrophe contractions ONLY for Latin/Cyrillic/Greek scripts
      if (
        curr.isWord &&
        COMPOUND_SCRIPT_RE.test(curr.text) &&
        next &&
        !next.isWord &&
        (next.text === '-' || next.text === "'" || next.text === '’') &&
        afterNext &&
        afterNext.isWord &&
        COMPOUND_SCRIPT_RE.test(afterNext.text)
      ) {
        let combined = curr.text + next.text + afterNext.text;
        i += 2;
        while (
          rawTokens[i + 1] &&
          !rawTokens[i + 1].isWord &&
          (rawTokens[i + 1].text === '-' || rawTokens[i + 1].text === "'" || rawTokens[i + 1].text === '’') &&
          rawTokens[i + 2] &&
          rawTokens[i + 2].isWord &&
          COMPOUND_SCRIPT_RE.test(rawTokens[i + 2].text)
        ) {
          combined += rawTokens[i + 1].text + rawTokens[i + 2].text;
          i += 2;
        }
        merged.push({ text: combined, isWord: true });
      } else {
        merged.push(curr);
      }
    }
    return merged;
  }

  function tokenizeText(text, lang = '') {
    if (!text) return [];
    const input = String(text);

    if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
      try {
        const segmenter = new Intl.Segmenter(normalizeLocale(lang, input), { granularity: 'word' });
        const raw = [];
        for (const seg of segmenter.segment(input)) {
          const isWord = Boolean(seg.isWordLike) && WORD_CHAR_RE.test(seg.segment);
          raw.push({ text: seg.segment, isWord });
        }
        return mergeCompoundWords(raw);
      } catch {
        // Fallback below if locale string is unsupported
      }
    }

    return fallbackTokenize(input);
  }

  const api = { tokenizeText };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    globalScope.SubLite = globalScope.SubLite || {};
    globalScope.SubLite.Tokenizer = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
