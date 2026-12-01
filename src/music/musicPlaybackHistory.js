import { musicLibraryApi } from '../services/musicLibraryApi';

const MIN_MS = 30_000;
/** Generations remembered for "already recorded" (older ones can no longer tick). */
const MAX_TRACKED_GENERATIONS = 50;
let historyEnabled = true;
let settingsLoaded = false;
/** @type {Promise<boolean> | null} */
let settingsPromise = null;
/** Bumped on logout / account switch: results started for a previous user are dropped. */
let userEpoch = 0;
const sentForGeneration = new Map();

export async function ensureMusicHistorySettings() {
  if (settingsLoaded) return historyEnabled;
  // Player ticks call this several times per second: share one in-flight request.
  if (!settingsPromise) {
    const epoch = userEpoch;
    const promise = (async () => {
      let enabled = true;
      try {
        const s = await musicLibraryApi.getSettings();
        enabled = s?.historyEnabled !== false;
      } catch {
        enabled = true;
      }
      // Settings are per user: never apply a response that belongs to a previous account.
      if (epoch === userEpoch) {
        historyEnabled = enabled;
        settingsLoaded = true;
      }
      return enabled;
    })().finally(() => {
      if (settingsPromise === promise) settingsPromise = null;
    });
    settingsPromise = promise;
  }
  return settingsPromise;
}

export function resetMusicHistorySession(generation) {
  sentForGeneration.delete(generation);
}

/** Forget per-user history state (logout, account switch, session cleared). */
export function resetMusicHistoryUserState() {
  userEpoch += 1;
  historyEnabled = true;
  settingsLoaded = false;
  settingsPromise = null;
  sentForGeneration.clear();
}

/**
 * @param {{ externalId: string, generation: number, currentTimeSec: number, isPlaying: boolean }} payload
 */
export async function maybeRecordMusicPlayHistory(payload) {
  if (!payload.isPlaying || !payload.externalId) return;
  if (payload.currentTimeSec * 1000 < MIN_MS) return;
  if (sentForGeneration.get(payload.generation)) return;

  // Claim the generation before any await: `timeupdate` fires ~4×/s, and claiming after
  // the settings request let several ticks POST the same play.
  sentForGeneration.set(payload.generation, true);
  if (sentForGeneration.size > MAX_TRACKED_GENERATIONS) {
    sentForGeneration.delete(sentForGeneration.keys().next().value);
  }

  const epoch = userEpoch;
  const enabled = await ensureMusicHistorySettings();
  // Account changed while waiting: do not record the previous user's play.
  if (epoch !== userEpoch || !enabled) return;

  try {
    await musicLibraryApi.recordPlay(payload.externalId, Math.floor(payload.currentTimeSec * 1000));
  } catch {
    // One attempt per playback: retrying on the next tick turned a failing API
    // into a POST loop (~4 req/s while playing). History is best-effort.
  }
}
