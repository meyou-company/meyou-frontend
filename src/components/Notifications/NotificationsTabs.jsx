import { useTranslation } from 'react-i18next';

const TABS = ['all', 'unread'];

export default function NotificationsTabs({ active, onChange, onMarkAllRead }) {
  const { t } = useTranslation();
  const labels = { all: t('notifications.all'), unread: t('notifications.unread') };

  return (
    <div className="tabs">
      <div className="group" role="group" aria-label={t('notifications.tabsLabel')}>
        {TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            className={active === tab ? 'active' : ''}
            aria-pressed={active === tab}
            onClick={() => onChange(tab)}
          >
            {labels[tab]}
          </button>
        ))}
      </div>

      <button type="button" onClick={onMarkAllRead}>
        {t('notifications.markAllAsRead')}
      </button>
    </div>
  );
}
