import {
  CLOUDINARY_DISPLAY_WIDTH,
  cloudinaryDisplayWidth,
} from './cloudinaryDisplayProfiles';
import { googleAvatarDisplayUrl, isGoogleAvatarUrl } from './googleAvatarDisplayUrl';

const CLOUDINARY_DELIVERY_HOST = /(^|\.)res\.cloudinary\.com$/i;
const GOOGLE_AVATAR_HOST =
  /(^|\.)googleusercontent\.com$|(^|\.)ggpht\.com$/i;

const IMAGE_UPLOAD_MARKER = '/image/upload/';
const SKIP_EXTENSIONS = /\.(gif|svg|svgz)(\?|$)/i;

/**
 * @param {string | null | undefined} url
 */
export function isOptimizablePublicCloudinaryImageUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:')
  ) {
    return false;
  }

  let parsed;
  try {
    parsed = new URL(trimmed, 'https://lunmeyo.com');
  } catch {
    return false;
  }

  if (GOOGLE_AVATAR_HOST.test(parsed.hostname)) return false;
  if (!CLOUDINARY_DELIVERY_HOST.test(parsed.hostname)) return false;

  const pathname = parsed.pathname;
  if (!pathname.includes(IMAGE_UPLOAD_MARKER)) return false;
  if (pathname.includes('/image/authenticated/')) return false;
  if (pathname.includes('/private/')) return false;
  if (/\/upload\/s--[^/]+--\//.test(pathname)) return false;
  if (parsed.search.includes('__cld_token__')) return false;

  const pathAfterUpload = pathname.split(IMAGE_UPLOAD_MARKER)[1] || '';
  if (SKIP_EXTENSIONS.test(pathAfterUpload)) return false;

  return true;
}

/**
 * @param {number} width
 */
function buildTransformChain(width) {
  return `f_auto,q_auto,c_limit,w_${width}`;
}

/**
 * Strip leading transformation path segments (comma-separated params).
 * @param {string} afterUpload
 */
const TRANSFORM_SEGMENT =
  /^([a-z]{1,3}_[\w:-]+|[a-f0-9]{32})(,[\w:_.-]+)*$/i;

function stripLeadingTransforms(afterUpload) {
  const parts = afterUpload.split('/').filter(Boolean);
  while (parts.length > 0) {
    const seg = parts[0];
    if (/^v\d+$/.test(seg)) break;
    if (seg.includes(',') || TRANSFORM_SEGMENT.test(seg)) {
      parts.shift();
      continue;
    }
    break;
  }
  return parts.join('/');
}

/**
 * @param {string} url
 * @param {number} width
 */
function applyWidthTransform(url, width) {
  return applyTransform(url, buildTransformChain(width));
}

function applyTransform(url, chain) {
  const queryIndex = url.indexOf('?');
  const pathPart = queryIndex === -1 ? url : url.slice(0, queryIndex);
  const query = queryIndex === -1 ? '' : url.slice(queryIndex);

  if (pathPart.includes(chain)) {
    return url;
  }

  if (/c_limit,w_\d+/.test(pathPart) && /f_auto/.test(pathPart) && /q_auto/.test(pathPart)) {
    return url;
  }

  const markerIndex = pathPart.indexOf(IMAGE_UPLOAD_MARKER);
  if (markerIndex === -1) return url;

  const prefix = pathPart.slice(0, markerIndex + IMAGE_UPLOAD_MARKER.length);
  const afterUpload = pathPart.slice(markerIndex + IMAGE_UPLOAD_MARKER.length);
  const assetPath = stripLeadingTransforms(afterUpload);
  if (!assetPath) return url;

  return `${prefix}${chain}/${assetPath}${query}`;
}

/**
 * Display-time Cloudinary image delivery URL. Returns the original when optimization is unsafe.
 *
 * @param {string | null | undefined} url Canonical stored URL.
 * @param {string} [profile] Key from CLOUDINARY_DISPLAY_PROFILE.
 * @returns {string}
 */
export function cloudinaryDisplayUrl(url, profile) {
  if (!url || typeof url !== 'string') return url || '';
  const canonical = url.trim();
  if (isGoogleAvatarUrl(canonical)) {
    const width = cloudinaryDisplayWidth(profile) || 96;
    return googleAvatarDisplayUrl(canonical, width);
  }
  if (!isOptimizablePublicCloudinaryImageUrl(canonical)) {
    return canonical;
  }

  const width = cloudinaryDisplayWidth(profile);
  if (!width) return canonical;

  return applyWidthTransform(canonical, width);
}

/**
 * @param {string} url
 * @param {number} width
 */
export function cloudinaryDisplayUrlForWidth(url, width) {
  if (!url || typeof url !== 'string') return url || '';
  const canonical = url.trim();
  if (!isOptimizablePublicCloudinaryImageUrl(canonical)) return canonical;
  if (!Number.isFinite(width) || width <= 0) return canonical;
  return applyWidthTransform(canonical, Math.round(width));
}

/**
 * A square cut from the centre of the photo, never enlarged beyond the original: a sharp tile of any proportions.
 * @param {string} url
 * @param {number} size side in device pixels
 */
export function cloudinarySquareUrl(url, size) {
  if (!isOptimizablePublicCloudinaryImageUrl(url)) return url || '';
  const side = Math.round(size);
  return applyTransform(url.trim(), `f_auto,q_auto,c_lfill,g_center,w_${side},h_${side}`);
}

/**
 * @param {string} url
 * @param {number[]} widths
 * @returns {string | undefined}
 */
export function cloudinaryDisplaySrcSet(url, widths = []) {
  if (!url || !widths.length) return undefined;
  const canonical = url.trim();
  if (!isOptimizablePublicCloudinaryImageUrl(canonical)) return undefined;

  const unique = [...new Set(widths.map((w) => Math.round(w)).filter((w) => w > 0))].sort(
    (a, b) => a - b,
  );
  if (!unique.length) return undefined;

  return unique
    .map((w) => `${cloudinaryDisplayUrlForWidth(canonical, w)} ${w}w`)
    .join(', ');
}

/** Feed gallery: layout caps ~420px logical width on mobile. */
export const CLOUDINARY_FEED_MAIN_SIZES =
  '(max-width: 767px) min(92vw, 420px), (max-width: 1199px) min(88vw, 680px), 840px';

export const CLOUDINARY_FEED_TILE_SIZES =
  '(max-width: 767px) 44vw, (max-width: 1199px) 30vw, 280px';

export { CLOUDINARY_DISPLAY_WIDTH };