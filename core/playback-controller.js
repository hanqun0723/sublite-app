(function (globalScope) {
  'use strict';

  /**
   * Binary search for the active cue at timeMs (startMs <= timeMs < endMs).
   * Returns -1 if timeMs falls in a gap between cues.
   */
  function findActiveCueIndex(cues, timeMs) {
    if (!Array.isArray(cues) || cues.length === 0 || !Number.isFinite(timeMs)) return -1;
    let lo = 0;
    let hi = cues.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const cue = cues[mid];
      if (timeMs < cue.startMs) {
        hi = mid - 1;
      } else if (timeMs >= cue.endMs) {
        lo = mid + 1;
      } else {
        return mid;
      }
    }
    return -1;
  }

  /**
   * Returns the index of the last cue whose startMs <= timeMs, or -1 if before the first cue.
   */
  function findLastStartedCueIndex(cues, timeMs) {
    if (!Array.isArray(cues) || cues.length === 0 || !Number.isFinite(timeMs)) return -1;
    let lo = 0;
    let hi = cues.length - 1;
    let ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (cues[mid].startMs <= timeMs) {
        ans = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return ans;
  }

  class PlaybackController {
    constructor(options = {}) {
      this.cues = [];
      this.autoPause = Boolean(options.autoPause);
      this.endBufferMs = typeof options.endBufferMs === 'number' ? options.endBufferMs : 70;
      this.nextCueGuardMs = typeof options.nextCueGuardMs === 'number' ? options.nextCueGuardMs : 0;
      this.activeIndex = -1;
      this.focusedIndex = -1; // active cue, or cue we just paused at
      this.pausedCueId = null; // prevents re-pausing on the same cue after user resumes
    }

    setCues(cues) {
      this.cues = Array.isArray(cues) ? cues : [];
      this.activeIndex = -1;
      this.focusedIndex = -1;
      this.pausedCueId = null;
    }

    updateCuesPreserveState(cues) {
      const prevCues = this.cues;
      const prevActive =
        this.activeIndex >= 0 && this.activeIndex < prevCues.length
          ? prevCues[this.activeIndex]
          : null;
      const prevFocused =
        this.focusedIndex >= 0 && this.focusedIndex < prevCues.length
          ? prevCues[this.focusedIndex]
          : null;
      const prevPaused =
        this.pausedCueId !== null
          ? prevCues.find((c) => c && c.id === this.pausedCueId) || null
          : null;

      this.cues = Array.isArray(cues) ? cues : [];

      const findRemappedIndex = (oldCue) => {
        if (!oldCue || this.cues.length === 0) return -1;
        // 1. Exact startMs + text match
        let idx = this.cues.findIndex(
          (c) => c && c.startMs === oldCue.startMs && c.text === oldCue.text
        );
        if (idx !== -1) return idx;
        // 2. Near startMs (<= 250ms) + exact text match
        idx = this.cues.findIndex(
          (c) => c && Math.abs(c.startMs - oldCue.startMs) <= 250 && c.text === oldCue.text
        );
        if (idx !== -1) return idx;
        // 3. Exact startMs match (e.g., text updated/translated in place)
        idx = this.cues.findIndex((c) => c && c.startMs === oldCue.startMs);
        if (idx !== -1) return idx;
        // 4. Midpoint containment fallback
        const mid = Number.isFinite(oldCue.endMs)
          ? (oldCue.startMs + oldCue.endMs) / 2
          : oldCue.startMs;
        return findActiveCueIndex(this.cues, mid);
      };

      this.activeIndex = prevActive ? findRemappedIndex(prevActive) : -1;
      this.focusedIndex = prevFocused ? findRemappedIndex(prevFocused) : -1;

      if (prevPaused) {
        const pausedIdx = findRemappedIndex(prevPaused);
        this.pausedCueId = pausedIdx !== -1 ? this.cues[pausedIdx].id : null;
      } else if (this.pausedCueId !== null) {
        const stillExists = this.cues.some((c) => c && c.id === this.pausedCueId);
        if (!stillExists) this.pausedCueId = null;
      }
    }

    setAutoPause(enabled) {
      this.autoPause = Boolean(enabled);
      if (!this.autoPause) {
        this.pausedCueId = null;
      }
    }

    getPauseThresholdMs(cueIndex, playbackRate = 1) {
      const cue = this.cues[cueIndex];
      if (!cue) return Infinity;
      const rate = Math.max(0.5, Math.min(2.5, Number(playbackRate) || 1));
      let threshold = cue.endMs - this.endBufferMs * rate;
      const nextCue = this.cues[cueIndex + 1];
      if (nextCue && this.nextCueGuardMs > 0) {
        threshold = Math.min(threshold, nextCue.startMs - this.nextCueGuardMs * rate);
      }
      // Never cut off ultra-short cues too early; keep at least ~65% of cue played
      const minPlayEnd = Math.min(
        cue.endMs - 30,
        Math.max(cue.startMs + 250, cue.startMs + (cue.endMs - cue.startMs) * 0.65)
      );
      return Math.max(minPlayEnd, threshold);
    }

    /**
     * Evaluates playback state at the current video timestamp.
     * Returns { activeIndex, focusedIndex, shouldPause, cue }.
     */
    tick(timeMs, isPlaying, playbackRate = 1) {
      if (this.cues.length === 0 || !Number.isFinite(timeMs)) {
        return { activeIndex: -1, focusedIndex: this.cues.length === 0 ? -1 : this.focusedIndex, shouldPause: false, cue: null };
      }

      const activeIdx = findActiveCueIndex(this.cues, timeMs);
      let shouldPause = false;

      if (activeIdx !== -1) {
        // Handle back-to-back cues (zero gap): if a frame jumped directly from focusedIndex into activeIdx,
        // still trigger auto-pause for the cue we just finished instead of skipping it!
        if (
          this.autoPause &&
          isPlaying &&
          this.focusedIndex !== -1 &&
          activeIdx > this.focusedIndex
        ) {
          const prevCue = this.cues[this.focusedIndex];
          if (
            prevCue &&
            this.pausedCueId !== prevCue.id &&
            timeMs >= this.getPauseThresholdMs(this.focusedIndex, playbackRate) &&
            timeMs <= prevCue.endMs + 450
          ) {
            this.pausedCueId = prevCue.id;
            return {
              activeIndex: this.focusedIndex,
              focusedIndex: this.focusedIndex,
              shouldPause: true,
              cue: prevCue,
            };
          }
        }

        const cue = this.cues[activeIdx];
        this.activeIndex = activeIdx;
        this.focusedIndex = activeIdx;

        // Clear pause guard once we move into a different cue
        if (this.pausedCueId !== null && this.pausedCueId !== cue.id) {
          this.pausedCueId = null;
        }

        const pauseThreshold = this.getPauseThresholdMs(activeIdx, playbackRate);

        // Clear pause guard if user manually rewound inside an already auto-paused cue
        if (this.pausedCueId === cue.id && timeMs < pauseThreshold - 250) {
          this.pausedCueId = null;
        }

        if (
          this.autoPause &&
          isPlaying &&
          this.pausedCueId !== cue.id &&
          timeMs >= pauseThreshold
        ) {
          this.pausedCueId = cue.id;
          shouldPause = true;
        }

        return {
          activeIndex: activeIdx,
          focusedIndex: this.focusedIndex,
          shouldPause,
          cue,
        };
      }

      // In a silence gap between cues: check if we just crossed the end of our focused cue
      const prevIdx = findLastStartedCueIndex(this.cues, timeMs);
      let pausedCue = null;
      if (
        this.autoPause &&
        isPlaying &&
        this.focusedIndex !== -1 &&
        prevIdx === this.focusedIndex
      ) {
        const focusedCue = this.cues[this.focusedIndex];
        if (
          focusedCue &&
          this.pausedCueId !== focusedCue.id &&
          timeMs >= this.getPauseThresholdMs(this.focusedIndex, playbackRate) &&
          timeMs <= focusedCue.endMs + 450
        ) {
          this.pausedCueId = focusedCue.id;
          shouldPause = true;
          pausedCue = focusedCue;
        }
      }

      this.activeIndex = -1;
      if (!shouldPause) {
        this.focusedIndex = prevIdx;
        if (prevIdx === -1) {
          this.pausedCueId = null;
        }
      }

      return {
        activeIndex: -1,
        focusedIndex: this.focusedIndex,
        shouldPause,
        cue: shouldPause ? pausedCue : null,
      };
    }

    /**
     * Resolves target cue for A (prev), S (replay), D (next).
     * Returns { targetIndex, seekMs } or null if no cues exist.
     */
    computeJump(action, currentTimeMs) {
      if (this.cues.length === 0) return null;

      const activeIdx = findActiveCueIndex(this.cues, currentTimeMs);
      const lastStarted = findLastStartedCueIndex(this.cues, currentTimeMs);
      const anchor = activeIdx !== -1 ? activeIdx : (this.focusedIndex !== -1 ? this.focusedIndex : lastStarted);

      let targetIndex = 0;
      if (action === 'replay') {
        targetIndex = anchor !== -1 ? anchor : 0;
      } else if (action === 'prev') {
        targetIndex = anchor > 0 ? anchor - 1 : 0;
      } else if (action === 'next') {
        if (anchor === -1) {
          targetIndex = 0;
        } else {
          targetIndex = Math.min(this.cues.length - 1, anchor + 1);
        }
      } else {
        return null;
      }

      const targetCue = this.cues[targetIndex];
      this.activeIndex = targetIndex;
      this.focusedIndex = targetIndex;
      // Jumping intentionally resets pause guard so the newly chosen cue will pause at its end if autoPause is on
      this.pausedCueId = null;

      return {
        targetIndex,
        seekMs: targetCue.startMs,
        cue: targetCue,
      };
    }

    notifyManualSeek(cueIndex) {
      if (cueIndex >= 0 && cueIndex < this.cues.length) {
        this.activeIndex = cueIndex;
        this.focusedIndex = cueIndex;
        this.pausedCueId = null;
      }
    }
  }

  const api = {
    findActiveCueIndex,
    findLastStartedCueIndex,
    PlaybackController,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    globalScope.SubLite = globalScope.SubLite || {};
    globalScope.SubLite.PlaybackController = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
