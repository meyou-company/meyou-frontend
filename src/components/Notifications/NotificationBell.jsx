import { useTranslation } from 'react-i18next';

import { useNotificationsStore } from '../../zustand/useNotificationsStore';
import profileIcons from '../../constants/profileIcons';
import './Notifications.scss';

export default function NotificationBell({ onGoNotifications, className = '' }) {
  const { t } = useTranslation();
  const unreadCount = useNotificationsStore((s) => s.unreadCount);

  return (
    <button
      type="button"
      className={`notification-bell ${className}`.trim()}
      onClick={() => onGoNotifications?.()}
      aria-label={
        unreadCount > 0
          ? t('notifications.bellUnread', { count: unreadCount })
          : t('navigation.notifications')
      }
    >
      <img src={profileIcons.bell} alt="" aria-hidden="true" />
      {unreadCount > 0 && (
        <span className="notification-bell__badge" aria-hidden="true">
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </button>
  );
}
