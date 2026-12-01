import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { musicErrorToastOptions } from '../music/musicErrorToast';
import {
  canStreamUiTrack,
  mapApiTracksToUi,
  normalizeGenreList,
} from '../components/Music/musicTrackModel';
import {
  filterTracksByQuery,
  tracksForTab,
  tracksWithTag,
} from '../components/Music/musicUtils';
import { musicApi } from '../services/musicApi';
import { getApiErrorCode, getApiErrorMessage } from '../utils/getApiErrorMessage';
import { MUSIC_SEARCH_DEBOUNCE_MS, MUSIC_TRENDING_PAGE } from '../config/musicCatalog';
import { useMusicPlayerStore } from '../zustand/useMusicPlayerStore';
import { mapLibraryItemToUi } from '../components/Music/musicLibraryModel';
import { useMusicLibrary } from './useMusicLibrary';
import { musicLibraryApi } from '../services/musicLibraryApi';
import { mapPlaylistTracksToUi } from '../components/Music/musicPlaylistModel';

function toastMusicError(error, t) {
  const code = getApiErrorCode(error);
  const localized =
    code && code.startsWith('MUSIC_')
      ? t(`errors.${code}`, { defaultValue: getApiErrorMessage(error) })
      : getApiErrorMessage(error);
  toast.error(localized || t('musicUi.errors.generic'), musicErrorToastOptions(code));
}

function isRequestCanceled(err) {
  return err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED';
}

function isFatalCatalogError(err) {
  const status = err?.response?.status;
  if (status === 400 || status === 401 || status === 403 || status === 404) return true;
  const code = getApiErrorCode(err);
  return (
    code === 'MUSIC_INTEGRATION_DISABLED' ||
    code === 'MUSIC_PROVIDER_UNAVAILABLE' ||
    code === 'MUSIC_CATALOG_UNAVAILABLE'
  );
}

export function useMusicPage() {
  const { t } = useTranslation();
  const playTrack = useMusicPlayerStore((s) => s.playTrack);
  const playbackStatus = useMusicPlayerStore((s) => s.playbackStatus);
  const enqueueTracks = useMusicPlayerStore((s) => s.enqueueTracks);

  const [tracks, setTracks] = useState([]);
  const [genres, setGenres] = useState([]);
  const [catalogReady, setCatalogReady] = useState(false);
  const [integrationDisabled, setIntegrationDisabled] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);
  const [activeTab, setActiveTab] = useState('forYou');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedGenre, setSelectedGenre] = useState('');
  const [loading, setLoading] = useState(true);
  const [searchLoading, setSearchLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [trendingOffset, setTrendingOffset] = useState(0);
  const [hasMoreTrending, setHasMoreTrending] = useState(true);
  const [favoritePreview, setFavoritePreview] = useState([]);
  const [userUploadsEnabled, setUserUploadsEnabled] = useState(false);
  const [sharingEnabled, setSharingEnabled] = useState(false);

  const libraryEnabled = catalogReady && !integrationDisabled && !accessDenied;
  const library = useMusicLibrary({ enabled: libraryEnabled });
  const applyFlags = library.applyFlags;
  const loadHistory = library.loadHistory;
  const loadPlaylists = library.loadPlaylists;
  const applyFlagsRef = useRef(applyFlags);
  applyFlagsRef.current = applyFlags;

  const catalogAbortRef = useRef(null);
  const searchAbortRef = useRef(null);
  const statusCheckedRef = useRef(false);
  const catalogHaltedRef = useRef(false);
  const prevDebouncedSearchRef = useRef('');
  const flagsGenRef = useRef(0);
  const genresLoadedRef = useRef(false);
  /** Last trending page (pre-flags) — restored when search is cleared instead of refetching. */
  const catalogSnapshotRef = useRef(null);

  const syncTrackFlags = useCallback(async (list) => {
    if (!list.length) return list;
    const gen = flagsGenRef.current + 1;
    flagsGenRef.current = gen;
    const enriched = await applyFlagsRef.current(list);
    if (flagsGenRef.current !== gen) return list;
    return enriched;
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, MUSIC_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadInitialCatalog = useCallback(async () => {
    if (catalogHaltedRef.current) return;
    catalogAbortRef.current?.abort();
    const controller = new AbortController();
    catalogAbortRef.current = controller;
    setLoading(true);
    setLoadError('');

    try {
      if (!statusCheckedRef.current) {
        const status = await musicApi.getIntegrationStatus(controller.signal);
        statusCheckedRef.current = true;
        setUserUploadsEnabled(Boolean(status?.userUploadsEnabled));
        setSharingEnabled(Boolean(status?.sharingEnabled));
        if (!status?.integrationEnabled) {
          catalogHaltedRef.current = true;
          setIntegrationDisabled(true);
          setCatalogReady(false);
          setHasMoreTrending(false);
          setTracks([]);
          setLoading(false);
          return;
        }
      }

      // Genre list does not depend on the selected genre: fetch it once per page mount.
      const [trending, genreRows] = await Promise.all([
        musicApi.getTrending({
          limit: MUSIC_TRENDING_PAGE,
          genre: selectedGenre || undefined,
          signal: controller.signal,
        }),
        genresLoadedRef.current ? Promise.resolve(null) : musicApi.listGenres(controller.signal),
      ]);

      let mapped = mapApiTracksToUi(trending, {});
      mapped.forEach((tr, i) => {
        if (i < 6) tr.tags.push('recommended');
        if (i < 10) tr.tags.push('popular');
      });
      catalogSnapshotRef.current = { genre: selectedGenre, tracks: mapped };
      mapped = await syncTrackFlags(mapped);
      setTracks(mapped);
      if (genreRows) {
        genresLoadedRef.current = true;
        setGenres(normalizeGenreList(genreRows));
      }
      setTrendingOffset(mapped.length);
      setHasMoreTrending(false);
      setCatalogReady(true);
    } catch (err) {
      if (isRequestCanceled(err)) return;
      if (isFatalCatalogError(err)) {
        catalogHaltedRef.current = true;
        const code = getApiErrorCode(err);
        if (code === 'MUSIC_INTEGRATION_DISABLED' || code === 'MUSIC_PROVIDER_UNAVAILABLE') {
          setIntegrationDisabled(true);
        } else if (code === 'MUSIC_CATALOG_UNAVAILABLE' || err?.response?.status === 403) {
          setAccessDenied(true);
        } else if (err?.response?.status === 401 || err?.response?.status === 404) {
          setAccessDenied(true);
        } else {
          setIntegrationDisabled(true);
        }
        setCatalogReady(false);
        setHasMoreTrending(false);
        setTracks([]);
        return;
      }
      const code = getApiErrorCode(err);
      setLoadError(code || 'error');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [selectedGenre, syncTrackFlags]);

  useEffect(() => {
    void loadInitialCatalog();
    return () => catalogAbortRef.current?.abort();
  }, [loadInitialCatalog]);

  useEffect(() => {
    if (!catalogReady || integrationDisabled || accessDenied) return;
    void loadHistory();
    void loadPlaylists();
    void (async () => {
      try {
        const res = await musicLibraryApi.listLibrary({
          favoritesOnly: true,
          limit: 6,
          sort: 'addedAt',
        });
        setFavoritePreview((res.items ?? []).map(mapLibraryItemToUi));
      } catch {
        setFavoritePreview([]);
      }
    })();
  }, [catalogReady, integrationDisabled, accessDenied, loadHistory, loadPlaylists]);

  useEffect(() => {
    if (!catalogReady || integrationDisabled || accessDenied) return undefined;
    const q = debouncedSearch;
    if (!q) {
      searchAbortRef.current?.abort();
      setSearchLoading(false);
      return undefined;
    }

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    setSearchLoading(true);

    const run = async () => {
      try {
        const rows = await musicApi.searchTracks({
          q,
          limit: MUSIC_TRENDING_PAGE,
          offset: 0,
          signal: controller.signal,
        });
        const mapped = await syncTrackFlags(mapApiTracksToUi(rows));
        setTracks(mapped);
      } catch (err) {
        if (isRequestCanceled(err)) return;
        toastMusicError(err, t);
      } finally {
        setSearchLoading(false);
      }
    };
    void run();
    return () => controller.abort();
  }, [debouncedSearch, catalogReady, integrationDisabled, accessDenied, t, syncTrackFlags]);

  useEffect(() => {
    if (
      prevDebouncedSearchRef.current &&
      !debouncedSearch &&
      catalogReady &&
      !integrationDisabled &&
      !accessDenied
    ) {
      const snapshot = catalogSnapshotRef.current;
      if (snapshot && snapshot.genre === selectedGenre) {
        // Search cleared: reuse the trending page already loaded for this genre.
        // Like/library flags are re-applied from the local flags cache (no request
        // unless new tracks appear).
        void syncTrackFlags(snapshot.tracks).then((list) => {
          if (catalogSnapshotRef.current === snapshot) setTracks(list);
        });
      } else {
        void loadInitialCatalog();
      }
    }
    prevDebouncedSearchRef.current = debouncedSearch;
  }, [
    debouncedSearch,
    catalogReady,
    integrationDisabled,
    accessDenied,
    loadInitialCatalog,
    selectedGenre,
    syncTrackFlags,
  ]);

  const tabTracks = useMemo(() => tracksForTab(tracks, activeTab), [tracks, activeTab]);
  const searched = useMemo(() => {
    if (debouncedSearch) return tabTracks;
    return filterTracksByQuery(tabTracks, search);
  }, [tabTracks, search, debouncedSearch]);

  const recommended = useMemo(() => tracksWithTag(searched, 'recommended').slice(0, 6), [searched]);
  const popular = useMemo(() => tracksWithTag(searched, 'popular').slice(0, 5), [searched]);
  const recent = useMemo(() => library.historyItems.slice(0, 6), [library.historyItems]);
  const favorites = useMemo(
    () => (favoritePreview.length ? favoritePreview : tracks.filter((tr) => tr.isLiked).slice(0, 6)),
    [favoritePreview, tracks],
  );

  const queue = useMemo(() => {
    if (activeTab === 'forYou' && !debouncedSearch) return [...recommended, ...popular];
    if (activeTab === 'myMusic') return library.libraryItems;
    return searched;
  }, [activeTab, recommended, popular, searched, debouncedSearch, library.libraryItems]);

  const playQueueFrom = useCallback(
    (track, list) => {
      const playable = list.filter((tr) => canStreamUiTrack(tr));
      if (!playable.length) {
        toast.error(t('musicUi.errors.rightsBlocked'));
        return;
      }
      const start = playable.find((tr) => tr.id === track.id) ?? playable[0];
      void playTrack(start, playable);
    },
    [playTrack, t],
  );

  const handlePlay = useCallback(
    (track) => {
      playQueueFrom(track, queue);
    },
    [playQueueFrom, queue],
  );

  const handlePlayAll = useCallback(
    (list) => {
      const playable = list.filter((tr) => canStreamUiTrack(tr));
      if (!playable.length) {
        toast.error(t('musicUi.errors.rightsBlocked'));
        return;
      }
      void playTrack(playable[0], playable);
    },
    [playTrack, t],
  );

  const handlePlayPlaylist = useCallback(
    async (playlist) => {
      try {
        const detail = await musicLibraryApi.getPlaylist(playlist.id);
        const list = mapPlaylistTracksToUi(detail);
        handlePlayAll(list);
      } catch (err) {
        toastMusicError(err, t);
      }
    },
    [handlePlayAll, t],
  );

  const handleEnqueuePlaylist = useCallback(
    async (playlist) => {
      try {
        const detail = await musicLibraryApi.getPlaylist(playlist.id);
        const list = mapPlaylistTracksToUi(detail).filter((tr) => canStreamUiTrack(tr));
        if (!list.length) {
          toast.error(t('musicUi.errors.rightsBlocked'));
          return;
        }
        enqueueTracks(list);
        toast.message(t('musicUi.playlists.addedToQueue'));
      } catch (err) {
        toastMusicError(err, t);
      }
    },
    [enqueueTracks, t],
  );

  const patchTrack = useCallback((id, patch) => {
    setTracks((prev) => prev.map((tr) => (tr.id === id ? { ...tr, ...patch } : tr)));
    library.patchLocalTrack(id, patch);
    const { currentTrack } = useMusicPlayerStore.getState();
    if (currentTrack?.id === id) {
      useMusicPlayerStore.setState({ currentTrack: { ...currentTrack, ...patch } });
    }
  }, [library]);

  /** Keep the "Favorites" preview in sync locally (no extra request). */
  const syncFavoritePreview = useCallback((track, patch) => {
    if (!('isLiked' in patch)) return;
    setFavoritePreview((prev) => {
      const rest = prev.filter((tr) => tr.id !== track.id);
      if (!patch.isLiked) return rest;
      // Empty preview falls back to liked catalog tracks; keep that fallback.
      if (!prev.length) return prev;
      return [{ ...track, ...patch }, ...rest].slice(0, 6);
    });
  }, []);

  const toggleLike = useCallback(
    async (track) => {
      const patch = await library.toggleFavorite(track);
      if (patch) {
        patchTrack(track.id, patch);
        syncFavoritePreview(track, patch);
      }
    },
    [library, patchTrack, syncFavoritePreview],
  );

  const toggleLibrary = useCallback(
    async (track) => {
      const patch = await library.toggleLibrary(track);
      if (patch) {
        patchTrack(track.id, patch);
        syncFavoritePreview(track, patch);
      }
    },
    [library, patchTrack, syncFavoritePreview],
  );

  const loadMoreTrendingInFlightRef = useRef(false);

  const loadMoreTrending = useCallback(async () => {
    // No catalog (access denied / integration off / fatal error) → never request more.
    if (!catalogReady || catalogHaltedRef.current) return;
    if (!hasMoreTrending || debouncedSearch || loadMoreTrendingInFlightRef.current) return;
    loadMoreTrendingInFlightRef.current = true;
    try {
      const rows = await musicApi.getTrending({
        limit: MUSIC_TRENDING_PAGE,
        genre: selectedGenre || undefined,
      });
      let mapped = mapApiTracksToUi(rows);
      mapped = await syncTrackFlags(mapped);
      setTracks((prev) => [...prev, ...mapped]);
      setTrendingOffset((o) => o + mapped.length);
      setHasMoreTrending(mapped.length >= MUSIC_TRENDING_PAGE);
    } catch (err) {
      if (isFatalCatalogError(err)) setHasMoreTrending(false);
      toastMusicError(err, t);
    } finally {
      loadMoreTrendingInFlightRef.current = false;
    }
  }, [catalogReady, debouncedSearch, hasMoreTrending, selectedGenre, syncTrackFlags, t, trendingOffset]);

  const emptyVariant = useMemo(() => {
    if (loadError) return 'error';
    if (integrationDisabled) return 'integrationOff';
    if (accessDenied) return 'accessDenied';
    if (search.trim()) return 'search';
    if (activeTab === 'myMusic') return 'library';
    if (activeTab === 'myUploads') return 'uploads';
    if (activeTab === 'playlists') return 'playlists';
    return 'default';
  }, [accessDenied, activeTab, integrationDisabled, loadError, search]);

  const showForYouSections = activeTab === 'forYou' && !debouncedSearch;

  return {
    tracks,
    genres,
    activeTab,
    setActiveTab,
    search,
    setSearch,
    selectedGenre,
    setSelectedGenre,
    loading: loading || searchLoading || playbackStatus === 'loading',
    loadError,
    emptyVariant,
    catalogReady,
    userUploadsEnabled,
    sharingEnabled,
    recommended,
    popular,
    recent,
    favorites,
    searched,
    debouncedSearch,
    queue,
    handlePlay,
    handlePlayAll,
    handlePlayPlaylist,
    handleEnqueuePlaylist,
    playQueueFrom,
    patchTrack,
    toggleLike,
    toggleLibrary,
    reloadCatalog: loadInitialCatalog,
    loadMoreTrending,
    hasMoreTrending,
    library,
    showForYouSections,
  };
}