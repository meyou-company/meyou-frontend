import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  canStreamUiTrack,
  mapApiTrackToUi,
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

/**
 * @param {import('axios').AxiosError | unknown} error
 * @param {import('react-i18next').TFunction} t
 */
function toastMusicError(error, t) {
  const code = getApiErrorCode(error);
  const localized = code && code.startsWith('MUSIC_')
    ? t(`errors.${code}`, { defaultValue: getApiErrorMessage(error) })
    : getApiErrorMessage(error);
  toast.error(localized || t('musicUi.errors.generic'));
}

export function useMusicPage() {
  const { t } = useTranslation();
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
  const playbackAbortRef = useRef(null);
  const audioRef = useRef(null);
  const playGenRef = useRef(0);
  const statusCheckedRef = useRef(false);
  const prevDebouncedSearchRef = useRef('');
  const playerTrackRef = useRef(null);
  const repeatOnRef = useRef(false);
  const handleNextRef = useRef(() => {});

  const [playerTrack, setPlayerTrack] = useState(null);
  const [playerVisible, setPlayerVisible] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progressSec, setProgressSec] = useState(0);
  const [volume, setVolume] = useState(72);
  const [shuffleOn, setShuffleOn] = useState(false);
  const [repeatOn, setRepeatOn] = useState(false);
  const [playerFullscreen, setPlayerFullscreen] = useState(false);
  const [streamLoading, setStreamLoading] = useState(false);

  playerTrackRef.current = playerTrack;
  repeatOnRef.current = repeatOn;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, MUSIC_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search]);

  const ensureAudio = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.preload = 'none';
    }
    return audioRef.current;
  }, []);

  useEffect(() => {
    const audio = ensureAudio();
    const onTimeUpdate = () => setProgressSec(audio.currentTime || 0);
    const onEnded = () => {
      setIsPlaying(false);
      setProgressSec(0);
      if (repeatOnRef.current && playerTrackRef.current) {
        audio.currentTime = 0;
        void audio.play();
        return;
      }
      handleNextRef.current();
    };
    const onPause = () => setIsPlaying(false);
    const onPlay = () => setIsPlaying(true);
    const onError = () => {
      setIsPlaying(false);
      toast.error(t('musicUi.errors.playbackFailed'));
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('error', onError);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('error', onError);
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    };
  }, [ensureAudio, t]);

  useEffect(() => {
    const audio = ensureAudio();
    audio.volume = Math.min(1, Math.max(0, volume / 100));
  }, [ensureAudio, volume]);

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

  const stopPlayback = useCallback(() => {
    playbackAbortRef.current?.abort();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    setIsPlaying(false);
    setProgressSec(0);
  }, []);

  const startPlayback = useCallback(
    async (track) => {
      if (!canStreamUiTrack(track)) {
        toast.error(t('musicUi.errors.rightsBlocked'));
        return;
      }

      playbackAbortRef.current?.abort();
      const controller = new AbortController();
      playbackAbortRef.current = controller;
      const generation = playGenRef.current + 1;
      playGenRef.current = generation;
      setStreamLoading(true);

      try {
        const gate = await musicApi.preparePlayback(track.externalId, controller.signal);
        if (generation !== playGenRef.current) return;
        const merged = mapApiTrackToUi(gate.track, { tags: track.tags });
        setPlayerTrack({ ...track, ...merged, durationSec: merged.durationSec || track.durationSec });

        const cdnUrl = await musicApi.resolveStreamRedirectUrl(track.externalId, controller.signal);
        if (generation !== playGenRef.current) return;

        const audio = ensureAudio();
        audio.pause();
        audio.src = cdnUrl;
        audio.currentTime = 0;
        setProgressSec(0);
        await audio.play();
        setIsPlaying(true);
        pushRecentId(track.externalId);
        setRecentIds(readRecentIds());
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
        toastMusicError(err, t);
        setIsPlaying(false);
      } finally {
        if (generation === playGenRef.current) setStreamLoading(false);
      }
    },
    [ensureAudio, stopPlayback, t],
  );

  const handlePlay = useCallback(
    (track) => {
      setPlayerTrack(track);
      setPlayerVisible(true);
      setProgressSec(0);
      void startPlayback(track);
    },
    [startPlayback],
  );

  const handleTogglePlay = useCallback(() => {
    if (!playerTrack) return;
    const audio = audioRef.current;
    if (!audio?.src) {
      void startPlayback(playerTrack);
      return;
    }
    if (isPlaying) {
      audio.pause();
    } else {
      void audio.play().catch(() => toast.error(t('musicUi.errors.playbackFailed')));
    }
  }, [isPlaying, playerTrack, startPlayback, t]);

  const handleSeek = useCallback(
    (sec) => {
      const audio = audioRef.current;
      const next = Math.max(0, Number(sec) || 0);
      setProgressSec(next);
      if (audio && audio.src) audio.currentTime = next;
    },
    [],
  );

  const handleNext = useCallback(() => {
    if (!playerTrack || !queue.length) return;
    const idx = queue.findIndex((tr) => tr.id === playerTrack.id);
    const next = queue[idx + 1] || (repeatOn ? queue[0] : null);
    if (next) handlePlay(next);
  }, [playerTrack, queue, repeatOn, handlePlay]);

  const handlePrev = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setProgressSec(0);
      return;
    }
    if (!playerTrack || !queue.length) return;
    const idx = queue.findIndex((tr) => tr.id === playerTrack.id);
    const prev = queue[idx - 1] || queue[queue.length - 1];
    if (prev) handlePlay(prev);
  }, [playerTrack, queue, handlePlay]);

  handleNextRef.current = handleNext;

  const patchTrack = useCallback((id, patch) => {
    setTracks((prev) => prev.map((tr) => (tr.id === id ? { ...tr, ...patch } : tr)));
    setPlayerTrack((prev) => (prev?.id === id ? { ...prev, ...patch } : prev));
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
    loading: loading || searchLoading || streamLoading,
    loadError,
    emptyVariant,
    catalogReady,
    recommended,
    popular,
    recent,
    favorites,
    searched,
    debouncedSearch,
    playerTrack,
    playerVisible,
    setPlayerVisible,
    isPlaying,
    progressSec,
    shuffleOn,
    setShuffleOn,
    repeatOn,
    setRepeatOn,
    volume,
    setVolume,
    playerFullscreen,
    setPlayerFullscreen,
    queue,
    handlePlay,
    handleTogglePlay,
    handleNext,
    handlePrev,
    handleSeek,
    patchTrack,
    reloadCatalog: loadInitialCatalog,
    loadMoreTrending,
    hasMoreTrending,
    stopPlayback,
  };
}