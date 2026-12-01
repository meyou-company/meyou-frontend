import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { musicErrorToastOptions } from '../music/musicErrorToast';
import { mapLibraryItemToUi } from '../components/Music/musicLibraryModel';
import { musicLibraryApi } from '../services/musicLibraryApi';
import { getApiErrorCode, getApiErrorMessage } from '../utils/getApiErrorMessage';

function toastErr(err, t) {
  const code = getApiErrorCode(err);
  const localized =
    code && (code.startsWith('MUSIC_') || code === 'VALIDATION_ERROR')
      ? t(`errors.${code}`, { defaultValue: getApiErrorMessage(err) })
      : getApiErrorMessage(err);
  toast.error(localized || t('musicUi.errors.generic'), musicErrorToastOptions(code));
}

function isCanceled(err) {
  return err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED';
}

/**
 * @param {{ enabled?: boolean, trackSummary?: boolean }} [opts]
 * `trackSummary: false` — consumer never shows the library summary (global mini-player),
 * so skip `GET /music/me/library/summary` on mount and after toggles.
 */
export function useMusicLibrary({ enabled = true, trackSummary = true } = {}) {
  const { t } = useTranslation();
  const [summary, setSummary] = useState({ total: 0, favorites: 0 });
  const [libraryItems, setLibraryItems] = useState([]);
  const [libraryTotal, setLibraryTotal] = useState(0);
  const [historyItems, setHistoryItems] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [loading, setLoading] = useState(false);
  const [sort, setSort] = useState('addedAt');
  const [libraryQuery, setLibraryQuery] = useState('');
  const flagsCache = useRef(new Map());
  /** Params of the last first-page library load (reused by "load more"). */
  const libraryParamsRef = useRef({ sort: 'addedAt', q: '' });
  const libraryAbortRef = useRef(null);

  const refreshSummary = useCallback(async () => {
    if (!enabled || !trackSummary) return;
    try {
      const s = await musicLibraryApi.getLibrarySummary();
      setSummary(s);
    } catch {
      /* ignore */
    }
  }, [enabled, trackSummary]);

  // Stable across sort/query changes: callers pass explicit params, so effects that
  // depend on `loadLibrary` do not refire on every keystroke or parent re-render.
  const loadLibrary = useCallback(
    async (opts = {}) => {
      if (!enabled) return;
      const offset = opts.offset ?? 0;
      const params = {
        sort: opts.sort ?? libraryParamsRef.current.sort,
        q: opts.q ?? libraryParamsRef.current.q,
      };
      if (offset === 0) {
        libraryParamsRef.current = params;
        libraryAbortRef.current?.abort();
      }
      const controller = new AbortController();
      if (offset === 0) libraryAbortRef.current = controller;
      const requestParams = libraryParamsRef.current;
      setLoading(true);
      try {
        const res = await musicLibraryApi.listLibrary(
          { ...params, limit: 30, offset },
          controller.signal,
        );
        // Drop stale pages: aborted, or the list was reloaded with other params meanwhile.
        if (controller.signal.aborted || libraryParamsRef.current !== requestParams) return;
        const rows = (res.items ?? []).map(mapLibraryItemToUi);
        if (offset > 0) {
          setLibraryItems((prev) => [...prev, ...rows]);
        } else {
          setLibraryItems(rows);
        }
        setLibraryTotal(res.total ?? 0);
      } catch (err) {
        if (isCanceled(err) || controller.signal.aborted) return;
        toastErr(err, t);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    },
    [enabled, t],
  );

  const loadMoreLibrary = useCallback(async () => {
    if (!enabled || libraryItems.length >= libraryTotal) return;
    await loadLibrary({ offset: libraryItems.length });
  }, [enabled, libraryItems.length, libraryTotal, loadLibrary]);

  const loadHistory = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await musicLibraryApi.listHistory({ limit: 30 });
      setHistoryItems((res.items ?? []).map(mapLibraryItemToUi));
    } catch (err) {
      toastErr(err, t);
    }
  }, [enabled, t]);

  const loadPlaylists = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    try {
      const res = await musicLibraryApi.listPlaylists({ limit: 50 });
      setPlaylists(res.items ?? []);
    } catch (err) {
      toastErr(err, t);
    } finally {
      setLoading(false);
    }
  }, [enabled, t]);

  const applyFlags = useCallback(
    async (tracks) => {
      if (!enabled || !tracks?.length) return tracks;
      const refs = tracks
        .map((tr) => ({
          provider: tr.provider ?? 'audius',
          externalTrackId: tr.externalId,
        }))
        .filter((r) => r.externalTrackId);
      const missing = refs.filter(
        (r) => !flagsCache.current.has(`${r.provider}:${r.externalTrackId}`),
      );
      if (missing.length) {
        try {
          const rows = await musicLibraryApi.getFlags(missing);
          for (const row of rows) {
            flagsCache.current.set(`${row.provider}:${row.externalTrackId}`, row);
          }
        } catch {
          return tracks;
        }
      }
      return tracks.map((tr) => {
        const row = flagsCache.current.get(`${tr.provider ?? 'audius'}:${tr.externalId}`);
        if (!row) return tr;
        return {
          ...tr,
          inLibrary: row.inLibrary,
          isLiked: row.isFavorite,
        };
      });
    },
    [enabled],
  );

  const toggleLibrary = useCallback(
    async (track) => {
      const id = track.externalId;
      const provider = track.provider ?? 'audius';
      const flagKey = `${provider}:${id}`;
      try {
        if (track.inLibrary) {
          await musicLibraryApi.removeFromLibrary(id, provider);
          flagsCache.current.set(flagKey, {
            ...(flagsCache.current.get(flagKey) ?? {}),
            provider,
            externalTrackId: id,
            inLibrary: false,
            isFavorite: false,
          });
          // Keep "My music" list and its count consistent without refetching the page.
          setLibraryItems((prev) =>
            prev.filter((tr) => !(tr.externalId === id && (tr.provider ?? 'audius') === provider)),
          );
          setLibraryTotal((n) => Math.max(0, n - 1));
          toast.message(t('musicUi.library.removed'));
          void refreshSummary();
          return { inLibrary: false, isLiked: false };
        }
        await musicLibraryApi.addToLibrary(id, provider);
        flagsCache.current.set(flagKey, {
          provider,
          externalTrackId: id,
          inLibrary: true,
          isFavorite: flagsCache.current.get(flagKey)?.isFavorite ?? false,
        });
        toast.message(t('musicUi.library.saved'));
        void refreshSummary();
        return { inLibrary: true };
      } catch (err) {
        toastErr(err, t);
        return null;
      }
    },
    [refreshSummary, t],
  );

  const toggleFavorite = useCallback(
    async (track) => {
      const id = track.externalId;
      const provider = track.provider ?? 'audius';
      const flagKey = `${provider}:${id}`;
      const next = !track.isLiked;
      try {
        await musicLibraryApi.setFavorite(id, next, provider);
        // New values last: the cached row must not overwrite the fresh favorite state
        // (otherwise re-applied flags revert the heart after search clear / reload).
        flagsCache.current.set(flagKey, {
          ...(flagsCache.current.get(flagKey) ?? {}),
          provider,
          externalTrackId: id,
          inLibrary: true,
          isFavorite: next,
        });
        void refreshSummary();
        return { isLiked: next, inLibrary: true };
      } catch (err) {
        toastErr(err, t);
        return null;
      }
    },
    [refreshSummary, t],
  );

  const clearHistory = useCallback(async () => {
    try {
      await musicLibraryApi.clearHistory();
      setHistoryItems([]);
      toast.message(t('musicUi.history.cleared'));
    } catch (err) {
      toastErr(err, t);
    }
  }, [t]);

  const patchLocalTrack = useCallback((id, patch) => {
    const apply = (list) => list.map((tr) => (tr.id === id ? { ...tr, ...patch } : tr));
    setLibraryItems((prev) => apply(prev));
    setHistoryItems((prev) => apply(prev));
  }, []);

  useEffect(() => {
    if (enabled) void refreshSummary();
  }, [enabled, refreshSummary]);

  useEffect(() => () => libraryAbortRef.current?.abort(), []);

  // Flags are per user: forget them when the hook is disabled (logout keeps the global
  // mini-player mounted, so its instance must not carry flags into the next account).
  useEffect(() => {
    if (!enabled) flagsCache.current.clear();
  }, [enabled]);

  return {
    summary,
    libraryItems,
    libraryTotal,
    historyItems,
    playlists,
    loading,
    sort,
    setSort,
    libraryQuery,
    setLibraryQuery,
    loadLibrary,
    loadMoreLibrary,
    loadHistory,
    loadPlaylists,
    applyFlags,
    toggleLibrary,
    toggleFavorite,
    clearHistory,
    refreshSummary,
    invalidateFlags: () => flagsCache.current.clear(),
    patchLocalTrack,
  };
}