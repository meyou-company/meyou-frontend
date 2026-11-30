import { normalizeElementDuration } from './audioDuration';

const SEEK_PROBE_SECONDS = 1e7;

/**
 * WebM/Opus from MediaRecorder often reports duration 0 until seek-to-end (Chrome/Safari).
 * Uses metadata preload only; does not decode the entire file up front.
 */
export function probeAudioElementDuration(audio, { timeoutMs = 12000 } = {}) {
  if (!audio) return Promise.resolve(null);

  const immediate = normalizeElementDuration(audio.duration);
  if (immediate) return Promise.resolve(immediate);

  return new Promise((resolve) => {
    let settled = false;
    let seekRestore = 0;

    const finish = (value) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (audio) {
        const restored = normalizeElementDuration(seekRestore);
        if (restored != null && audio.currentTime !== restored) {
          try {
            audio.currentTime = restored;
          } catch {
            /* ignore */
          }
        }
      }
      resolve(normalizeElementDuration(value));
    };

    const tryRead = () => {
      const d = normalizeElementDuration(audio.duration);
      if (d) {
        finish(d);
        return true;
      }
      return false;
    };

    const seekToProbe = () => {
      if (tryRead()) return;
      seekRestore = audio.currentTime;
      const onSeeked = () => {
        audio.removeEventListener('seeked', onSeeked);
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

    const cleanup = () => {
      window.clearTimeout(timer);
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('durationchange', onDurationChange);
      audio.removeEventListener('error', onError);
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

    audio.addEventListener('durationchange', onDurationChange);
    audio.addEventListener('error', onError, { once: true });

    if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
      onMeta();
    } else {
      audio.addEventListener('loadedmetadata', onMeta, { once: true });
    }
  });
}