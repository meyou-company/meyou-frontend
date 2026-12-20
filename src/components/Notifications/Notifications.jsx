import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import NotificationsTabs from './NotificationsTabs';
import NotificationItem from './NotificationItem';
import NotificationSettings from './Settings/NotificationSettings';

import profileIcons from '../../constants/profileIcons';
import GlobalLoader from '../GlobalLoader/GlobalLoader';

import { getDayLabel } from '../../utils/utils';
import { getNotificationDate } from '../../utils/getNotificationDate';

import { useNotifications } from '../../hooks/useNotifications';
import { useInfiniteScroll } from '../../hooks/useInfiniteScroll';

import './Notifications.scss';

export default function Notifications({ onGoBack }) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState('all');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const {
    items,
    loadingInitial,
    loading,
    loadingMore,
    hasMore,
    error,
    refresh,
    loadMore,
    markAsRead,
    markAllRead,
  } = useNotifications();

  // After a failed page the next attempt is the Retry button, not the scroll position.
  const loadMoreRef = useInfiniteScroll(loadMore, hasMore && !error && !loading, items.length);

  const handleRead = async (id) => {
    if (!(await markAsRead(id))) toast.error(t('notifications.readFailed'));
  };

  const handleReadAll = async () => {
    if (!(await markAllRead())) toast.error(t('notifications.markAllFailed'));
  };

  const filtered = useMemo(() => {
    return items.filter((n) => {
      if (filter === 'unread') return !n.readAt;
      return true;
    });
  }, [items, filter]);

  const grouped = useMemo(() => {
    return filtered.reduce((acc, item) => {
      const day = getDayLabel(getNotificationDate(item), t);

      if (!acc[day]) acc[day] = [];

      acc[day].push(item);

      return acc;
    }, {});
  }, [filtered, t]);

  return (
    <div className="notifications">
      <Header
        onClick={onGoBack}
        onOpenSettings={() => setSettingsOpen(true)}
        title={t('notifications.title')}
        settingsLabel={t('notifications.settingsTitle')}
        backLabel={t('common.back')}
      />

      <main className="notifications__content">
        <div className="divider-top" />
        <NotificationsTabs active={filter} onChange={setFilter} onMarkAllRead={handleReadAll} />

        <div className="divider-bottom" />

        {loadingInitial && <GlobalLoader />}

        {error === 'list' && (
          <LoadError
            text={t('notifications.loadError')}
            retryLabel={t('common.retry')}
            onRetry={refresh}
          />
        )}

        {!loadingInitial && !error && items.length === 0 && (
          <div className="notifications__empty">{t('notifications.empty')}</div>
        )}

        {!error && !hasMore && items.length > 0 && filtered.length === 0 && (
          <div className="notifications__empty">{t('notifications.emptyUnread')}</div>
        )}

        {Object.entries(grouped).map(([day, items]) => (
          <div key={day}>
            <h4 className="h">{day}</h4>

            {items.map((item) => (
              <NotificationItem key={item.id} item={item} onRead={handleRead} />
            ))}
          </div>
        ))}

        <div ref={loadMoreRef} style={{ height: 1 }} />

        {loadingMore && <div className="notifications__loading-more">{t('common.loading')}</div>}

        {error === 'more' && (
          <LoadError
            text={t('notifications.loadMoreFailed')}
            retryLabel={t('common.retry')}
            onRetry={loadMore}
          />
        )}

        {settingsOpen && <NotificationSettings onClose={() => setSettingsOpen(false)} />}
      </main>
    </div>
  );
}

function LoadError({ text, retryLabel, onRetry }) {
  return (
    <div className="notifications__error" role="alert">
      <p>{text}</p>
      <button type="button" onClick={() => onRetry()}>
        {retryLabel}
      </button>
    </div>
  );
}

// /* ================= Header ================= */

const Header = ({ onClick, onOpenSettings, title, settingsLabel, backLabel }) => (
  <header className="notifications__topbar">
    <button className="notifications__back notifications__back--mobile" onClick={onClick}>
      <img
        className="notifications__back-icon"
        src={profileIcons.arrowLeftFilledBlack}
        alt={backLabel}
      />
    </button>

    <button className="notifications__back notifications__back--tablet" onClick={onClick}>
      <img className="notifications__back-icon" src={profileIcons.arrowLeftBlack} alt={backLabel} />
    </button>

    <h1 className="notifications__title">{title}</h1>

    <button className="notifications__settings" aria-label={settingsLabel} onClick={onOpenSettings}>
      <img src={profileIcons.settingsBlack} alt={settingsLabel} />
    </button>
  </header>
);
