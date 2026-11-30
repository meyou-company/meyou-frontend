/** Responsive widths (1x–3x) for public hero + auth logo cards (220–410 CSS px). */
export const BRAND_LOGO_WIDTHS = [220, 440, 660, 820, 1024];

export const BRAND_LOGO_RESPONSIVE_SIZES =
  '(min-width: 1440px) 410px, (min-width: 1024px) 360px, (min-width: 768px) 310px, 220px';

function buildSrcSet(extension) {
  return BRAND_LOGO_WIDTHS.map((w) => `/Logo/lunmeyo-w${w}.${extension} ${w}w`).join(', ');
}

export const BRAND_LOGO_WEBP_SRCSET = buildSrcSet('webp');
export const BRAND_LOGO_JPEG_SRCSET = buildSrcSet('jpg');

/** Default img `src` when srcSet cannot be used (≈2× mobile hero). */
export const BRAND_LOGO_FALLBACK_SRC = '/Logo/lunmeyo-w440.jpg';

export const COMET_WIDTHS = [120, 160, 200];

export const COMET_RESPONSIVE_SIZES =
  '(min-width: 1024px) 100px, (min-width: 768px) 80px, 60px';

export const COMET_WEBP_SRCSET = COMET_WIDTHS.map(
  (w) => `/comet-w${w}.webp ${w}w`,
).join(', ');

/** Original PNG kept for non-WebP browsers (source is 113×113). */
export const COMET_FALLBACK_SRC = '/comet.png';