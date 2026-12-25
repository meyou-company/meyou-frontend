import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { notificationsApi } from '../../../services/notificationsApi';

import './NotificationSettings.scss';
import { useEscapeClose } from '../../../hooks/useEscapeClose';

/**
 * Only the switches the server really applies to the notification list (meyou-api `notification-settings.rules.ts`),
 * named by what they do. Not shown, because nothing would change:
 * - mentions and email: no such notifications are sent;
 * - "new posts": `postNotifications` controls shares, so that is its name here (as in Mobile);
 * - push, calls, messages: push to the phone app only; Web has no push.
 * Warnings of the administration and security notices cannot be switched off.
 */
const ITEMS = [
  { key: 'followNotifications', icon: '👤', itemKey: 'follow' },
  { key: 'likeNotifications', icon: '❤️', itemKey: 'like' },
  { key: 'commentNotifications', icon: '💬', itemKey: 'comment' },
  { key: 'postNotifications', icon: '🔁', itemKey: 'share' },
  { key: 'systemNotifications', icon: '🔴', itemKey: 'live' },
];

export default function NotificationSettings({ onClose }) {
  const { t } = useTranslation();
  const [settings, setSettings] = useState(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState({});

  useEscapeClose(true, onClose);

  const load = useCallback(async () => {
    try {
      setSettings(await notificationsApi.getSettings());
    } catch (e) {
      console.error('settings error', e?.response?.status ?? e?.message);
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const retry = () => {
    setFailed(false);
    void load();
  };

  const toggle = async (key) => {
    if (saving[key]) return;

    const next = !settings[key];
    setSettings((prev) => ({ ...prev, [key]: next }));
    setSaving((prev) => ({ ...prev, [key]: true }));

    try {
      await notificationsApi.updateSettings({ [key]: next });
    } catch (e) {
      console.error('update settings error', e?.response?.status ?? e?.message);
      setSettings((prev) => ({ ...prev, [key]: !next }));
      toast.error(t('notifications.settingsSaveFailed'));
    } finally {
      setSaving((prev) => ({ ...prev, [key]: false }));
    }
  };

  return (
    <div className="ns-overlay" role="presentation" onClick={onClose}>
      <div
        className="ns-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ns-heading"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ns-header">
          <h2 id="ns-heading">{t('notifications.settingsTitle')}</h2>
          <button className="ns-close" onClick={onClose} aria-label={t('common.close')}>
            ✕
          </button>
        </div>

        <p className="ns-subtitle">{t('notifications.settingsSubtitle')}</p>

        {!settings && !failed && <div className="ns-loading">{t('common.loading')}</div>}

        {!settings && failed && (
          <div className="ns-error" role="alert">
            <p>{t('notifications.settingsLoadError')}</p>
            <button type="button" onClick={retry}>
              {t('common.retry')}
            </button>
          </div>
        )}

        {settings && (
          <div className="ns-groups">
            <div className="ns-group">
              <h3 className="ns-group-title">{t('notifications.groups.activity')}</h3>
              <div className="ns-list">
                {ITEMS.map((item) => (
                  <div key={item.key} className="ns-item">
                    <div className="ns-left">
                      <span className="ns-icon" aria-hidden="true">
                        {item.icon}
                      </span>
                      <div>
                        <p className="ns-title" id={`ns-${item.key}`}>
                          {t(`notifications.items.${item.itemKey}.title`)}
                        </p>
                        <p className="ns-desc" id={`ns-${item.key}-desc`}>
                          {t(`notifications.items.${item.itemKey}.desc`)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(settings[item.key])}
                      aria-labelledby={`ns-${item.key}`}
                      aria-describedby={`ns-${item.key}-desc`}
                      disabled={Boolean(saving[item.key])}
                      className={`ns-toggle ${settings[item.key] ? 'active' : ''}`}
                      onClick={() => toggle(item.key)}
                    >
                      <span className="ns-thumb" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
