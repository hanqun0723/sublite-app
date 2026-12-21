(function (globalScope) {
  'use strict';

  const CJK_LANG_RE = /^(zh|ja|yue|wuu|cmn|nan|hak|th|lo|km|my)/i;
  const KO_LANG_RE = /^ko/i;
  const SENTENCE_END_RE = /[.?!。？！…؟।॥]["'”’」』»)\]]*$/;
  const CLAUSE_END_RE = /[,;:，、；：،؛]["'”’」』»)\]]*$/;
  const KO_SOFT_END_RE = /(?:요|다|죠|까|거야|거든|잖아|네요|군요|래요|대요|거든요|예요|이에요|해요|돼요|같아요|있어요|없어요)$/;
  const TIMESTAMP_ARROW_RE = /\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3}\s*-->\s*\d/;
  const ABBREV_END_RE = /(?:^|[\s(\["'“‘])(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|etc|eg|ie|e\.g|i\.e|u\.s|u\.k|no|fig|vol|approx|inc|ltd|corp|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|[a-z])\.["'”’)\]]*$/i;
  const SOUND_EFFECT_RE = /^(?:>>\s*)?[\[\(（【][^\]\)）】]{1,28}[\]\)）】]$/;
  const DANGLING_EN_END_RE = /(?:^|\s)(?:it's|that's|there's|here's|what's|who's|i'm|you're|we're|they're|he's|she's|don't|didn't|won't|can't|couldn't|wouldn't|shouldn't|isn't|aren't|wasn't|weren't|the|a|an|to|of|in|on|at|for|with|from|by|as|into|about|and|or|but|if|when|while|because|that|which|who|my|your|our|their|his|her|its|very|so|just|really|like)$/i;

  function isRealSentenceEnd(text) {
    const s = String(text || '').trim();
    if (!s || !SENTENCE_END_RE.test(s)) return false;
    // Ellipsis ("..." or "…") is usually a hesitation pause, not a hard sentence end
    if (/(?:\.\.\.|…)["'”’」』»)\]]*$/.test(s)) return false;
    // Common Latin abbreviations / initials (Mr., Dr., e.g., U.S., J.)
    if (ABBREV_END_RE.test(s)) return false;
    return true;
  }

  function isSoundEffectLine(text) {
    return SOUND_EFFECT_RE.test(String(text || '').trim());
  }

  function isCjkLang(lang) {
    return CJK_LANG_RE.test(String(lang || ''));
  }

  function isKoLang(lang) {
    return KO_LANG_RE.test(String(lang || ''));
  }

  function decodeHtmlEntities(input) {
    if (!input) return '';
    return String(input)
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
        const code = parseInt(hex, 16);
        return Number.isFinite(code) &&
          code > 0 &&
          code <= 0x10ffff &&
          (code < 0xd800 || code > 0xdfff)
          ? String.fromCodePoint(code)
          : '';
      })
      .replace(/&#(\d+);/g, (_, dec) => {
        const code = parseInt(dec, 10);
        return Number.isFinite(code) &&
          code > 0 &&
          code <= 0x10ffff &&
          (code < 0xd800 || code > 0xdfff)
          ? String.fromCodePoint(code)
          : '';
      })
      .replace(/&nbsp;/gi, ' ')
      .replace(/&quot;/gi, '"')
      .replace(/&apos;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&mdash;/gi, '\u2014')
      .replace(/&ndash;/gi, '\u2013')
      .replace(/&hellip;/gi, '\u2026')
      .replace(/&lsquo;/gi, '\u2018')
      .replace(/&rsquo;/gi, '\u2019')
      .replace(/&ldquo;/gi, '\u201C')
      .replace(/&rdquo;/gi, '\u201D')
      .replace(/&rlm;/gi, '\u200F')
      .replace(/&lrm;/gi, '\u200E')
      .replace(/&amp;/gi, '&');
  }

  function stripRubyMarkup(str) {
    return String(str || '')
      .replace(/<rt\b[^>]*>[\s\S]*?<\/rt>/gi, '')
      .replace(/<rp\b[^>]*>[\s\S]*?<\/rp>/gi, '')
      .replace(/<span\b[^>]*\btts:ruby\s*=\s*["']text["'][^>]*>[\s\S]*?<\/span>/gi, '');
  }

  function cleanCueText(raw, lang) {
    if (!raw) return '';
    const decoded = decodeHtmlEntities(raw).replace(/\u200B/g, '');
    const joiner = isCjkLang(lang) ? '' : ' ';
    return decoded
      .replace(/\r?\n+/g, joiner)
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
  }

  function parseJson3(rawBody, lang) {
    let data;
    try {
      data = typeof rawBody === 'string' ? JSON.parse(rawBody) : rawBody;
    } catch {
      return [];
    }
    const events = Array.isArray(data?.events) ? data.events : [];
    const cues = [];

    for (const ev of events) {
      if (!ev || !Array.isArray(ev.segs) || typeof ev.tStartMs !== 'number' || !Number.isFinite(ev.tStartMs)) {
        continue;
      }
      const segs = [];
      let rawJoined = '';
      for (const s of ev.segs) {
        if (!s || typeof s.utf8 !== 'string') continue;
        rawJoined += s.utf8;
        const offsetMs =
          typeof s.tOffsetMs === 'number' && Number.isFinite(s.tOffsetMs) && s.tOffsetMs >= 0
            ? Math.round(s.tOffsetMs)
            : null;
        segs.push({ utf8: s.utf8, offsetMs });
      }
      const text = cleanCueText(rawJoined, lang);
      if (!text) continue;

      const startMs = Math.max(0, Math.round(ev.tStartMs));
      const durMs =
        typeof ev.dDurationMs === 'number' && Number.isFinite(ev.dDurationMs) && ev.dDurationMs > 0
          ? Math.round(ev.dDurationMs)
          : 2500;
      const cueObj = {
        startMs,
        endMs: startMs + durMs,
        text,
      };
      if (segs.length > 1) {
        cueObj._segs = segs;
      }
      cues.push(cueObj);
    }
    return cues;
  }

  function parseXmlTimedText(rawBody, lang) {
    const cues = [];
    const str = String(rawBody || '');

    // srv3 format: <p t="1234" d="2500"><s>word</s>...</p>
    const pRegex = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
    let match;
    while ((match = pRegex.exec(str)) !== null) {
      const attrs = match[1];
      const inner = match[2];
      const tMatch = /\bt="(\d+)"/.exec(attrs);
      if (!tMatch) continue;
      const dMatch = /\bd="(\d+)"/.exec(attrs);
      const startMs = parseInt(tMatch[1], 10);
      const durMs = dMatch ? parseInt(dMatch[1], 10) : 2500;
      const plain = stripRubyMarkup(inner)
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '');
      const text = cleanCueText(plain, lang);
      if (!text) continue;

      // Capture optional word-level <s t="offsetMs"> segments from YouTube srv3 XML
      const segs = [];
      const sRegex = /<s\b([^>]*)>([\s\S]*?)<\/s>/gi;
      let sm;
      while ((sm = sRegex.exec(inner)) !== null) {
        const sAttrs = sm[1];
        const sText = stripRubyMarkup(sm[2]).replace(/<[^>]+>/g, '');
        if (!sText) continue;
        const stMatch = /\bt="(\d+)"/.exec(sAttrs);
        segs.push({
          utf8: sText,
          offsetMs: stMatch ? parseInt(stMatch[1], 10) : null,
        });
      }

      const cueObj = {
        startMs,
        endMs: startMs + Math.max(300, durMs),
        text,
      };
      if (segs.length > 1) cueObj._segs = segs;
      cues.push(cueObj);
    }

    if (cues.length > 0) return cues;

    // classic XML format: <text start="1.23" dur="2.5">hello</text>
    const textRegex = /<text\b([^>]*)>([\s\S]*?)<\/text>/gi;
    while ((match = textRegex.exec(str)) !== null) {
      const attrs = match[1];
      const inner = match[2];
      const startMatch = /\bstart="([\d.]+)"/.exec(attrs);
      if (!startMatch) continue;
      const durMatch = /\bdur="([\d.]+)"/.exec(attrs);
      const startMs = Math.round(parseFloat(startMatch[1]) * 1000);
      if (!Number.isFinite(startMs)) continue;
      const parsedDur = durMatch ? Math.round(parseFloat(durMatch[1]) * 1000) : 2500;
      const durMs = Number.isFinite(parsedDur) && parsedDur > 0 ? parsedDur : 2500;
      const plain = stripRubyMarkup(inner)
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '');
      const text = cleanCueText(plain, lang);
      if (!text) continue;
      cues.push({
        startMs,
        endMs: startMs + Math.max(300, durMs),
        text,
      });
    }

    return cues;
  }

  function joinFragments(prevText, nextText, cjk) {
    if (!prevText) return nextText;
    if (!nextText) return prevText;
    if (cjk) return `${prevText}${nextText}`;
    // Avoid space before closing punctuation (preserve space before opening quotes)
    if (/^[,.;:!?)\]}»”’]/.test(nextText)) {
      return `${prevText}${nextText}`;
    }
    return `${prevText} ${nextText}`;
  }

  function looksFragmentedAsr(cues, cjk) {
    if (cues.length < 8) return false;
    let shortCount = 0;
    let totalChars = 0;
    for (const c of cues) {
      totalChars += c.text.length;
      if (c.endMs - c.startMs <= 2100) shortCount++;
    }
    const avgChars = totalChars / cues.length;
    const shortRatio = shortCount / cues.length;
    const charThreshold = cjk ? 14 : 32;
    return shortRatio >= 0.5 && avgChars <= charThreshold;
  }

  function splitCueAtSentenceBoundaries(cue, lang, cjk) {
    const startMs = cue.startMs;
    const endMs = Math.max(startMs + 300, cue.endMs);
    const durMs = endMs - startMs;

    // Path A: Word-level segments (json3 tOffsetMs / srv3 <s t="...">) for exact boundary timing
    if (Array.isArray(cue._segs) && cue._segs.length > 1) {
      const chunks = [];
      let bufRaw = '';
      let chunkStartOffset = null;
      const totalRawLen = Math.max(
        1,
        cue._segs.reduce((acc, s) => acc + String(s.utf8 || '').length, 0)
      );
      let seenRawLen = 0;

      const pushChunk = (nextStartOffset) => {
        const cleaned = cleanCueText(bufRaw, lang);
        if (cleaned) {
          chunks.push({
            text: cleaned,
            startOffsetMs: chunkStartOffset !== null ? chunkStartOffset : 0,
            nextStartOffsetMs: nextStartOffset,
          });
        }
        bufRaw = '';
        chunkStartOffset = null;
      };

      for (let i = 0; i < cue._segs.length; i++) {
        const seg = cue._segs[i];
        const rawPiece = String(seg.utf8 || '');
        const approxOffset = Math.round((seenRawLen / totalRawLen) * durMs);
        const segOffset = seg.offsetMs !== null ? Math.min(durMs - 100, Math.max(0, seg.offsetMs)) : approxOffset;

        // Speaker change marker mid-cue (e.g. "...short. >> All right")
        if (bufRaw.trim() && /^\s*>>+/.test(rawPiece)) {
          pushChunk(segOffset);
        }

        if (chunkStartOffset === null && rawPiece.trim()) {
          chunkStartOffset = segOffset;
        }
        bufRaw += rawPiece;
        seenRawLen += rawPiece.length;

        // Check if this segment completes a real sentence and there is meaningful remaining text
        const trimmedBuf = cleanCueText(bufRaw, lang);
        if (trimmedBuf && isRealSentenceEnd(trimmedBuf)) {
          const restRaw = cue._segs
            .slice(i + 1)
            .map((s) => s.utf8 || '')
            .join('');
          const restClean = cleanCueText(restRaw, lang);
          // Avoid splitting decimals like "3." + "14" or trailing punctuation-only segs
          if (restClean && !/^\d/.test(restClean) && !/^[.?!,;:)\]}'"”’。？！]+$/.test(restClean)) {
            const nextSeg = cue._segs[i + 1];
            const nextOffset =
              nextSeg && nextSeg.offsetMs !== null
                ? Math.min(durMs - 80, Math.max(segOffset + 80, nextSeg.offsetMs))
                : Math.round((seenRawLen / totalRawLen) * durMs);
            pushChunk(nextOffset);
          }
        }
      }
      pushChunk(durMs);

      if (chunks.length > 1) {
        return chunks.map((ch, idx) => {
          const nextCh = chunks[idx + 1];
          const sMs = startMs + ch.startOffsetMs;
          const eMs = nextCh
            ? Math.max(sMs + 120, startMs + nextCh.startOffsetMs)
            : Math.max(sMs + 120, endMs);
          return { startMs: sMs, endMs: eMs, text: ch.text };
        });
      }
    }

    // Path B: Fallback proportional sentence / speaker-change split for flat ASR cues without word offsets
    const text = String(cue.text || '').trim();
    if (!text) return [cue];

    const pieces = [];
    let startIdx = 0;
    const len = text.length;

    for (let i = 0; i < len; i++) {
      // Mid-cue speaker change ">>"
      if (i > startIdx + 2 && text[i] === '>' && text[i + 1] === '>') {
        const before = text.slice(startIdx, i).trim();
        if (before) {
          pieces.push({ text: before, startChar: startIdx, endChar: i });
          startIdx = i;
        }
        continue;
      }

      const ch = text[i];
      const isCjkPunct = ch === '。' || ch === '？' || ch === '！';
      const isLatinPunct = ch === '.' || ch === '?' || ch === '!';
      if (!isCjkPunct && !isLatinPunct) continue;

      // Advance past consecutive closing quotes/brackets
      let endPos = i + 1;
      while (endPos < len && /["'”’」』»)\]]/.test(text[endPos])) endPos++;

      // For Latin punctuation, require whitespace before the next sentence (avoids URLs, decimals, etc.)
      if (isLatinPunct && endPos < len && !/\s/.test(text[endPos])) continue;

      const candidate = text.slice(startIdx, endPos).trim();
      const remainder = text.slice(endPos).trim();
      if (!candidate || !remainder) continue;
      if (!isRealSentenceEnd(candidate)) continue;
      if (/^\d/.test(remainder) || /^[.?!,;:)\]}'"”’。？！]+$/.test(remainder)) continue;

      pieces.push({ text: candidate, startChar: startIdx, endChar: endPos });
      startIdx = endPos;
      while (startIdx < len && /\s/.test(text[startIdx])) startIdx++;
      i = startIdx - 1;
    }

    if (startIdx < len) {
      const tail = text.slice(startIdx).trim();
      if (tail) pieces.push({ text: tail, startChar: startIdx, endChar: len });
    }

    if (pieces.length <= 1) return [cue];

    const safeTotal = Math.max(1, len);
    return pieces.map((p, idx) => {
      const sMs = startMs + Math.round((p.startChar / safeTotal) * durMs);
      const nextP = pieces[idx + 1];
      const eMs = nextP
        ? Math.max(sMs + 120, startMs + Math.round((nextP.startChar / safeTotal) * durMs))
        : Math.max(sMs + 120, endMs);
      return { startMs: sMs, endMs: eMs, text: p.text };
    });
  }

  function normalizeCues(rawCues, options = {}) {
    if (!Array.isArray(rawCues) || rawCues.length === 0) return [];
    const lang = options.lang || 'en';
    const cjk = isCjkLang(lang);

    // 1. Sort by startMs and sanitize timestamps
    const sorted = rawCues
      .filter(
        (c) =>
          c &&
          typeof c.startMs === 'number' &&
          Number.isFinite(c.startMs) &&
          typeof c.text === 'string' &&
          c.text.trim()
      )
      .map((c) => {
        const startMs = Math.max(0, Math.round(c.startMs));
        const rawEnd =
          typeof c.endMs === 'number' && Number.isFinite(c.endMs) && c.endMs > startMs
            ? Math.round(c.endMs)
            : startMs + 2500;
        const item = {
          startMs,
          endMs: Math.max(startMs + 300, rawEnd),
          text: c.text.trim(),
        };
        if (Array.isArray(c._segs) && c._segs.length > 1) {
          item._segs = c._segs;
        }
        return item;
      })
      .sort((a, b) => a.startMs - b.startMs);

    if (sorted.length === 0) return [];

    // 2. Deduplicate exact repeated ASR window echoes FIRST, then strictly clamp overlapping end times
    const deduped = [];
    for (const raw of sorted) {
      const curr = { ...raw };
      const prev = deduped[deduped.length - 1];
      if (prev && prev.text === curr.text && curr.startMs - prev.startMs < 1500) {
        prev.endMs = Math.max(prev.endMs, curr.endMs);
        continue;
      }
      deduped.push(curr);
    }

    const nonOverlapping = deduped.map((cue, i) => {
      const next = deduped[i + 1];
      let endMs = cue.endMs;
      if (next && next.startMs > cue.startMs && endMs > next.startMs) {
        endMs = Math.min(endMs, next.startMs);
      }
      return { ...cue, endMs };
    });

    // 3. Split mid-cue sentence boundaries & merge fragmented rolling ASR cues into clean sentences
    const allowHeuristic = options.allowHeuristicMerge !== false;
    const shouldMerge = Boolean(options.isAsr) || (allowHeuristic && looksFragmentedAsr(nonOverlapping, cjk));
    let finalList = nonOverlapping;

    if (shouldMerge) {
      // 3a. Split mid-cue sentence boundaries (using exact json3/srv3 word timestamps when available)
      const atomicCues = [];
      for (const cue of nonOverlapping) {
        const parts = splitCueAtSentenceBoundaries(cue, lang, cjk);
        for (const part of parts) {
          atomicCues.push(part);
        }
      }

      const isKo = isKoLang(lang);
      const maxChars = cjk ? 34 : isKo ? 38 : 76;
      const softMaxChars = cjk ? 42 : isKo ? 38 : 98;
      const minSentenceChars = cjk ? 6 : isKo ? 10 : 12;
      const maxDurationMs = cjk || isKo ? 3800 : 5200;
      const softMaxDurationMs = cjk || isKo ? 4600 : 6500;
      const pauseGapMs = cjk || isKo ? 420 : 620;

      const merged = [];
      let acc = null;

      for (const cue of atomicCues) {
        if (!acc) {
          acc = { startMs: cue.startMs, endMs: cue.endMs, text: cue.text };
          continue;
        }

        const gap = cue.startMs - acc.endMs;
        const candidateText = joinFragments(acc.text, cue.text, cjk);
        const candidateDur = cue.endMs - acc.startMs;

        const accIsSound = isSoundEffectLine(acc.text);
        const cueIsSound = isSoundEffectLine(cue.text);
        const startsSpeakerChange = /^>>+/.test(cue.text);

        const accRealEnd = isRealSentenceEnd(acc.text);
        const endsSentence =
          accRealEnd &&
          (acc.text.length >= minSentenceChars ||
            cue.text.length >= (cjk ? 8 : 16) ||
            candidateText.length > maxChars * 0.55);
        const endsKoSentence = isKo && acc.text.length >= 16 && KO_SOFT_END_RE.test(acc.text);
        const endsClauseAndLong =
          CLAUSE_END_RE.test(acc.text) &&
          (acc.text.length >= maxChars * 0.62 || candidateDur > maxDurationMs * 0.78);

        // Allow slight overflow when the incoming fragment finishes the sentence cleanly
        // or when breaking right now would leave a dangling English connector/contraction ("It's", "of", "to")
        const cueFinishesSentence = !accRealEnd && isRealSentenceEnd(cue.text);
        const accEndsDangling = !cjk && !isKo && !accRealEnd && !CLAUSE_END_RE.test(acc.text) && DANGLING_EN_END_RE.test(acc.text);
        const effMaxChars = cueFinishesSentence ? softMaxChars : accEndsDangling ? Math.round(maxChars * 1.18) : maxChars;
        const effMaxDur = cueFinishesSentence ? softMaxDurationMs : accEndsDangling ? Math.round(maxDurationMs * 1.15) : maxDurationMs;

        const mustSplit =
          accIsSound ||
          cueIsSound ||
          startsSpeakerChange ||
          endsSentence ||
          endsKoSentence ||
          endsClauseAndLong ||
          gap >= pauseGapMs ||
          candidateText.length > effMaxChars ||
          candidateDur > effMaxDur;

        if (mustSplit) {
          merged.push(acc);
          acc = { startMs: cue.startMs, endMs: cue.endMs, text: cue.text };
        } else {
          acc.text = candidateText;
          acc.endMs = Math.max(acc.endMs, cue.endMs);
        }
      }
      if (acc) merged.push(acc);
      finalList = merged;
    }

    // 4. Final pass: ensure clean monotonic boundaries and sequential IDs
    return finalList.map((cue, idx) => {
      const next = finalList[idx + 1];
      let endMs = Math.max(cue.startMs + 400, cue.endMs);
      if (next && next.startMs > cue.startMs && endMs > next.startMs) {
        endMs = Math.min(endMs, next.startMs);
      }
      return {
        id: idx,
        startMs: cue.startMs,
        endMs,
        text: cue.text,
        translation: '',
        translationSource: '',
      };
    });
  }

  function detectXmlLang(rawBody) {
    const m = /\bxml:lang="([^"]+)"/i.exec(String(rawBody || ''));
    return m ? m[1].trim() : '';
  }

  function parseTtmlTimeToMs(raw, tickRate = 10000000, frameRate = 30) {
    const s = String(raw || '').trim();
    if (!s) return NaN;
    const safeTickRate = Number.isFinite(tickRate) && tickRate > 0 ? tickRate : 10000000;
    const safeFrameRate = Number.isFinite(frameRate) && frameRate > 0 ? frameRate : 30;
    // Tick format: 18637368750t
    if (/^\d+(?:\.\d+)?t$/i.test(s)) {
      const ticks = parseFloat(s.slice(0, -1));
      return Math.round((ticks / safeTickRate) * 1000);
    }
    // Hours offset format: 0.5h
    if (/^\d+(?:\.\d+)?h$/i.test(s)) {
      return Math.round(parseFloat(s.slice(0, -1)) * 3600 * 1000);
    }
    // Minutes offset format: 1.5m
    if (/^\d+(?:\.\d+)?m$/i.test(s)) {
      return Math.round(parseFloat(s.slice(0, -1)) * 60 * 1000);
    }
    // Milliseconds format: 103500ms
    if (/^\d+(?:\.\d+)?ms$/i.test(s)) {
      return Math.round(parseFloat(s.slice(0, -2)));
    }
    // Seconds format: 103.5s
    if (/^\d+(?:\.\d+)?s$/i.test(s)) {
      return Math.round(parseFloat(s.slice(0, -1)) * 1000);
    }
    // Clock format: HH:MM:SS.mmm or HH:MM:SS,mmm or MM:SS.mmm or HH:MM:SS:FF
    const parts = s.replace(',', '.').split(':');
    if (parts.length < 2 || parts.length > 4) return NaN;
    const validParts = parts.every((p, idx) =>
      (idx === parts.length - 1 ? /^\d+(?:\.\d+)?$/ : /^\d+$/).test(p)
    );
    if (!validParts) return NaN;

    if (parts.length === 3) {
      const h = Number(parts[0]);
      const m = Number(parts[1]);
      const sec = Number(parts[2]);
      return Math.round((h * 3600 + m * 60 + sec) * 1000);
    }
    if (parts.length === 2) {
      const m = Number(parts[0]);
      const sec = Number(parts[1]);
      return Math.round((m * 60 + sec) * 1000);
    }
    if (parts.length === 4) {
      // HH:MM:SS:FF
      const h = Number(parts[0]);
      const m = Number(parts[1]);
      const sec = Number(parts[2]);
      const frames = Number(parts[3]);
      return Math.round((h * 3600 + m * 60 + sec + frames / safeFrameRate) * 1000);
    }
    return NaN;
  }

  function parseVttLineOrder(timingLine) {
    // Parse WebVTT vertical placement (`line:79.23%`, `line:84.62%`, `line:-2`, `line:-1`)
    // Smaller returned number = visually higher on screen (top-to-bottom reading order)
    const m = /\bline:(-?\d+(?:\.\d+)?)(%)?/i.exec(String(timingLine || ''));
    if (!m) return null;
    const val = parseFloat(m[1]);
    if (!Number.isFinite(val)) return null;
    if (m[2] === '%') return val; // 0% (top) -> 100% (bottom)
    return val < 0 ? 1000 + val : val; // line:-2 (998) sits above line:-1 (999)
  }

  function extractTtmlRegionY(rawXml) {
    const map = new Map();
    const regionRe = /<region\b([^>]*?)\/>|<region\b([^>]*?)>([\s\S]*?)<\/region>/gi;
    let m;
    while ((m = regionRe.exec(rawXml)) !== null) {
      const attrs = (m[1] || m[2] || '') + ' ' + (m[3] || '');
      const idM = /\b(?:xml:)?id="([^"]+)"/i.exec(attrs);
      const originM = /\btts:origin="[^"]*\s+([0-9.]+)%/i.exec(attrs);
      if (idM && originM) {
        const y = parseFloat(originM[1]);
        if (Number.isFinite(y)) map.set(idM[1], y);
      }
    }
    return map;
  }

  function mergeSimultaneousLines(rawList, cjk) {
    if (!Array.isArray(rawList) || rawList.length === 0) return [];
    const indexed = rawList.map((item, order) => ({ ...item, order }));
    indexed.sort((a, b) => a.startMs - b.startMs || a.order - b.order);

    const groups = [];
    for (const item of indexed) {
      const prevGroup = groups[groups.length - 1];
      if (
        prevGroup &&
        Math.abs(prevGroup.startMs - item.startMs) <= 80 &&
        Math.abs(prevGroup.endMs - item.endMs) <= 120
      ) {
        prevGroup.items.push(item);
        prevGroup.endMs = Math.max(prevGroup.endMs, item.endMs);
      } else {
        groups.push({
          startMs: item.startMs,
          endMs: item.endMs,
          items: [item],
        });
      }
    }

    return groups.map((g) => {
      // Sort simultaneous rows visually top-to-bottom when vertical line/origin metadata exists
      const hasVerticalMeta = g.items.length > 1 && g.items.some((it) => typeof it.linePos === 'number');
      if (hasVerticalMeta) {
        g.items.sort(
          (a, b) =>
            (typeof a.linePos === 'number' ? a.linePos : 999) -
              (typeof b.linePos === 'number' ? b.linePos : 999) || a.order - b.order
        );
      }
      const seen = new Set();
      let combined = '';
      for (const it of g.items) {
        if (seen.has(it.text)) continue;
        seen.add(it.text);
        combined = combined ? joinFragments(combined, it.text, cjk) : it.text;
      }
      return {
        startMs: g.startMs,
        endMs: g.endMs,
        text: combined,
      };
    });
  }

  function parseTtmlSubtitles(rawBody, lang) {
    const str = String(rawBody || '');
    const tickMatch = /\b(?:ttp:)?tickRate="(\d+)"/i.exec(str);
    const tickRate = tickMatch ? Math.max(1, parseInt(tickMatch[1], 10)) : 10000000;
    const frameMatch = /\b(?:ttp:)?frameRate="([\d.]+)"/i.exec(str);
    const frameRate = frameMatch && Number(frameMatch[1]) > 0 ? Number(frameMatch[1]) : 30;
    const effectiveLang = lang || detectXmlLang(str) || 'en';
    const cjk = isCjkLang(effectiveLang);
    const regionYMap = extractTtmlRegionY(str);

    const pRegex = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
    const rawList = [];
    let match;
    while ((match = pRegex.exec(str)) !== null) {
      const attrs = match[1];
      const inner = match[2];
      const beginM = /\bbegin="([^"]+)"/i.exec(attrs);
      if (!beginM) continue;
      const endM = /\bend="([^"]+)"/i.exec(attrs);
      const durM = /\bdur="([^"]+)"/i.exec(attrs);

      const startMs = parseTtmlTimeToMs(beginM[1], tickRate, frameRate);
      if (!Number.isFinite(startMs)) continue;

      let endMs = endM ? parseTtmlTimeToMs(endM[1], tickRate, frameRate) : NaN;
      if (!Number.isFinite(endMs) && durM) {
        const durMs = parseTtmlTimeToMs(durM[1], tickRate, frameRate);
        if (Number.isFinite(durMs)) endMs = startMs + durMs;
      }
      if (!Number.isFinite(endMs) || endMs <= startMs) {
        endMs = startMs + 2500;
      }

      let linePos = null;
      const inlineOriginM = /\btts:origin="[^"]*\s+([0-9.]+)%/i.exec(attrs);
      if (inlineOriginM) {
        linePos = parseFloat(inlineOriginM[1]);
      } else {
        const regionM = /\bregion="([^"]+)"/i.exec(attrs);
        if (regionM && regionYMap.has(regionM[1])) {
          linePos = regionYMap.get(regionM[1]);
        }
      }

      // Remove ruby pronunciation annotations (<rt>, <rp>, TTML2 tts:ruby="text"), turn <br/> into newline
      const withoutRuby = stripRubyMarkup(inner);
      const withBreaks = withoutRuby.replace(/<br\s*\/?>/gi, '\n');
      const plain = withBreaks.replace(/<[^>]+>/g, '');
      const text = cleanCueText(plain, effectiveLang);
      if (!text) continue;

      rawList.push({ startMs, endMs, text, linePos });
    }

    // Merge simultaneous lines in top-to-bottom visual order
    return mergeSimultaneousLines(rawList, cjk);
  }

  function parseWebVttSubtitles(rawBody, lang) {
    const str = String(rawBody || '')
      .replace(/^\uFEFF/, '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n');
    const blocks = str.split(/\n{2,}/);
    const rawList = [];
    const cjk = isCjkLang(lang);

    for (const block of blocks) {
      const lines = block
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) continue;
      if (
        /^WEBVTT(?:\s|$)/i.test(lines[0]) ||
        /^(?:NOTE|STYLE|REGION)(?:\s|$)/.test(lines[0])
      ) {
        continue;
      }

      const arrowIdx = lines.findIndex((l) => TIMESTAMP_ARROW_RE.test(l));
      if (arrowIdx === -1) continue;
      const timingLine = lines[arrowIdx];
      const m = /([\d:.,]+)\s*-->\s*([\d:.,]+)/.exec(timingLine);
      if (!m) continue;

      const startMs = parseTtmlTimeToMs(m[1]);
      const endMs = parseTtmlTimeToMs(m[2]);
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;

      const linePos = parseVttLineOrder(timingLine);
      const textLines = lines.slice(arrowIdx + 1);
      const joined = textLines
        .map((l) => stripRubyMarkup(l).replace(/<[^>]+>/g, ''))
        .join('\n');
      const text = cleanCueText(joined, lang);
      if (!text) continue;

      rawList.push({ startMs, endMs, text, linePos });
    }
    return mergeSimultaneousLines(rawList, cjk);
  }

  function parseNetflixSubtitles(rawBody, options = {}) {
    if (!rawBody) return [];
    const trimmed = String(rawBody).replace(/^\uFEFF/, '').trim();
    const lang = options.lang || detectXmlLang(trimmed) || 'en';
    let rawCues = [];

    if (/^WEBVTT/i.test(trimmed)) {
      rawCues = parseWebVttSubtitles(trimmed, lang);
    } else if (trimmed.startsWith('<') && /<p\b/i.test(trimmed) && /\bbegin\s*=/i.test(trimmed)) {
      rawCues = parseTtmlSubtitles(trimmed, lang);
    } else if (TIMESTAMP_ARROW_RE.test(trimmed)) {
      rawCues = parseWebVttSubtitles(trimmed, lang);
    } else if (trimmed.startsWith('<')) {
      rawCues = parseXmlTimedText(trimmed, lang);
    }

    return normalizeCues(rawCues, {
      ...options,
      lang,
      isAsr: false,
      allowHeuristicMerge: false,
    });
  }

  function parseTimedText(rawBody, options = {}) {
    if (!rawBody) return [];
    const trimmed = typeof rawBody === 'string' ? rawBody.replace(/^\uFEFF/, '').trim() : '';
    const lang = options.lang || detectXmlLang(trimmed) || 'en';
    let rawCues;

    if (typeof rawBody === 'object' || trimmed.startsWith('{')) {
      rawCues = parseJson3(rawBody, lang);
    } else if (/^WEBVTT/i.test(trimmed)) {
      rawCues = parseWebVttSubtitles(trimmed, lang);
    } else if (trimmed.startsWith('<') && /<p\b/i.test(trimmed) && /\bbegin\s*=/i.test(trimmed)) {
      rawCues = parseTtmlSubtitles(trimmed, lang);
    } else if (TIMESTAMP_ARROW_RE.test(trimmed)) {
      rawCues = parseWebVttSubtitles(trimmed, lang);
    } else if (trimmed.startsWith('<')) {
      rawCues = parseXmlTimedText(trimmed, lang);
    } else {
      rawCues = [];
    }

    return normalizeCues(rawCues, options);
  }

  function alignTranslationCues(primaryCues, translatedCues, lang) {
    if (!Array.isArray(primaryCues) || !Array.isArray(translatedCues) || translatedCues.length === 0) {
      return new Map();
    }
    const cjk = isCjkLang(lang);
    const result = new Map();

    // Two-pointer sweep for overlapping translation segments
    let j = 0;
    for (const p of primaryCues) {
      while (j < translatedCues.length && translatedCues[j].endMs <= p.startMs) {
        j++;
      }
      const parts = [];
      let k = j;
      while (k < translatedCues.length && translatedCues[k].startMs < p.endMs) {
        const t = translatedCues[k];
        const overlapStart = Math.max(p.startMs, t.startMs);
        const overlapEnd = Math.min(p.endMs, t.endMs);
        const overlap = overlapEnd - overlapStart;
        const tDur = Math.max(1, t.endMs - t.startMs);
        const pDur = Math.max(1, p.endMs - p.startMs);
        // Include translated cue if >= 35% of it lies inside primary cue, >= 45% of primary cue is covered, or it covers primary midpoint
        const mid = (p.startMs + p.endMs) / 2;
        if (overlap / tDur >= 0.35 || overlap / pDur >= 0.45 || (t.startMs <= mid && mid < t.endMs)) {
          parts.push(t.text);
        }
        k++;
      }

      if (parts.length > 0) {
        const joined = parts.reduce((acc, item) => joinFragments(acc, item, cjk), '');
        result.set(p.id, joined);
      }
    }
    return result;
  }

  function planTranslationBatches(cues, activeIndex = 0, batchSize = 55) {
    if (!Array.isArray(cues) || cues.length === 0) return [];
    const rawBatchSize = Number(batchSize);
    const safeBatchSize = Math.max(
      5,
      Math.min(80, Number.isFinite(rawBatchSize) ? Math.floor(rawBatchSize) : 50)
    );
    const totalBatches = Math.ceil(cues.length / safeBatchSize);
    const rawActive = Number(activeIndex);
    const clampedIdx = Math.max(
      0,
      Math.min(cues.length - 1, Number.isFinite(rawActive) ? Math.floor(rawActive) : 0)
    );
    const activeBatch = Math.floor(clampedIdx / safeBatchSize);

    // Order: activeBatch, activeBatch+1, activeBatch+2, ..., then activeBatch-1, ...
    const order = [];
    for (let b = activeBatch; b < totalBatches; b++) order.push(b);
    for (let b = activeBatch - 1; b >= 0; b--) order.push(b);

    const batches = [];
    for (const b of order) {
      const startIdx = b * safeBatchSize;
      const endIdx = Math.min(cues.length, startIdx + safeBatchSize);
      const pending = [];
      for (let i = startIdx; i < endIdx; i++) {
        const hasGoodTrans =
          Boolean(cues[i].translation) &&
          (cues[i].translationSource === 'gemini' ||
            cues[i].translationSource === 'netflix' ||
            cues[i].translationSource === 'human');
        if (!hasGoodTrans) {
          pending.push({ id: cues[i].id, text: cues[i].text });
        }
      }
      if (pending.length > 0) {
        batches.push({
          batchIndex: b,
          startIdx,
          endIdx,
          cues: pending,
        });
      }
    }
    return batches;
  }

  function planTranscribeChunks(
    durationSec,
    currentSec = 0,
    chunkSec = 120,
    completedChunkIndices = [],
    singleChunkOnly = false
  ) {
    const totalDur = Math.max(1, Math.ceil(Number(durationSec) || 0));
    const rawChunk = Number(chunkSec);
    const safeChunk = Math.max(
      30,
      Math.min(300, Math.round(Number.isFinite(rawChunk) && rawChunk > 0 ? rawChunk : 120))
    );
    const totalChunks = Math.ceil(totalDur / safeChunk);
    const doneSet = new Set(
      Array.from(completedChunkIndices || [])
        .map((v) => Number(v))
        .filter(Number.isFinite)
    );

    const clampedCur = Math.max(0, Math.min(totalDur - 0.1, Number(currentSec) || 0));
    const activeChunk = Math.min(totalChunks - 1, Math.floor(clampedCur / safeChunk));

    const order = [];
    if (singleChunkOnly) {
      order.push(activeChunk);
    } else {
      for (let i = activeChunk; i < totalChunks; i++) order.push(i);
      for (let i = activeChunk - 1; i >= 0; i--) order.push(i);
    }

    const plan = [];
    for (const idx of order) {
      if (doneSet.has(idx)) continue;
      const startSec = idx * safeChunk;
      const endSec = Math.min(totalDur, startSec + safeChunk);
      if (endSec - startSec < 2) continue;
      plan.push({
        chunkIndex: idx,
        totalChunks,
        startSec,
        endSec,
      });
    }
    return plan;
  }

  function mergeTranscriptChunks(chunksByIndex) {
    if (!chunksByIndex || typeof chunksByIndex !== 'object') return [];
    const all = [];
    const keys = Object.keys(chunksByIndex)
      .map(Number)
      .filter(Number.isFinite)
      .sort((a, b) => a - b);

    for (const k of keys) {
      const list = chunksByIndex[k];
      if (!Array.isArray(list)) continue;
      for (const c of list) {
        if (
          c &&
          typeof c.startMs === 'number' &&
          Number.isFinite(c.startMs) &&
          typeof c.text === 'string' &&
          c.text.trim()
        ) {
          const startMs = Math.max(0, Math.round(c.startMs));
          const endMs =
            typeof c.endMs === 'number' && Number.isFinite(c.endMs) && c.endMs > startMs
              ? Math.round(c.endMs)
              : startMs + 2500;
          const translation = typeof c.translation === 'string' ? c.translation : '';
          all.push({
            startMs,
            endMs,
            text: c.text.trim(),
            translation,
            translationSource: translation ? c.translationSource || 'gemini' : '',
          });
        }
      }
    }

    all.sort((a, b) => a.startMs - b.startMs);

    // Deduplicate exact boundary duplicates BEFORE clamping endMs
    const deduped = [];
    for (const curr of all) {
      const prev = deduped[deduped.length - 1];
      if (prev && prev.text === curr.text && curr.startMs - prev.startMs < 1500) {
        prev.endMs = Math.max(prev.endMs, curr.endMs);
        if (!prev.translation && curr.translation) {
          prev.translation = curr.translation;
          prev.translationSource = curr.translationSource;
        }
        continue;
      }
      deduped.push(curr);
    }

    return deduped.map((c, idx) => {
      const next = deduped[idx + 1];
      let endMs = Math.max(c.startMs + 350, c.endMs);
      if (next && next.startMs > c.startMs && endMs > next.startMs) {
        endMs = Math.min(endMs, next.startMs);
      }
      return {
        id: idx,
        startMs: c.startMs,
        endMs,
        text: c.text,
        translation: c.translation,
        translationSource: c.translationSource,
      };
    });
  }

  function formatTimestamp(ms) {
    const num = Number(ms);
    const totalSec = Number.isFinite(num) ? Math.max(0, Math.floor(num / 1000)) : 0;
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const mm = String(m).padStart(h > 0 ? 2 : 1, '0');
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function computeCuesFingerprint(cues) {
    if (!Array.isArray(cues) || cues.length === 0) return '0_0';
    // FNV-1a 32-bit hash over cue count, ids, timestamps, and normalized text
    let hash = 0x811c9dc5;
    const feed = (str) => {
      for (let i = 0; i < str.length; i++) {
        hash ^= str.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193) >>> 0;
      }
    };
    const n = cues.length;
    feed(String(n));
    // Hash every cue for <= 600 cues, or evenly strided 300 cues + endpoints for huge transcripts
    const step = n > 600 ? Math.max(1, Math.floor(n / 300)) : 1;
    for (let i = 0; i < n; i += step) {
      const c = cues[i];
      if (!c) continue;
      feed(`|${c.id ?? i}:${Math.round(Number(c.startMs) || 0)}:${String(c.text || '').trim().slice(0, 48)}`);
    }
    if (step > 1) {
      const last = cues[n - 1];
      if (last) {
        feed(`|end:${last.id ?? n - 1}:${Math.round(Number(last.startMs) || 0)}:${String(last.text || '').trim().slice(0, 48)}`);
      }
    }
    return `${n}_${hash.toString(36)}`;
  }

  const api = {
    isCjkLang,
    decodeHtmlEntities,
    cleanCueText,
    detectXmlLang,
    parseTtmlTimeToMs,
    parseNetflixSubtitles,
    parseTimedText,
    normalizeCues,
    alignTranslationCues,
    planTranslationBatches,
    planTranscribeChunks,
    mergeTranscriptChunks,
    formatTimestamp,
    computeCuesFingerprint,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    globalScope.SubLite = globalScope.SubLite || {};
    globalScope.SubLite.SubtitleParser = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
