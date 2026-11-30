import { musicLibraryApi } from '../services/musicLibraryApi';

const MIN_MS = 30_000;
let historyEnabled = true;
let settingsLoaded = false;
const sentForGeneration = new Map();

export async function ensureMusicHistorySettings() {
  if (settingsLoaded) return historyEnabled;
  try {
    const s = await musicLibraryApi.getSettings();
    historyEnabled = s?.historyEnabled !== false;
  } catch {
    historyEnabled = true;
  }
  settingsLoaded = true;
  return historyEnabled;
}

export function resetMusicHistorySession(generation) {
  sentForGeneration.delete(generation);
}

/**
 * @param {{ externalId: string, generation: number, currentTimeSec: number, isPlaying: boolean }} payload
 */
export async function maybeRecordMusicPlayHistory(payload) {
  if (!payload.isPlaying || !payload.externalId) return;
  if (payload.currentTimeSec * 1000 < MIN_MS) return;
  if (sentForGeneration.get(payload.generation)) return;

  await ensureMusicHistorySettings();
  if (!historyEnabled) return;

  sentForGeneration.set(payload.generation, true);
  try {
    await musicLibraryApi.recordPlay(payload.externalId, Math.floor(payload.currentTimeSec * 1000));
  } catch {
    sentForGeneration.delete(payload.generation);
  }
}