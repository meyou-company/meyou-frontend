import { normalizeElementDuration } from './audioDuration';

const SEEK_PROBE_SECONDS = 1e7;

/** @type {Map<string, number>} */
const resolvedByKey = new Map();

/** @type {Map<string, Promise<number | null>>} */
const inflightByKey = new Map();

export function getCachedAudioProbeDuration(cacheKey) {
  if (!cacheKey) return null;
  return resolvedByKey.get(cacheKey) ?? null;
}

/** @internal */
export function clearAudioDurationProbeCacheForTests() {
  resolvedByKey.clear();
  inflightByKey.clear();
}

/**
 * WebM/Opus from MediaRecorder often reports duration 0 until seek-to-end (Chrome/Safari).
 * Uses metadata preload only; does not decode the entire file up front.
 *
 * @param {HTMLAudioElement | null | undefined} audio
 * @param {{
 *   timeoutMs?: number;
 *   cacheKey?: string;
 *   signal?: AbortSignal;
 *   mayRestorePosition?: () => boolean;
 * }} [options]
 */
export function probeAudioElementDuration(audio, options = {}) {
  const {
    timeoutMs = 12000,
    cacheKey,
    signal,
    mayRestorePosition = () => true,
  } = options;

  if (signal?.aborted) return Promise.resolve(null);
  if (!audio) return Promise.resolve(null);

  const key = cacheKey || audio.currentSrc || audio.src || '';
  if (key && resolvedByKey.has(key)) {
    return Promise.resolve(resolvedByKey.get(key) ?? null);
  }
  if (key && inflightByKey.has(key)) {
    return inflightByKey.get(key) ?? Promise.resolve(null);
  }

  const immediate = normalizeElementDuration(audio.duration);
  if (immediate) {
    if (key) resolvedByKey.set(key, immediate);
    return Promise.resolve(immediate);
  }

  const run = new Promise((resolve) => {
    let settled = false;
    let seekRestore = 0;

    const finish = (value) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (signal?.aborted) {
        resolve(null);
        return;
      }
      if (audio && mayRestorePosition()) {
        try {
          if (audio.currentTime !== seekRestore) {
            audio.currentTime = seekRestore;
          }
        } catch {
          /* ignore */
        }
      }
      const normalized = normalizeElementDuration(value);
      if (key && normalized != null) {
        resolvedByKey.set(key, normalized);
      }
      resolve(normalized);
    };

    const tryRead = () => {
      if (signal?.aborted) return false;
      const d = normalizeElementDuration(audio.duration);
      if (d) {
        finish(d);
        return true;
      }
      return false;
    };

    const seekToProbe = () => {
      if (signal?.aborted) {
        finish(null);
        return;
      }
      if (tryRead()) return;
      seekRestore = audio.currentTime;
      const onSeeked = () => {
        audio.removeEventListener('seeked', onSeeked);
        if (signal?.aborted) {
          finish(null);
          return;
        }
        if (tryRead()) return;
        const fromPosition = normalizeElementDuration(audio.currentTime);
        finish(fromPosition);
      };
      audio.addEventListener('seeked', onSeeked);
      try {
        audio.currentTime = SEEK_PROBE_SECONDS;
      } catch {
        finish(null);
      }
    };

    const onAbort = () => finish(null);

    const cleanup = () => {
      window.clearTimeout(timer);
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('durationchange', onDurationChange);
      audio.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
    };

    const onDurationChange = () => {
      tryRead();
    };

    const onMeta = () => {
      if (tryRead()) return;
      seekToProbe();
    };

    const onError = () => finish(null);

    const timer = window.setTimeout(() => finish(null), timeoutMs);

    signal?.addEventListener('abort', onAbort);

    audio.addEventListener('durationchange', onDurationChange);
    audio.addEventListener('error', onError, { once: true });

    if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
      onMeta();
    } else {
      audio.addEventListener('loadedmetadata', onMeta, { once: true });
    }
  });

  if (key) {
    inflightByKey.set(key, run);
    void run.finally(() => {
      inflightByKey.delete(key);
    });
  }

  return run;
}