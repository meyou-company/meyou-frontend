import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { mapLibraryItemToUi } from '../components/Music/musicLibraryModel';
import { musicLibraryApi } from '../services/musicLibraryApi';
import { getApiErrorCode, getApiErrorMessage } from '../utils/getApiErrorMessage';

function toastErr(err, t) {
  const code = getApiErrorCode(err);
  const localized =
    code && (code.startsWith('MUSIC_') || code === 'VALIDATION_ERROR')
      ? t(`errors.${code}`, { defaultValue: getApiErrorMessage(err) })
      : getApiErrorMessage(err);
  toast.error(localized || t('musicUi.errors.generic'));
}

export function useMusicLibrary({ enabled = true } = {}) {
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

  const refreshSummary = useCallback(async () => {
    if (!enabled) return;
    try {
      const s = await musicLibraryApi.getLibrarySummary();
      setSummary(s);
    } catch {
      /* ignore */
    }
  }, [enabled]);

  const loadLibrary = useCallback(
    async (opts = {}) => {
      if (!enabled) return;
      setLoading(true);
      try {
        const res = await musicLibraryApi.listLibrary({
          sort: opts.sort ?? sort,
          q: opts.q ?? libraryQuery,
          limit: 30,
          offset: 0,
        });
        setLibraryItems((res.items ?? []).map(mapLibraryItemToUi));
        setLibraryTotal(res.total ?? 0);
      } catch (err) {
        toastErr(err, t);
      } finally {
        setLoading(false);
      }
    },
    [enabled, libraryQuery, sort, t],
  );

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
      const ids = tracks.map((tr) => tr.externalId).filter(Boolean);
      const missing = ids.filter((id) => !flagsCache.current.has(id));
      if (missing.length) {
        try {
          const rows = await musicLibraryApi.getFlags(missing);
          for (const row of rows) {
            flagsCache.current.set(row.externalTrackId, row);
          }
        } catch {
          return tracks;
        }
      }
      return tracks.map((tr) => {
        const row = flagsCache.current.get(tr.externalId);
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
      try {
        if (track.inLibrary) {
          await musicLibraryApi.removeFromLibrary(id);
          flagsCache.current.set(id, {
            ...(flagsCache.current.get(id) ?? {}),
            externalTrackId: id,
            inLibrary: false,
            isFavorite: false,
          });
          toast.message(t('musicUi.library.removed'));
          return { inLibrary: false, isLiked: false };
        }
        await musicLibraryApi.addToLibrary(id);
        flagsCache.current.set(id, {
          externalTrackId: id,
          inLibrary: true,
          isFavorite: flagsCache.current.get(id)?.isFavorite ?? false,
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
      const next = !track.isLiked;
      try {
        await musicLibraryApi.setFavorite(id, next);
        flagsCache.current.set(id, {
          externalTrackId: id,
          inLibrary: true,
          isFavorite: next,
          ...(flagsCache.current.get(id) ?? {}),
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