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

function isAllowedLunmeyoCdnHost(hostname) {
  return String(hostname ?? '').toLowerCase().endsWith('res.cloudinary.com');
}

/**
 * LUNMEYO tracks play from a Cloudinary download link that expires (`expires_at`). Its `api_key` is the public id of
 * the account that every signed Cloudinary request carries, not a secret; no other address may have one.
 * @param {URL} url
 */
function isExpiringLunmeyoLink(url) {
  return (
    url.hostname.toLowerCase() === 'api.cloudinary.com' &&
    /^\/v1_1\/[^/]+\/video\/download$/.test(url.pathname) &&
    Number(url.searchParams.get('expires_at')) > 0
  );
}

/**
 * @param {string} rawUrl
 * @param {{ provider?: string }} [opts]
 * @returns {string}
 */
export function assertSafeMusicStreamUrl(rawUrl, opts = {}) {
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

  const provider = String(opts.provider ?? 'audius').toLowerCase();
  if (provider === 'lunmeyo' && isExpiringLunmeyoLink(parsed)) return parsed.href;

  const lower = parsed.href.toLowerCase();
  if (lower.includes('x-api-key') || lower.includes('api_key')) {
    throw new Error('MUSIC_STREAM_REDIRECT_INVALID');
  }

  const hostOk =
    provider === 'lunmeyo'
      ? isAllowedLunmeyoCdnHost(parsed.hostname)
      : isAllowedAudiusCdnHost(parsed.hostname);

  if (!hostOk) throw new Error('MUSIC_STREAM_REDIRECT_INVALID');

  return parsed.href;
}

/**
 * Browser-only: credentialed fetch to stream redirect cannot expose `Location` (opaque redirect).
 * @returns {boolean}
 */
export function isOpaqueCrossOriginStreamRedirect() {
  return true;
}