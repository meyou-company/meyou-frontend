import { create } from 'zustand';
import { notificationsApi } from '../services/notificationsApi';
import { resetThrottle, throttledDedupeAsync } from '../utils/throttledDedupeAsync';
import { useAuthStore } from './useAuthStore';

const UNREAD_THROTTLE_MS = 15000;
export const NOTIFICATIONS_PAGE_SIZE = 10;
/** `limit` accepted by GET /notifications. */
const MAX_LIMIT = 100;

const EMPTY = {
  unreadCount: 0,
  items: [],
  /** The first page has been read for this account: `items` is the beginning of the server list. */
  loaded: false,
  loading: false,
  loadingMore: false,
  hasMore: false,
  /** null | 'list' (first page) | 'more' (next page) */
  error: null,
};

const eventTime = (n) => Date.parse(n?.eventAt || n?.createdAt || '') || 0;
/** Newest event first, like the server; on a tie the order of `items` stays. */
const sorted = (items) => [...items].sort((a, b) => eventTime(b) - eventTime(a));
const isMessage = (n) => n?.rawType === 'MESSAGE' || n?.type === 'message';
const asRead = (n, at) =>
  n.readAt ? n : { ...n, readAt: at || new Date().toISOString(), isRead: true };

/**
 * The one source for the notifications page, the bell and the socket events.
 *
 * `unreadCount` is only ever the number the server sent (event `unreadCountApprox` or GET /unread-count): nothing here
 * adds or subtracts, so an event and an answer about the same change can never count it twice.
 *
 * Everything that happens gets a number from `clock`. An answer is older than whatever happened after its request was
 * sent, so it never overwrites that.
 */
export const useNotificationsStore = create((set, get) => {
  /** Raised when the account changes: answers for the previous account are dropped. */
  let epoch = 0;
  let clock = 0;
  let countAppliedAt = 0;
  /** id → when a socket event or the user last changed the row. */
  let changedAt = new Map();
  let readAll = { tick: 0, at: 0 };
  let firstPage = null;
  let firstPageAgain = false;
  /** Raised when the list is read from the start: a next page requested before that does not fit any more. */
  let listVersion = 0;

  const unreadKey = () => `notifications:unread-count:${epoch}`;
  const touch = (id) => changedAt.set(id, ++clock);

  const applyCount = (count, tick) => {
    if (typeof count !== 'number' || !Number.isFinite(count) || tick < countAppliedAt) return;
    countAppliedAt = tick;
    set({ unreadCount: Math.max(0, count) });
  };

  const requestCount = async () => {
    const mine = epoch;
    const tick = ++clock;
    const data = await notificationsApi.getUnreadCount();
    if (mine === epoch) applyCount(data?.count, tick);
    return data;
  };

  /** Rows of an answer, with everything that happened since `tick` kept. */
  const reconcile = (rows, tick) => {
    const local = new Map(get().items.map((n) => [n.id, n]));
    return rows
      .filter((n) => !isMessage(n))
      .map((n) => {
        if ((changedAt.get(n.id) ?? 0) > tick && local.has(n.id)) return local.get(n.id);
        return readAll.tick > tick && eventTime(n) <= readAll.at ? asRead(n) : n;
      });
  };

  const readFirstPage = async (mine) => {
    set({ loading: true, error: null });
    try {
      for (;;) {
        firstPageAgain = false;
        listVersion += 1;
        const tick = ++clock;
        // Everything already shown is read again, so every row that is gone disappears.
        const pages = get().loaded ? Math.ceil(get().items.length / NOTIFICATIONS_PAGE_SIZE) : 1;
        const limit = Math.min(MAX_LIMIT, Math.max(1, pages) * NOTIFICATIONS_PAGE_SIZE);
        const res = await notificationsApi.list({ page: 1, limit });
        if (mine !== epoch) return;
        // "Read the list again" arrived meanwhile: this answer may still hold what has just disappeared.
        if (firstPageAgain) continue;

        const rows = res.data ?? [];
        const fresh = reconcile(rows, tick);
        const known = new Set(fresh.map((n) => n.id));
        const arrived = get().items.filter(
          (n) => !known.has(n.id) && (changedAt.get(n.id) ?? 0) > tick
        );
        set({
          items: sorted([...arrived, ...fresh]),
          hasMore: rows.length > 0 && (res.meta?.total ?? 0) > rows.length,
          loaded: true,
          loading: false,
          loadingMore: false,
        });
        return;
      }
    } catch (e) {
      if (mine !== epoch) return;
      console.error('NOTIFICATIONS LIST ERROR:', e?.response?.status ?? e?.message);
      set({ loading: false, loadingMore: false, error: 'list' });
    }
  };

  return {
    ...EMPTY,

    fetchUnreadCount: async (force = false) => {
      try {
        return await (force
          ? requestCount()
          : throttledDedupeAsync(unreadKey(), requestCount, UNREAD_THROTTLE_MS));
      } catch (e) {
        console.error('FETCH UNREAD ERROR:', e?.response?.status ?? e?.message);
        return undefined;
      }
    },

    /** The exact counter sent with a socket event. */
    setUnreadCount: (count) => applyCount(count, ++clock),

    /** Reads the list from the start (page opened, retry, "read again"); parallel calls share one request. */
    refresh: () => {
      if (firstPage) {
        firstPageAgain = true;
        return firstPage;
      }
      const run = readFirstPage(epoch).finally(() => {
        if (firstPage === run) firstPage = null;
      });
      firstPage = run;
      return run;
    },

    /** `notification.updated` with `refresh: true`: rows disappeared or came back. */
    syncList: () => {
      if (get().loaded || firstPage) return get().refresh();
      // Nobody has opened the list yet; rows collected from events are read with it.
      set({ items: [] });
      return Promise.resolve();
    },

    loadMore: async () => {
      const { loaded, hasMore, loadingMore, items } = get();
      if (!loaded || !hasMore || loadingMore || firstPage) return;
      const mine = epoch;
      const version = listVersion;
      const tick = ++clock;
      set({ loadingMore: true, error: null });
      const current = () => mine === epoch && version === listVersion;
      try {
        const page = Math.floor(items.length / NOTIFICATIONS_PAGE_SIZE) + 1;
        const res = await notificationsApi.list({ page, limit: NOTIFICATIONS_PAGE_SIZE });
        if (!current()) return;
        const known = new Set(get().items.map((n) => n.id));
        const added = reconcile(res.data ?? [], tick).filter((n) => !known.has(n.id));
        set((state) => ({
          items: sorted([...state.items, ...added]),
          hasMore: added.length > 0 && page * NOTIFICATIONS_PAGE_SIZE < (res.meta?.total ?? 0),
          loadingMore: false,
        }));
      } catch (e) {
        if (!current()) return;
        console.error('NOTIFICATIONS PAGE ERROR:', e?.response?.status ?? e?.message);
        set({ loadingMore: false, error: 'more' });
      }
    },

    /**
     * New or refreshed row from a socket event: replaced by id, placed by `eventAt`.
     * Returns `true` when the row was not there yet (a repeated delivery returns `false`).
     */
    receive: (notification) => {
      if (!notification?.id || isMessage(notification)) return false;
      const old = get().items.find((n) => n.id === notification.id);
      if (old && eventTime(old) > eventTime(notification)) return false;
      touch(notification.id);
      set((state) => ({
        items: sorted([notification, ...state.items.filter((n) => n.id !== notification.id)]),
      }));
      return !old;
    },

    /** `notification.read`, from this or another device. `eventAt`: of the row that was read, when known. */
    receiveRead: (id, { readAt, eventAt } = {}) => {
      const old = get().items.find((n) => n.id === id);
      // The row became new again after that read.
      if (old && eventAt && eventTime(old) > Date.parse(eventAt)) return;
      touch(id);
      set((state) => ({ items: state.items.map((n) => (n.id === id ? asRead(n, readAt) : n)) }));
    },

    receiveReadAll: (at) => {
      readAll = { tick: ++clock, at: Date.parse(at || '') || Date.now() };
      set((state) => ({ items: state.items.map((n) => asRead(n, at)) }));
    },

    /** Resolves to `false` when it could not be saved (the row is unread again). */
    markAsRead: async (id) => {
      const before = get().items.find((n) => n.id === id);
      if (!before || before.readAt) return true;
      const mine = epoch;
      const tick = ++clock;
      const marked = asRead(before);
      touch(id);
      set((state) => ({ items: state.items.map((n) => (n.id === id ? marked : n)) }));
      try {
        await notificationsApi.markAsRead(id);
        // Normally `notification.read` has already brought the counter.
        if (mine === epoch && countAppliedAt < tick) await get().fetchUnreadCount(true);
        return true;
      } catch (e) {
        if (mine !== epoch) return true;
        if (e?.response?.status === 404) {
          // Hidden or deleted meanwhile.
          await Promise.all([get().syncList(), get().fetchUnreadCount(true)]);
          return true;
        }
        console.error('MARK ONE READ ERROR:', e?.response?.status ?? e?.message);
        touch(id);
        set((state) => ({ items: state.items.map((n) => (n === marked ? before : n)) }));
        return false;
      }
    },

    markAllAsRead: async () => {
      const mine = epoch;
      const tick = ++clock;
      try {
        await notificationsApi.markAllAsRead();
        if (mine !== epoch) return true;
        // What arrived while the request was on its way is not covered by it.
        const covered = new Set(
          get()
            .items.filter((n) => (changedAt.get(n.id) ?? 0) <= tick)
            .map((n) => n.id)
        );
        covered.forEach(touch);
        set((state) => ({ items: state.items.map((n) => (covered.has(n.id) ? asRead(n) : n)) }));
        if (countAppliedAt < tick) await get().fetchUnreadCount(true);
        return true;
      } catch (e) {
        if (mine !== epoch) return true;
        console.error('MARK ALL READ ERROR:', e?.response?.status ?? e?.message);
        return false;
      }
    },

    reset: () => {
      resetThrottle(unreadKey());
      epoch += 1;
      countAppliedAt = ++clock;
      changedAt = new Map();
      readAll = { tick: 0, at: 0 };
      firstPage = null;
      firstPageAgain = false;
      listVersion += 1;
      set({ ...EMPTY });
    },
  };
});

// Signing out, an expired session, or a sign-in over another account.
useAuthStore.subscribe((state, prev) => {
  if (prev.user?.id && prev.user.id !== state.user?.id) useNotificationsStore.getState().reset();
});
