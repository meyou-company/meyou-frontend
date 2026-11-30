import { musicApi } from '../services/musicApi';
import { assertSafeMusicStreamUrl } from './musicStreamRedirect';
import {
  canRefreshMusicStreamUrl,
  getCachedMusicStreamUrl,
  invalidateMusicStreamUrl,
  markMusicStreamRefreshAttempt,
  setCachedMusicStreamUrl,
} from './musicStreamCache';

/**
 * Resolve playable CDN URL via authorized GET /playback JSON (not /stream redirect).
 * @param {string} externalId
 * @param {{ signal?: AbortSignal, forceRefresh?: boolean }} [opts]
 */
export async function resolveMusicStreamUrl(externalId, opts = {}) {
  const id = String(externalId ?? '').trim();
  if (!id) throw new Error('MUSIC_STREAM_ID_REQUIRED');

  if (!opts.forceRefresh) {
    const cached = getCachedMusicStreamUrl(id);
    if (cached) return cached;
  } else {
    invalidateMusicStreamUrl(id);
  }

  const gate = await musicApi.preparePlayback(id, opts.signal);
  const provider = gate?.track?.provider ?? 'audius';
  const url = assertSafeMusicStreamUrl(gate.streamUrl, { provider });
  setCachedMusicStreamUrl(id, url);
  return url;
}

/**
 * Refresh after playback error (bounded retries).
 */
export async function refreshMusicStreamUrlAfterError(externalId, signal) {
  if (!canRefreshMusicStreamUrl(externalId)) return null;
  markMusicStreamRefreshAttempt(externalId);
  invalidateMusicStreamUrl(externalId);
  return resolveMusicStreamUrl(externalId, { signal, forceRefresh: true });
}