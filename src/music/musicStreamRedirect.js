import { apiPath, getSessionAccessToken, resolvedApiBaseUrl } from '../services/api';
import { getClientDeviceId, getStoredSessionId } from '../utils/clientDeviceId';

const BLOCKED_STREAM_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0']);

/**
 * @param {string} hostname
 */
function isAllowedAudiusCdnHost(hostname) {
  const host = String(hostname ?? '').toLowerCase();
  if (!host || BLOCKED_STREAM_HOSTS.has(host)) return false;
  if (host === '169.254.169.254' || host.endsWith('.internal')) return false;
  if (
    host.includes('audius') ||
    host.includes('audiusindex.org') ||
    host.includes('theblueprint.xyz') ||
    host.includes('creatornode') ||
    host.endsWith('.audius.co') ||
    host.endsWith('.audius-content.net') ||
    host.includes('audius-content-')
  ) {
    return true;
  }
  return false;
}

/**
 * @param {string} rawUrl
 * @returns {string}
 */
export function assertSafeMusicStreamUrl(rawUrl) {
  const value = String(rawUrl ?? '').trim();
  if (!value) throw new Error('MUSIC_STREAM_REDIRECT_MISSING');

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('MUSIC_STREAM_REDIRECT_INVALID');
  }

  if (parsed.protocol !== 'https:') throw new Error('MUSIC_STREAM_REDIRECT_INVALID');
  if (parsed.username || parsed.password) throw new Error('MUSIC_STREAM_REDIRECT_INVALID');

  const lower = parsed.href.toLowerCase();
  if (lower.includes('x-api-key') || lower.includes('api_key') || lower.includes('token=')) {
    throw new Error('MUSIC_STREAM_REDIRECT_INVALID');
  }

  if (!isAllowedAudiusCdnHost(parsed.hostname)) {
    throw new Error('MUSIC_STREAM_REDIRECT_INVALID');
  }

  return parsed.href;
}

/**
 * Build absolute API URL for stream redirect resolution (credentialed fetch only).
 * @param {string} externalId
 */
export function musicStreamApiUrl(externalId) {
  const id = encodeURIComponent(String(externalId ?? '').trim());
  const resourcePath = apiPath(`/music/tracks/${id}/stream`);
  const base = String(resolvedApiBaseUrl).replace(/\/$/, '');

  if (/^https?:\/\//i.test(base)) {
    return `${base}/${resourcePath.replace(/^\//, '')}`;
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const prefix = base.startsWith('/') ? base : `/${base}`;
  const lead = resourcePath.startsWith('/') ? resourcePath : `/${resourcePath}`;
  return `${origin}${prefix}${lead}`.replace(/([^:]\/)\/+/g, '$1');
}

function buildStreamFetchHeaders() {
  /** @type {Record<string, string>} */
  const headers = {
    Accept: '*/*',
    'X-Lunmeyo-Device-Id': getClientDeviceId(),
  };
  const sid = getStoredSessionId();
  if (sid) headers['X-Lunmeyo-Session-Id'] = sid;
  const token = getSessionAccessToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

/**
 * Resolve Audius CDN URL via authenticated API without following cross-origin redirect (CORS-safe).
 * @param {string} externalId
 * @param {AbortSignal} [signal]
 * @returns {Promise<string>}
 */
export async function fetchMusicStreamRedirectUrl(externalId, signal) {
  const url = musicStreamApiUrl(externalId);

  const res = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    redirect: 'manual',
    signal,
    headers: buildStreamFetchHeaders(),
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error('MUSIC_STREAM_UNAUTHORIZED');
  }

  if (res.type === 'opaqueredirect' || res.status === 0) {
    const fallback =
      res.url && res.url !== url && res.url.startsWith('https://') ? res.url : null;
    if (fallback) return assertSafeMusicStreamUrl(fallback);
    throw new Error('MUSIC_STREAM_REDIRECT_MISSING');
  }

  if (res.status !== 301 && res.status !== 302 && res.status !== 303 && res.status !== 307 && res.status !== 308) {
    throw new Error('MUSIC_STREAM_REDIRECT_MISSING');
  }

  const location = res.headers.get('Location') || res.headers.get('location');
  if (!location) {
    throw new Error('MUSIC_STREAM_REDIRECT_MISSING');
  }

  const absolute = location.startsWith('http')
    ? location
    : new URL(location, url).href;

  return assertSafeMusicStreamUrl(absolute);
}