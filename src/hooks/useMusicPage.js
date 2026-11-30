import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  mapApiTracksToUi,
  normalizeGenreList,
} from '../components/Music/musicTrackModel';
import {
  filterTracksByQuery,
  tracksByIds,
  tracksForTab,
  tracksLiked,
  tracksWithTag,
} from '../components/Music/musicUtils';
import { musicApi } from '../services/musicApi';
import { getApiErrorCode, getApiErrorMessage } from '../utils/getApiErrorMessage';
import { MUSIC_SEARCH_DEBOUNCE_MS, MUSIC_TRENDING_PAGE } from '../config/musicCatalog';
import { useMusicPlayerStore } from '../zustand/useMusicPlayerStore';

const RECENT_KEY = 'meyou_music_recent_v1';
const RECENT_MAX = 12;

function readRecentIds() {
  try {
    const raw = sessionStorage.getItem(RECENT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeRecentIds(ids) {
  try {
    sessionStorage.setItem(RECENT_KEY, JSON.stringify(ids.slice(0, RECENT_MAX)));
  } catch {
    /* ignore */
  }
}

function pushRecentId(id) {
  const prev = readRecentIds().filter((x) => x !== id);
  writeRecentIds([id, ...prev]);
}

function toastMusicError(error, t) {
  const code = getApiErrorCode(error);
  const localized =
    code && code.startsWith('MUSIC_')
      ? t(`errors.${code}`, { defaultValue: getApiErrorMessage(error) })
      : getApiErrorMessage(error);
  toast.error(localized || t('musicUi.errors.generic'));
}

export function useMusicPage() {
  const { t } = useTranslation();
  const playTrack = useMusicPlayerStore((s) => s.playTrack);
  const playbackStatus = useMusicPlayerStore((s) => s.playbackStatus);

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
  const [recentIds, setRecentIds] = useState(() => readRecentIds());

  const catalogAbortRef = useRef(null);
  const searchAbortRef = useRef(null);
  const statusCheckedRef = useRef(false);
  const prevDebouncedSearchRef = useRef('');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, MUSIC_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadInitialCatalog = useCallback(async () => {
    catalogAbortRef.current?.abort();
    const controller = new AbortController();
    catalogAbortRef.current = controller;
    setLoading(true);
    setLoadError('');
    setIntegrationDisabled(false);
    setAccessDenied(false);

    try {
      if (!statusCheckedRef.current) {
        const status = await musicApi.getIntegrationStatus(controller.signal);
        statusCheckedRef.current = true;
        if (!status?.integrationEnabled) {
          setIntegrationDisabled(true);
          setCatalogReady(false);
          setTracks([]);
          setLoading(false);
          return;
        }
      }

      const [trending, genreRows] = await Promise.all([
        musicApi.getTrending({
          limit: MUSIC_TRENDING_PAGE,
          genre: selectedGenre || undefined,
          offset: 0,
          signal: controller.signal,
        }),
        musicApi.listGenres(controller.signal),
      ]);

      const mapped = mapApiTracksToUi(trending, {});
      mapped.forEach((tr, i) => {
        if (i < 6) tr.tags.push('recommended');
        if (i < 10) tr.tags.push('popular');
      });
      setTracks(mapped);
      setGenres(normalizeGenreList(genreRows));
      setTrendingOffset(mapped.length);
      setHasMoreTrending(mapped.length >= MUSIC_TRENDING_PAGE);
      setCatalogReady(true);
    } catch (err) {
      if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
      const code = getApiErrorCode(err);
      if (code === 'MUSIC_INTEGRATION_DISABLED' || code === 'MUSIC_PROVIDER_UNAVAILABLE') {
        setIntegrationDisabled(true);
      } else if (code === 'MUSIC_CATALOG_UNAVAILABLE') {
        setAccessDenied(true);
      } else {
        setLoadError(code || 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [selectedGenre]);

  useEffect(() => {
    void loadInitialCatalog();
    return () => catalogAbortRef.current?.abort();
  }, [loadInitialCatalog]);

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
        setTracks(mapApiTracksToUi(rows));
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
        toastMusicError(err, t);
      } finally {
        setSearchLoading(false);
      }
    };
    void run();
    return () => controller.abort();
  }, [debouncedSearch, catalogReady, integrationDisabled, accessDenied, t]);

  useEffect(() => {
    if (
      prevDebouncedSearchRef.current &&
      !debouncedSearch &&
      catalogReady &&
      !integrationDisabled &&
      !accessDenied
    ) {
      void loadInitialCatalog();
    }
    prevDebouncedSearchRef.current = debouncedSearch;
  }, [debouncedSearch, catalogReady, integrationDisabled, accessDenied, loadInitialCatalog]);

  const tabTracks = useMemo(() => tracksForTab(tracks, activeTab), [tracks, activeTab]);
  const searched = useMemo(() => {
    if (debouncedSearch) return tabTracks;
    return filterTracksByQuery(tabTracks, search);
  }, [tabTracks, search, debouncedSearch]);

  const recommended = useMemo(() => tracksWithTag(searched, 'recommended').slice(0, 6), [searched]);
  const popular = useMemo(() => tracksWithTag(searched, 'popular').slice(0, 5), [searched]);
  const recent = useMemo(() => tracksByIds(searched, recentIds), [searched, recentIds]);
  const favorites = useMemo(() => tracksLiked(searched).slice(0, 6), [searched]);

  const queue = useMemo(() => {
    if (activeTab === 'forYou' && !debouncedSearch) return [...recommended, ...popular];
    return searched;
  }, [activeTab, recommended, popular, searched, debouncedSearch]);

  const handlePlay = useCallback(
    (track) => {
      pushRecentId(track.externalId);
      setRecentIds(readRecentIds());
      void playTrack(track, queue);
    },
    [playTrack, queue],
  );

  const patchTrack = useCallback((id, patch) => {
    setTracks((prev) => prev.map((tr) => (tr.id === id ? { ...tr, ...patch } : tr)));
    const { currentTrack } = useMusicPlayerStore.getState();
    if (currentTrack?.id === id) {
      useMusicPlayerStore.setState({ currentTrack: { ...currentTrack, ...patch } });
    }
  }, []);

  const loadMoreTrending = useCallback(async () => {
    if (!hasMoreTrending || debouncedSearch) return;
    try {
      const rows = await musicApi.getTrending({
        limit: MUSIC_TRENDING_PAGE,
        genre: selectedGenre || undefined,
        offset: trendingOffset,
      });
      const mapped = mapApiTracksToUi(rows);
      setTracks((prev) => [...prev, ...mapped]);
      setTrendingOffset((o) => o + mapped.length);
      setHasMoreTrending(mapped.length >= MUSIC_TRENDING_PAGE);
    } catch (err) {
      toastMusicError(err, t);
    }
  }, [debouncedSearch, hasMoreTrending, selectedGenre, t, trendingOffset]);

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
    recommended,
    popular,
    recent,
    favorites,
    searched,
    debouncedSearch,
    queue,
    handlePlay,
    patchTrack,
    reloadCatalog: loadInitialCatalog,
    loadMoreTrending,
    hasMoreTrending,
  };
}