const PREFS_KEY = 'meyou_music_prefs_v1';

/**
 * @typedef {'off' | 'all' | 'one'} MusicRepeatMode
 */

/**
 * @returns {{
 *   volume?: number;
 *   isMuted?: boolean;
 *   repeatMode?: MusicRepeatMode;
 *   shuffle?: boolean;
 *   lastTrackExternalId?: string;
 *   lastPositionSec?: number;
 *   lastOwnerUserId?: string;
 * }}
 */
export function readMusicPlayerPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * @param {Record<string, unknown>} patch
 */
export function writeMusicPlayerPrefs(patch) {
  try {
    const prev = readMusicPlayerPrefs();
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...prev, ...patch }));
  } catch {
    /* ignore */
  }
}

export function clearMusicPlayerPrefs() {
  try {
    localStorage.removeItem(PREFS_KEY);
  } catch {
    /* ignore */
  }
}

export function clearMusicLastTrackPrefs() {
  try {
    const prev = readMusicPlayerPrefs();
    delete prev.lastTrackExternalId;
    delete prev.lastPositionSec;
    delete prev.lastOwnerUserId;
    localStorage.setItem(PREFS_KEY, JSON.stringify(prev));
  } catch {
    /* ignore */
  }
}