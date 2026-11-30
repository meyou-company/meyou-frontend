/**
 * In-memory CDN redirect cache aligned with backend MUSIC_CACHE_TTL_STREAM_SEC (default 120s).
 * Frontend TTL is intentionally shorter to avoid stale redirects.
 */
export const MUSIC_STREAM_CACHE_TTL_MS = 90 * 1000;
export const MUSIC_STREAM_MAX_REFRESH_ATTEMPTS = 1;

/** @type {Map<string, { url: string; at: number }>} */
const cache = new Map();

/** @type {Map<string, number>} */
const refreshAttempts = new Map();

export function getCachedMusicStreamUrl(externalId) {
  const id = String(externalId ?? '').trim();
  if (!id) return null;
  const row = cache.get(id);
  if (!row) return null;
  if (Date.now() - row.at > MUSIC_STREAM_CACHE_TTL_MS) {
    cache.delete(id);
    return null;
  }
  return row.url;
}

export function setCachedMusicStreamUrl(externalId, url) {
  const id = String(externalId ?? '').trim();
  const u = String(url ?? '').trim();
  if (!id || !u) return;
  cache.set(id, { url: u, at: Date.now() });
  refreshAttempts.delete(id);
}

export function invalidateMusicStreamUrl(externalId) {
  const id = String(externalId ?? '').trim();
  if (!id) return;
  cache.delete(id);
}

export function canRefreshMusicStreamUrl(externalId) {
  const id = String(externalId ?? '').trim();
  const n = refreshAttempts.get(id) ?? 0;
  return n < MUSIC_STREAM_MAX_REFRESH_ATTEMPTS;
}

export function markMusicStreamRefreshAttempt(externalId) {
  const id = String(externalId ?? '').trim();
  refreshAttempts.set(id, (refreshAttempts.get(id) ?? 0) + 1);
}

export function clearMusicStreamCache() {
  cache.clear();
  refreshAttempts.clear();
}