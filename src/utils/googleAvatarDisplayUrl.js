const GOOGLE_AVATAR_HOST =
  /(^|\.)googleusercontent\.com$|(^|\.)ggpht\.com$/i;

const GOOGLE_SIZE_SUFFIX = /=s\d+(-[a-z])?$/i;

/**
 * Google CDN supports `=s{width}` (optional `-c` crop) for profile photos.
 * Does not mutate non-Google URLs.
 *
 * @param {string | null | undefined} url
 * @param {number} pixelSize
 */
export function googleAvatarDisplayUrl(url, pixelSize = 96) {
  if (!url || typeof url !== 'string') return url || '';
  const trimmed = url.trim();
  if (!trimmed) return '';

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return trimmed;
  }

  if (!GOOGLE_AVATAR_HOST.test(parsed.hostname)) return trimmed;

  const size = Math.min(512, Math.max(24, Math.round(pixelSize)));
  const withoutSize = trimmed.replace(GOOGLE_SIZE_SUFFIX, '');
  return `${withoutSize}=s${size}-c`;
}

export function isGoogleAvatarUrl(url) {
  if (!url || typeof url !== 'string') return false;
  try {
    return GOOGLE_AVATAR_HOST.test(new URL(url.trim()).hostname);
  } catch {
    return false;
  }
}