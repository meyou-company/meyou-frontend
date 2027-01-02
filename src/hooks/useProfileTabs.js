import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

/** Visitor profile tabs. Photos and videos are open to everyone: what is VIP only has a lock of its own inside. */
export function useProfileTabs(options = {}) {
  const { includeUnsubscribe = false } = options;
  const { t } = useTranslation();

  return useMemo(() => {
    const tabs = [
      { id: 'info', label: t('profile.tabs.info') },
      { id: 'stories', label: t('profile.tabs.stories') },
      { id: 'video', label: t('profile.tabs.video') },
      { id: 'photo', label: t('profile.tabs.photo') },
    ];
    if (includeUnsubscribe) {
      return [{ id: 'delete', label: t('profile.tabs.unsubscribe') }, ...tabs];
    }
    return tabs;
  }, [t, includeUnsubscribe]);
}

/** VIP visitor — no locked tabs. */
export function useVipProfileTabs() {
  const { t } = useTranslation();
  return useMemo(
    () => [
      { id: 'info', label: t('profile.tabs.info') },
      { id: 'stories', label: t('profile.tabs.stories') },
      { id: 'video', label: t('profile.tabs.video') },
      { id: 'photo', label: t('profile.tabs.photo') },
    ],
    [t]
  );
}
