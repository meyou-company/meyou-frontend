import { useTranslation } from 'react-i18next';
import { BRAND_LOGO_SRC, BRAND_NAME } from '../../constants/brand';

export default function BrandLogo({
  className = '',
  alt,
  decorative = false,
  /** Marks likely LCP image on public landing (single high-priority hero). */
  prioritize = false,
  width = 220,
  height = 220,
}) {
  const { t } = useTranslation();
  const resolvedAlt = decorative
    ? ''
    : alt ?? t('auth.common.logoAlt', { defaultValue: BRAND_NAME });

  return (
    <img
      className={`app-brand-logo ${className}`.trim()}
      src={BRAND_LOGO_SRC}
      alt={resolvedAlt}
      width={width}
      height={height}
      decoding={prioritize ? 'sync' : 'async'}
      fetchPriority={prioritize ? 'high' : undefined}
      loading={prioritize ? 'eager' : undefined}
      draggable={false}
    />
  );
}
