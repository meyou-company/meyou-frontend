import { useTranslation } from 'react-i18next';
import { BRAND_NAME } from '../../constants/brand';
import {
  BRAND_LOGO_FALLBACK_SRC,
  BRAND_LOGO_JPEG_SRCSET,
  BRAND_LOGO_RESPONSIVE_SIZES,
  BRAND_LOGO_WEBP_SRCSET,
} from '../../constants/brandLogoAssets';

export default function BrandLogo({
  className = '',
  alt,
  decorative = false,
  /** Marks likely LCP image on public landing (single high-priority hero). */
  prioritize = false,
  width = 220,
  height = 220,
  sizes = BRAND_LOGO_RESPONSIVE_SIZES,
}) {
  const { t } = useTranslation();
  const resolvedAlt = decorative
    ? ''
    : alt ?? t('auth.common.logoAlt', { defaultValue: BRAND_NAME });

  return (
    <picture style={{ display: 'contents' }}>
      <source type="image/webp" srcSet={BRAND_LOGO_WEBP_SRCSET} sizes={sizes} />
      <source type="image/jpeg" srcSet={BRAND_LOGO_JPEG_SRCSET} sizes={sizes} />
      <img
        className={`app-brand-logo ${className}`.trim()}
        src={BRAND_LOGO_FALLBACK_SRC}
        srcSet={BRAND_LOGO_JPEG_SRCSET}
        sizes={sizes}
        alt={resolvedAlt}
        width={width}
        height={height}
        decoding={prioritize ? 'sync' : 'async'}
        fetchPriority={prioritize ? 'high' : undefined}
        loading={prioritize ? 'eager' : undefined}
        draggable={false}
      />
    </picture>
  );
}