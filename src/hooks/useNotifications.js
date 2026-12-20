import { useEffect } from 'react';
import { useAuthStore } from '../zustand/useAuthStore';
import { useFollowingStore } from '../zustand/useFollowingStore';
import { useNotificationsStore } from '../zustand/useNotificationsStore';

/** The notifications page: the shared store, read from the start whenever the page opens or the account changes. */
export function useNotifications() {
  const userId = useAuthStore((s) => s.user?.id);
  const items = useNotificationsStore((s) => s.items);
  const loaded = useNotificationsStore((s) => s.loaded);
  const loading = useNotificationsStore((s) => s.loading);
  const loadingMore = useNotificationsStore((s) => s.loadingMore);
  const hasMore = useNotificationsStore((s) => s.hasMore);
  const error = useNotificationsStore((s) => s.error);
  const refresh = useNotificationsStore((s) => s.refresh);
  const loadMore = useNotificationsStore((s) => s.loadMore);
  const markAsRead = useNotificationsStore((s) => s.markAsRead);
  const markAllRead = useNotificationsStore((s) => s.markAllAsRead);
  const fetchUnreadCount = useNotificationsStore((s) => s.fetchUnreadCount);
  const fetchFollowing = useFollowingStore((s) => s.fetchFollowing);

  useEffect(() => {
    if (!userId) return;
    void refresh();
    void fetchUnreadCount();
    void fetchFollowing();
  }, [userId, refresh, fetchUnreadCount, fetchFollowing]);

  return {
    items: loaded ? items : [],
    loadingInitial: !loaded && error !== 'list',
    loading,
    loadingMore,
    hasMore,
    error,
    refresh,
    loadMore,
    markAsRead,
    markAllRead,
  };
}
