import { isRepostCard } from './postShareContext';
import { splitPostMedia } from './postMedia';
import { cloudinaryDisplayUrlForWidth } from './cloudinaryDisplayUrl';

/** Main tile in a multi-image grid (~2fr of pmg on mobile). */
export const CLOUDINARY_FEED_MAIN_SIZES_GRID =
  '(max-width: 767px) min(61vw, 280px), (max-width: 1199px) min(40vw, 453px), 560px';

/** Single full-width tile inside a repost embed (extra inset). */
export const CLOUDINARY_FEED_MAIN_SIZES_EMBED_SINGLE =
  '(max-width: 767px) min(85vw, 380px), (max-width: 1199px) min(80vw, 600px), 720px';

export const FEED_LCP_SRCSET_WIDTHS = [280, 396, 525, 688];
export const FEED_LCP_SRCSET_WIDTHS_WIDE = [420, 525, 640, 840];

const MOBILE_MAX = 767;
const FEED_LCP_PRELOAD_WIDTH_MOBILE = 525;
const FEED_LCP_PRELOAD_WIDTH_DESKTOP = 688;

/**
 * First in-feed image URL (repost → original post media).
 * @param {object | null | undefined} post
 */
export function resolveFirstFeedImageUrl(post) {
  if (!post) return null;
  const target = isRepostCard(post) ? post.originalPost : post;
  if (!target) return null;
  const { images } = splitPostMedia(target);
  const url = images[0]?.url;
  return typeof url === 'string' && url.trim() ? url.trim() : null;
}

export function pickFeedLcpPreloadWidth(viewportWidth = typeof window !== 'undefined' ? window.innerWidth : MOBILE_MAX) {
  return viewportWidth <= MOBILE_MAX
    ? FEED_LCP_PRELOAD_WIDTH_MOBILE
    : FEED_LCP_PRELOAD_WIDTH_DESKTOP;
}

export function feedLcpPreloadHref(canonicalUrl, viewportWidth) {
  if (!canonicalUrl) return null;
  const width = pickFeedLcpPreloadWidth(viewportWidth);
  return cloudinaryDisplayUrlForWidth(canonicalUrl, width);
}

/** Layout of the first in-feed image (repost embed vs normal post). */
export function resolveFeedLcpPostLayout(post) {
  if (!post) return null;
  const narrowMainTile = isRepostCard(post);
  const target = narrowMainTile ? post.originalPost : post;
  if (!target) return null;
  const { images } = splitPostMedia(target);
  const canonical = images[0]?.url?.trim();
  if (!canonical) return null;
  return {
    canonical,
    imageCount: images.length,
    narrowMainTile,
  };
}

/**
 * Same delivery URL as the LCP <img> `src` (primarySrcWidth path), not a separate width guess.
 */
export function resolveFeedLcpImgSrc(post) {
  const layout = resolveFeedLcpPostLayout(post);
  if (!layout) return null;
  const width = resolveFeedLcpPrimarySrcWidth({
    isLcpTile: true,
    imageCount: layout.imageCount,
    narrowMainTile: layout.narrowMainTile,
  });
  if (!width) return null;
  return cloudinaryDisplayUrlForWidth(layout.canonical, width);
}

export function resolveFeedMainImageSizes({ imageCount, narrowMainTile }) {
  if (imageCount >= 2 && narrowMainTile) {
    return CLOUDINARY_FEED_MAIN_SIZES_GRID;
  }
  if (imageCount === 1 && narrowMainTile) {
    return CLOUDINARY_FEED_MAIN_SIZES_EMBED_SINGLE;
  }
  return undefined;
}

export function resolveFeedLcpSrcWidths({ isLcpTile, imageCount }) {
  if (!isLcpTile) return null;
  if (imageCount >= 2) return FEED_LCP_SRCSET_WIDTHS;
  return FEED_LCP_SRCSET_WIDTHS_WIDE;
}

export function resolveFeedLcpPrimarySrcWidth({ isLcpTile, imageCount, narrowMainTile }) {
  if (!isLcpTile) return null;
  if (imageCount >= 2 || narrowMainTile) return pickFeedLcpPreloadWidth();
  return pickFeedLcpPreloadWidth(
    typeof window !== 'undefined' && window.innerWidth > MOBILE_MAX ? 1024 : 440,
  );
}