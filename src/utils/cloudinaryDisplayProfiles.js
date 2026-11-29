/** Named display widths — on-the-fly Cloudinary delivery only (canonical URLs unchanged). */
export const CLOUDINARY_DISPLAY_PROFILE = {
  AVATAR_SM: 'avatar-sm',
  AVATAR_MD: 'avatar-md',
  AVATAR_PROFILE: 'avatar-profile',
  THUMB: 'thumb',
  FEED: 'feed',
  FEED_MAIN: 'feed-main',
  COVER: 'cover',
  STORY: 'story',
};

/** @type {Record<string, number>} */
export const CLOUDINARY_DISPLAY_WIDTH = {
  [CLOUDINARY_DISPLAY_PROFILE.AVATAR_SM]: 96,
  [CLOUDINARY_DISPLAY_PROFILE.AVATAR_MD]: 128,
  [CLOUDINARY_DISPLAY_PROFILE.AVATAR_PROFILE]: 320,
  [CLOUDINARY_DISPLAY_PROFILE.THUMB]: 480,
  [CLOUDINARY_DISPLAY_PROFILE.FEED]: 840,
  [CLOUDINARY_DISPLAY_PROFILE.FEED_MAIN]: 1200,
  [CLOUDINARY_DISPLAY_PROFILE.COVER]: 1600,
  [CLOUDINARY_DISPLAY_PROFILE.STORY]: 1080,
};

/**
 * @param {string} [profile]
 * @returns {number | null}
 */
export function cloudinaryDisplayWidth(profile) {
  if (!profile) return null;
  const width = CLOUDINARY_DISPLAY_WIDTH[profile];
  return Number.isFinite(width) ? width : null;
}

/**
 * Map rendered avatar box (px) to a display profile.
 * @param {number | string | undefined} size
 * @returns {string}
 */
export function cloudinaryProfileFromPixelSize(size) {
  if (size == null) return CLOUDINARY_DISPLAY_PROFILE.AVATAR_MD;
  const px = typeof size === 'number' ? size : Number.parseInt(String(size), 10);
  if (!Number.isFinite(px) || px <= 0) {
    return CLOUDINARY_DISPLAY_PROFILE.AVATAR_MD;
  }
  if (px <= 44) return CLOUDINARY_DISPLAY_PROFILE.AVATAR_SM;
  if (px <= 72) return CLOUDINARY_DISPLAY_PROFILE.AVATAR_MD;
  if (px <= 140) return CLOUDINARY_DISPLAY_PROFILE.AVATAR_MD;
  return CLOUDINARY_DISPLAY_PROFILE.AVATAR_PROFILE;
}