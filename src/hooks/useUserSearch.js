import { useCallback, useEffect, useRef, useState } from 'react';
import { usersApi } from '../services/usersApi';

/** Same page size as the backend default for GET /users/search. */
export const USER_SEARCH_PAGE_SIZE = 20;
const SEARCH_DELAY = 300;

const LOADING_STATE = {
  status: 'loading', // "loading" | "success" | "error"
  users: [],
  total: null,
  hasMore: false,
  error: null,
  moreStatus: 'idle', // "idle" | "loading" | "error"
  moreError: null,
};

/** The API answers `{ users, total, page, limit }`; a bare array is the whole list. */
function readPage(response, page) {
  const payload = response?.data ?? response;
  if (Array.isArray(payload)) {
    return { users: payload, total: payload.length, hasMore: false };
  }

  const users = Array.isArray(payload?.users) ? payload.users : [];
  const total = Number.isFinite(payload?.total) ? payload.total : null;
  const hasMore =
    total === null
      ? users.length === USER_SEARCH_PAGE_SIZE
      : users.length > 0 && page * USER_SEARCH_PAGE_SIZE < total;

  return { users, total, hasMore };
}

/** Pages are offsets in a live list: a person may move to the next page between two requests. */
function appendUnique(current, next) {
  const seen = new Set(current.map((user) => user.id));
  return [
    ...current,
    ...next.filter((user) => {
      if (seen.has(user.id)) return false;
      seen.add(user.id);
      return true;
    }),
  ];
}

/**
 * Paged GET /users/search. New params drop the previous results at once, cancel every request made for them and
 * start from page 1; so does switching `enabled` (while it is false nothing is requested or kept). Nothing is repeated automatically after an error: `retry` and `loadMore` are user actions.
 */
export function useUserSearch(params, { enabled = true, onPage } = {}) {
  const paramsKey = JSON.stringify(params);
  const [attempt, setAttempt] = useState(0);
  const searchKey = `${enabled}:${attempt}:${paramsKey}`;

  const [state, setState] = useState(LOADING_STATE);
  const [stateKey, setStateKey] = useState(searchKey);
  // Reset while rendering, so results of the previous search are never shown for the new one.
  if (stateKey !== searchKey) {
    setStateKey(searchKey);
    setState(LOADING_STATE);
  }

  /** The current search: its params, cancellation, last loaded page and whether a next page is being loaded. */
  const searchRef = useRef(null);
  const onPageRef = useRef(onPage);
  useEffect(() => {
    onPageRef.current = onPage;
  }, [onPage]);

  useEffect(() => {
    if (!enabled) return undefined;

    const controller = new AbortController();
    const { signal } = controller;
    const search = { params: JSON.parse(paramsKey), signal, page: 0, loadingMore: false };
    searchRef.current = search;

    const loadFirstPage = async () => {
      try {
        const response = await usersApi.search(
          { ...search.params, page: 1, limit: USER_SEARCH_PAGE_SIZE },
          { signal }
        );
        if (signal.aborted) return;

        const { users, total, hasMore } = readPage(response, 1);
        search.page = 1;
        onPageRef.current?.(users);
        setState({
          ...LOADING_STATE,
          status: 'success',
          users: appendUnique([], users),
          total,
          hasMore,
        });
      } catch (error) {
        if (signal.aborted) return;
        console.error('SEARCH ERROR:', error?.response?.status ?? error?.code, error);
        setState({ ...LOADING_STATE, status: 'error', error });
      }
    };

    const timer = setTimeout(loadFirstPage, SEARCH_DELAY);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [enabled, paramsKey, attempt]);

  const loadMore = useCallback(async () => {
    const search = searchRef.current;
    if (!search || search.signal.aborted || search.page === 0 || search.loadingMore) return;

    const { signal } = search;
    const page = search.page + 1;
    search.loadingMore = true;
    setState((prev) => ({ ...prev, moreStatus: 'loading', moreError: null }));

    try {
      const response = await usersApi.search(
        { ...search.params, page, limit: USER_SEARCH_PAGE_SIZE },
        { signal }
      );
      if (signal.aborted) return;

      const { users, total, hasMore } = readPage(response, page);
      search.page = page;
      onPageRef.current?.(users);
      setState((prev) => ({
        ...prev,
        users: appendUnique(prev.users, users),
        total: total ?? prev.total,
        hasMore,
        moreStatus: 'idle',
      }));
    } catch (error) {
      if (signal.aborted) return;
      console.error('SEARCH ERROR:', error?.response?.status ?? error?.code, error);
      setState((prev) => ({ ...prev, moreStatus: 'error', moreError: error }));
    } finally {
      search.loadingMore = false;
    }
  }, []);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return { ...state, loadMore, retry };
}
