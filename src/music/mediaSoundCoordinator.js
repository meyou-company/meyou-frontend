import { useMusicPlayerStore } from '../zustand/useMusicPlayerStore';

/** @typedef {'call' | 'live' | 'luna' | 'story' | 'voice' | 'video' | 'other'} MediaSoundKind */

export const MEDIA_SOUND_PRIORITY = {
  call: 100,
  live: 90,
  luna: 80,
  story: 60,
  voice: 50,
  video: 40,
  other: 10,
};

/** @type {Map<string, { priority: number, kind: MediaSoundKind }>} */
const activeHolders = new Map();

let musicSuppressed = false;

function syncMusicSuppression() {
  const store = useMusicPlayerStore.getState();
  const shouldSuppress = activeHolders.size > 0;
  if (shouldSuppress && !musicSuppressed) {
    musicSuppressed = true;
    store.acquireExternalSuppression();
  } else if (!shouldSuppress && musicSuppressed) {
    musicSuppressed = false;
    store.releaseExternalSuppression();
  }
}

/**
 * Register an audible media source (unmuted / with sound).
 * @param {string} id Unique holder id per player instance
 * @param {number} priority Higher wins for logging; music pauses on any holder
 * @param {{ kind?: MediaSoundKind, hasAudio?: boolean }} [opts]
 */
export function mediaSoundAcquire(id, priority, opts = {}) {
  const hasAudio = opts.hasAudio !== false;
  if (!id || !hasAudio) return;
  activeHolders.set(id, {
    priority: Number(priority) || MEDIA_SOUND_PRIORITY.other,
    kind: opts.kind || 'other',
  });
  syncMusicSuppression();
}

export function mediaSoundRelease(id) {
  if (!id) return;
  if (!activeHolders.has(id)) return;
  activeHolders.delete(id);
  syncMusicSuppression();
}

export function mediaSoundActiveCount() {
  return activeHolders.size;
}

export function mediaSoundReset() {
  activeHolders.clear();
  syncMusicSuppression();
}

/** Clear holders without resuming music (logout / player teardown). */
export function mediaSoundForceReset() {
  activeHolders.clear();
  musicSuppressed = false;
}

/** @internal test helper */
export function mediaSoundSnapshot() {
  return [...activeHolders.entries()];
}