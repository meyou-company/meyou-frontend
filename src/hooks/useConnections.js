import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { subscriptionsApi } from '../services/subscriptionsApi';
import { useFollowingStore } from '../zustand/useFollowingStore';
import { usePresenceStore } from '../zustand/usePresenceStore';
import {
  CONNECTION_TAB_IDS,
  actionForConnectionTab,
  matchesConnectionQuery,
  moveConnectionCounts,
  normalizeConnectionCounts,
} from '../utils/connectionTabs';

/** Rows per page while scrolling. */
export const CONNECTIONS_PAGE_SIZE = 50;
/** Server maximum: used when many rows are needed at once (search, refresh of a long list). */
export const CONNECTIONS_BULK_SIZE = 200;
/** The server cannot search here, so a search reads the list; after this many rows the person decides. */
export const SEARCH_AUTO_ROWS = 5000;
const SEARCH_DELAY = 250;
/** A list older than this is read again when its tab or the page is visited. */
const STALE_MS = 30_000;

const EMPTY_TAB = {
  status: 'idle', // "idle" | "loading" | "ready" | "error" (error = there is nothing to show)
  items: [],
  cursor: null,
  hasMore: false,
  error: null, // with status "ready": the refresh failed, the shown rows are the last loaded ones
  refreshing: false,
  moreStatus: 'idle', // "idle" | "loading" | "error"
  moreError: null,
  loadedAt: 0,
};

const INITIAL = {
  tabs: Object.fromEntries(CONNECTION_TAB_IDS.map((id) => [id, EMPTY_TAB])),
  counts: null, // unknown until the server answers — never a guessed zero
};

function appendUnique(current, next) {
  const seen = new Set(current.map((user) => user.id));
  return [...current, ...next.filter((user) => user?.id && !seen.has(user.id) && seen.add(user.id))];
}

/**
 * The four lists of the friends page (GET /subscriptions/connections), page by page.
 * The server decides who is on which list (privacy, blocks, VIP); here a person only leaves the open list after a
 * confirmed subscribe / unsubscribe. The order is fixed by id, so removing a row breaks neither the cursor nor the
 * scroll position. One instance belongs to one account: mount it with `key={accountId}`.
 */
export function useConnections(tab) {
  const [state, setState] = useState(INITIAL);
  /** Same value as `state`, readable right after a change. */
  const stateRef = useRef(INITIAL);
  const inFlight = useRef({});
  /** Numbers requests and changes, so that an answer asked before a change cannot undo it. */
  const clock = useRef(0);
  const countsAt = useRef(0);
  const movedAt = useRef(new Map());
  const busyRef = useRef(new Set());
  const mounted = useRef(false);

  const [busyIds, setBusyIds] = useState(() => new Set());
  const [query, setQuery] = useState('');
  const [settledQuery, setSettledQuery] = useState('');
  const [searchRows, setSearchRows] = useState(SEARCH_AUTO_ROWS);
  const searching = query.trim() !== '';

  /** Rows in the DOM; starts over with another tab or query. */
  const viewKey = `${tab}:${query}`;
  const [view, setView] = useState({ key: viewKey, limit: CONNECTIONS_PAGE_SIZE });
  const limit = view.key === viewKey ? view.limit : CONNECTIONS_PAGE_SIZE;

  const commit = useCallback((next) => {
    stateRef.current = { ...stateRef.current, ...next };
    setState(stateRef.current);
  }, []);

  const patchTab = useCallback(
    (tabId, change) => {
      const { tabs } = stateRef.current;
      commit({ tabs: { ...tabs, [tabId]: { ...tabs[tabId], ...change } } });
    },
    [commit],
  );

  const readPage = useCallback(
    async (params, signal) => {
      const askedAt = ++clock.current;
      const res = await subscriptionsApi.getConnections(params, { signal });
      if (signal?.aborted || !mounted.current) return null;
      const data = res?.data ?? res;
      if (data?.counts && askedAt > countsAt.current) {
        countsAt.current = askedAt;
        commit({ counts: normalizeConnectionCounts(data.counts) });
      }
      const items = Array.isArray(data?.items) ? data.items : [];
      usePresenceStore.getState().hydrateMany(items);
      const cursor = data?.nextCursor ?? null;
      return {
        // Left this list while the answer was on its way.
        items: items.filter((user) => !(movedAt.current.get(user?.id) > askedAt)),
        cursor,
        hasMore: data?.hasMore === true && cursor !== null && cursor !== params.cursor,
      };
    },
    [commit],
  );

  /** One list request per tab: a newer one cancels the older one. */
  const begin = useCallback((tabId) => {
    inFlight.current[tabId]?.abort();
    const controller = new AbortController();
    inFlight.current[tabId] = controller;
    return controller.signal;
  }, []);

  const end = useCallback((tabId, signal) => {
    if (inFlight.current[tabId]?.signal === signal) delete inFlight.current[tabId];
  }, []);

  /** Reads a list from its start, at least `keep` rows, so a long list does not shrink under the reader. */
  const load = useCallback(
    async (tabId, keep = 0) => {
      const signal = begin(tabId);
      const startedAt = clock.current;
      const ready = stateRef.current.tabs[tabId].status === 'ready';
      patchTab(tabId, {
        status: ready ? 'ready' : 'loading',
        error: null,
        refreshing: true,
        moreStatus: 'idle',
        moreError: null,
      });
      const take = keep > CONNECTIONS_PAGE_SIZE ? CONNECTIONS_BULK_SIZE : CONNECTIONS_PAGE_SIZE;
      try {
        let page = await readPage({ tab: tabId, take }, signal);
        if (!page) return;
        let items = appendUnique([], page.items);
        while (page.hasMore && items.length < keep) {
          page = await readPage({ tab: tabId, take, cursor: page.cursor }, signal);
          if (!page) return;
          items = appendUnique(items, page.items);
        }
        patchTab(tabId, {
          ...EMPTY_TAB,
          status: 'ready',
          items: items.filter((user) => !(movedAt.current.get(user.id) > startedAt)),
          cursor: page.cursor,
          hasMore: page.hasMore,
          loadedAt: Date.now(),
        });
      } catch (error) {
        if (signal.aborted) return;
        patchTab(tabId, { status: ready ? 'ready' : 'error', error, refreshing: false });
      } finally {
        end(tabId, signal);
      }
    },
    [begin, end, patchTab, readPage],
  );

  const loadMore = useCallback(
    async (tabId, take = CONNECTIONS_PAGE_SIZE) => {
      const current = stateRef.current.tabs[tabId];
      if (current.status !== 'ready' || !current.hasMore || inFlight.current[tabId]) return;
      const signal = begin(tabId);
      patchTab(tabId, { moreStatus: 'loading', moreError: null });
      try {
        const page = await readPage({ tab: tabId, take, cursor: current.cursor }, signal);
        if (!page) return;
        patchTab(tabId, {
          items: appendUnique(stateRef.current.tabs[tabId].items, page.items),
          cursor: page.cursor,
          hasMore: page.hasMore,
          moreStatus: 'idle',
        });
      } catch (error) {
        if (signal.aborted) return;
        patchTab(tabId, { moreStatus: 'error', moreError: error });
      } finally {
        end(tabId, signal);
      }
    },
    [begin, end, patchTab, readPage],
  );

  const current = state.tabs[tab];
  const matches = useMemo(
    () => (searching ? current.items.filter((user) => matchesConnectionQuery(user, query)) : current.items),
    [current.items, query, searching],
  );
  const rows = useMemo(() => matches.slice(0, limit), [matches, limit]);

  /** How many rows a refresh of the open list has to bring back. */
  const keepRef = useRef(0);
  useEffect(() => {
    keepRef.current = searching ? current.items.length : Math.min(current.items.length, limit);
  }, [current.items.length, limit, searching]);

  const reload = useCallback(() => load(tab, keepRef.current), [load, tab]);

  const ensureFresh = useCallback(() => {
    const { status, loadedAt } = stateRef.current.tabs[tab];
    if (inFlight.current[tab]) return;
    if (status === 'ready' && Date.now() - loadedAt < STALE_MS) return;
    void reload();
  }, [reload, tab]);

  useEffect(() => {
    mounted.current = true;
    const requests = inFlight.current;
    return () => {
      mounted.current = false;
      for (const tabId of Object.keys(requests)) {
        requests[tabId].abort();
        delete requests[tabId];
      }
    };
  }, []);

  // First visit of a tab, a later visit, and coming back to the browser tab or online.
  useEffect(() => {
    ensureFresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible') ensureFresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', ensureFresh);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', ensureFresh);
    };
  }, [ensureFresh]);

  useEffect(() => {
    const timer = setTimeout(() => setSettledQuery(query.trim()), SEARCH_DELAY);
    return () => clearTimeout(timer);
  }, [query]);

  // A search covers the whole list: the pages not loaded yet are read one after another. An error stops it.
  const searchPaused = searching && current.hasMore && current.items.length >= searchRows;
  const readOn =
    searching &&
    settledQuery !== '' &&
    current.status === 'ready' &&
    current.hasMore &&
    current.moreStatus === 'idle' &&
    !current.refreshing &&
    !searchPaused;
  useEffect(() => {
    if (readOn) void loadMore(tab, CONNECTIONS_BULK_SIZE);
  }, [readOn, loadMore, tab, current.cursor]);

  const continueSearch = useCallback(
    () => setSearchRows(stateRef.current.tabs[tab].items.length + SEARCH_AUTO_ROWS),
    [tab],
  );

  /** The end of the shown rows is near: show more of the loaded ones, or load the next page. */
  const showMore = useCallback(() => {
    setView({ key: viewKey, limit: Math.min(limit, matches.length) + CONNECTIONS_PAGE_SIZE });
    if (!searching && matches.length <= limit) void loadMore(tab);
  }, [viewKey, limit, matches.length, searching, loadMore, tab]);

  const retryMore = useCallback(
    () => loadMore(tab, searching ? CONNECTIONS_BULK_SIZE : CONNECTIONS_PAGE_SIZE),
    [loadMore, searching, tab],
  );

  /** Subscribe / unsubscribe as the open tab offers it. Throws when the server did not confirm it. */
  const changeSubscription = useCallback(
    async (user) => {
      const action = actionForConnectionTab(tab);
      if (!user?.id || !action || busyRef.current.has(user.id)) return;
      busyRef.current.add(user.id);
      setBusyIds(new Set(busyRef.current));
      try {
        let alreadyDone = false;
        try {
          if (action === 'subscribe') await subscriptionsApi.subscribe(user.id);
          else await subscriptionsApi.unsubscribe(user.id);
        } catch (error) {
          // Already so on the server (another tab or device did it).
          alreadyDone = error?.response?.status === (action === 'subscribe' ? 409 : 404);
          if (!alreadyDone) throw error;
        }
        if (!mounted.current) return;

        const changedAt = ++clock.current;
        movedAt.current.set(user.id, changedAt);
        countsAt.current = changedAt;

        const tabs = { ...stateRef.current.tabs };
        for (const tabId of CONNECTION_TAB_IDS) {
          if (tabId === tab) continue;
          // The other lists describe the old relations: they are read again when visited.
          inFlight.current[tabId]?.abort();
          delete inFlight.current[tabId];
          const { status } = tabs[tabId];
          tabs[tabId] = {
            ...tabs[tabId],
            status: status === 'ready' ? 'ready' : 'idle',
            refreshing: false,
            moreStatus: 'idle',
            loadedAt: 0,
          };
        }
        tabs[tab] = { ...tabs[tab], items: tabs[tab].items.filter((item) => item.id !== user.id) };
        commit({
          tabs,
          counts: alreadyDone
            ? stateRef.current.counts
            : moveConnectionCounts(stateRef.current.counts, tab, user),
        });

        // Exact counters from the server; if this fails the ones above stay.
        readPage({ tab, take: 1 }).catch(() => {});
        void useFollowingStore.getState().fetchFollowing();
      } finally {
        busyRef.current.delete(user.id);
        if (mounted.current) setBusyIds(new Set(busyRef.current));
      }
    },
    [commit, readPage, tab],
  );

  return {
    ...current,
    counts: state.counts,
    rows,
    query,
    setQuery,
    searching,
    searchPaused,
    continueSearch,
    /** More rows can be shown on scroll without asking the person. */
    canShowMore:
      matches.length > limit ||
      (!searching && current.hasMore && current.moreStatus === 'idle' && !current.refreshing),
    showMore,
    retry: reload,
    retryMore,
    busyIds,
    changeSubscription,
  };
}
