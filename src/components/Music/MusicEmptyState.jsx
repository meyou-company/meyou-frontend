import { useTranslation } from 'react-i18next';

export default function MusicEmptyState({ variant = 'default', onRetry }) {
  const { t } = useTranslation();
  const messageKey = `musicUi.empty.${variant}`;

  return (
    <div className="musicEmpty" role="status">
      <p className="musicEmpty__text">{t(messageKey, { defaultValue: t('musicUi.empty.default') })}</p>
      {variant === 'error' && onRetry ? (
        <button type="button" className="musicEmpty__retry" onClick={onRetry}>
          {t('common.retry')}
        </button>
      ) : null}
    </div>
  );
}