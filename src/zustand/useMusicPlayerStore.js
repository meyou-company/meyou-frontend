import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { i18n } from '../i18n';
import { toast } from 'sonner';
import { canStreamUiTrack, mapApiTrackToUi } from '../components/Music/musicTrackModel';
import { musicApi } from '../services/musicApi';
import { getApiErrorCode, getApiErrorMessage } from '../utils/getApiErrorMessage';
import { getGlobalMusicAudio } from '../music/globalAudioElement';
import {
  buildShuffleOrder,
  playableQueueIndices,
  resolveNextIndex,
  resolvePrevIndex,
} from '../music/musicPlayerQueue';
import {
  clearMusicPlayerPrefs,
  readMusicPlayerPrefs,
  writeMusicPlayerPrefs,
} from '../music/musicPlayerPersistence';
import { bindMusicMediaSessionHandlers, syncMusicMediaSession } from '../music/musicMediaSession';
import { AUTH_SESSION_CLEARED_EVENT } from '../services/api';

let playGeneration = 0;
let playbackAbort = null;
/** @type {Map<string, { url: string; at: number }>} */
const streamUrlCache = new Map();
const STREAM_CACHE_MS = 45 * 60 * 1000;

function toastMusicError(error) {
  const code = getApiErrorCode(error);
  const localized =
    code && code.startsWith('MUSIC_')
      ? i18n.t(`errors.${code}`, { defaultValue: getApiErrorMessage(error) })
      : getApiErrorMessage(error);
  toast.error(localized || i18n.t('musicUi.errors.generic'));
}

const prefs = readMusicPlayerPrefs();

export const useMusicPlayerStore = create(
  subscribeWithSelector((set, get) => ({
    currentTrack: null,
    queue: [],
    currentIndex: -1,
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    volume: Number.isFinite(prefs.volume) ? prefs.volume : 72,
    isMuted: Boolean(prefs.isMuted),
    shuffle: Boolean(prefs.shuffle),
    repeatMode: prefs.repeatMode === 'all' || prefs.repeatMode === 'one' ? prefs.repeatMode : 'off',
    playbackStatus: 'idle',
    playbackError: null,
    shuffleOrder: [],
    musicPageFullscreen: false,
    suppressedByMedia: false,
    wasPlayingBeforeSuppression: false,
    hydrated: false,

    /** @param {import('../components/Music/musicTypes').MusicUiTrack[]} queue */
    setQueue(queue) {
      set({ queue: queue.slice() });
    },

    setMusicPageFullscreen(value) {
      set({ musicPageFullscreen: Boolean(value) });
    },

    toggleShuffle() {
      const { shuffle, queue, currentIndex } = get();
      const next = !shuffle;
      const playable = playableQueueIndices(queue);
      const order = next ? buildShuffleOrder(playable, currentIndex) : [];
      writeMusicPlayerPrefs({ shuffle: next });
      set({ shuffle: next, shuffleOrder: order });
    },

    cycleRepeatMode() {
      const cycle = { off: 'all', all: 'one', one: 'off' };
      const next = cycle[get().repeatMode] || 'off';
      writeMusicPlayerPrefs({ repeatMode: next });
      set({ repeatMode: next });
    },

    setVolume(volume) {
      const v = Math.min(100, Math.max(0, Number(volume) || 0));
      writeMusicPlayerPrefs({ volume: v });
      const audio = getGlobalMusicAudio();
      if (audio) {
        audio.volume = get().isMuted ? 0 : v / 100;
      }
      set({ volume: v });
    },

    toggleMute() {
      const isMuted = !get().isMuted;
      writeMusicPlayerPrefs({ isMuted });
      const audio = getGlobalMusicAudio();
      if (audio) {
        audio.volume = isMuted ? 0 : get().volume / 100;
      }
      set({ isMuted });
    },

    seek(sec) {
      const audio = getGlobalMusicAudio();
      const next = Math.max(0, Number(sec) || 0);
      set({ currentTime: next });
      if (audio?.src) audio.currentTime = next;
    },

    async hydrateLastTrack() {
      if (get().hydrated) return;
      const { lastTrackExternalId, lastPositionSec } = readMusicPlayerPrefs();
      set({ hydrated: true });
      if (!lastTrackExternalId) return;
      try {
        const raw = await musicApi.getTrack(lastTrackExternalId);
        const track = mapApiTrackToUi(raw);
        set({
          currentTrack: track,
          duration: track.durationSec || 0,
          currentTime: Math.max(0, Number(lastPositionSec) || 0),
          playbackStatus: 'idle',
          isPlaying: false,
        });
      } catch {
        /* ignore stale track */
      }
    },

    stopAndClear() {
      playbackAbort?.abort();
      playGeneration += 1;
      const audio = getGlobalMusicAudio();
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      streamUrlCache.clear();
      clearMusicPlayerPrefs();
      set({
        currentTrack: null,
        queue: [],
        currentIndex: -1,
        isPlaying: false,
        currentTime: 0,
        duration: 0,
        playbackStatus: 'idle',
        playbackError: null,
        shuffleOrder: [],
        musicPageFullscreen: false,
        suppressedByMedia: false,
        wasPlayingBeforeSuppression: false,
      });
      syncMusicMediaSession(null, false);
    },

    pauseForExternalMedia() {
      const { isPlaying, playbackStatus } = get();
      if (playbackStatus === 'idle' && !get().currentTrack) return;
      set({ wasPlayingBeforeSuppression: isPlaying, suppressedByMedia: true });
      const audio = getGlobalMusicAudio();
      audio?.pause();
      set({ isPlaying: false, playbackStatus: 'paused' });
      syncMusicMediaSession(get().currentTrack, false);
    },

    resumeAfterExternalMedia() {
      const { suppressedByMedia, wasPlayingBeforeSuppression, currentTrack } = get();
      if (!suppressedByMedia) return;
      set({ suppressedByMedia: false });
      if (wasPlayingBeforeSuppression && currentTrack) {
        void get().togglePlay();
      }
    },

    /**
     * @param {import('../components/Music/musicTypes').MusicUiTrack} track
     * @param {import('../components/Music/musicTypes').MusicUiTrack[]} [queue]
     */
    async playTrack(track, queue) {
      if (!canStreamUiTrack(track)) {
        toast.error(i18n.t('musicUi.errors.rightsBlocked'));
        set({ playbackError: 'rights' });
        return;
      }

      playbackAbort?.abort();
      const controller = new AbortController();
      playbackAbort = controller;
      const generation = ++playGeneration;

      const nextQueue = queue?.length ? queue.slice() : get().queue.length ? get().queue : [track];
      let index = nextQueue.findIndex((t) => t.id === track.id);
      if (index < 0) {
        nextQueue.unshift(track);
        index = 0;
      }

      const playable = playableQueueIndices(nextQueue);
      const shuffleOrder = get().shuffle ? buildShuffleOrder(playable, index) : [];

      set({
        queue: nextQueue,
        currentIndex: index,
        currentTrack: track,
        shuffleOrder,
        playbackStatus: 'loading',
        playbackError: null,
        duration: track.durationSec || 0,
      });

      try {
        await musicApi.preparePlayback(track.externalId, controller.signal);
        if (generation !== playGeneration) return;

        let cdnUrl;
        const cached = streamUrlCache.get(track.externalId);
        if (cached && Date.now() - cached.at < STREAM_CACHE_MS) {
          cdnUrl = cached.url;
        } else {
          cdnUrl = await musicApi.resolveStreamRedirectUrl(track.externalId, controller.signal);
          streamUrlCache.set(track.externalId, { url: cdnUrl, at: Date.now() });
        }
        if (generation !== playGeneration) return;

        const audio = getGlobalMusicAudio();
        if (!audio) return;
        audio.pause();
        audio.src = cdnUrl;
        audio.volume = get().isMuted ? 0 : get().volume / 100;
        audio.currentTime = 0;
        await audio.play();

        writeMusicPlayerPrefs({
          lastTrackExternalId: track.externalId,
          lastPositionSec: 0,
        });

        set({
          isPlaying: true,
          playbackStatus: 'playing',
          currentTime: 0,
        });
        syncMusicMediaSession(track, true);
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
        streamUrlCache.delete(track.externalId);
        toastMusicError(err);
        set({
          isPlaying: false,
          playbackStatus: 'error',
          playbackError: getApiErrorCode(err) || 'error',
        });
      }
    },

    async togglePlay() {
      const { currentTrack, playbackStatus } = get();
      if (!currentTrack) return;
      const audio = getGlobalMusicAudio();
      if (!audio) return;

      if (playbackStatus === 'loading') return;

      if (!audio.src || playbackStatus === 'error') {
        await get().playTrack(currentTrack, get().queue);
        return;
      }

      if (get().isPlaying) {
        audio.pause();
        set({ isPlaying: false, playbackStatus: 'paused' });
        syncMusicMediaSession(currentTrack, false);
        return;
      }

      try {
        await audio.play();
        set({ isPlaying: true, playbackStatus: 'playing' });
        syncMusicMediaSession(currentTrack, true);
      } catch {
        toast.error(i18n.t('musicUi.errors.playbackFailed'));
      }
    },

    async playNext() {
      const { queue, currentIndex, repeatMode, shuffle, shuffleOrder } = get();
      const nextIndex = resolveNextIndex(queue, currentIndex, repeatMode, shuffle, shuffleOrder);
      if (nextIndex == null) {
        set({ isPlaying: false, playbackStatus: 'idle' });
        return;
      }
      const track = queue[nextIndex];
      if (!track) return;
      await get().playTrack(track, queue);
    },

    async playPrev() {
      const audio = getGlobalMusicAudio();
      if (audio && audio.currentTime > 3) {
        audio.currentTime = 0;
        set({ currentTime: 0 });
        return;
      }
      const { queue, currentIndex, shuffle, shuffleOrder } = get();
      const prevIndex = resolvePrevIndex(queue, currentIndex, shuffle, shuffleOrder);
      if (prevIndex == null) return;
      const track = queue[prevIndex];
      if (!track) return;
      await get().playTrack(track, queue);
    },

    onTrackEnded() {
      void get().playNext();
    },

    tickFromAudio() {
      const audio = getGlobalMusicAudio();
      if (!audio || !get().currentTrack) return;
      const t = audio.currentTime || 0;
      const d = Number.isFinite(audio.duration) ? audio.duration : get().duration;
      set({ currentTime: t, duration: d > 0 ? d : get().duration });
      if (get().isPlaying) {
        writeMusicPlayerPrefs({
          lastTrackExternalId: get().currentTrack.externalId,
          lastPositionSec: Math.floor(t),
        });
      }
    },
  })),
);

if (typeof window !== 'undefined') {
  window.addEventListener(AUTH_SESSION_CLEARED_EVENT, () => {
    useMusicPlayerStore.getState().stopAndClear();
  });
}

export function initMusicPlayerEngine() {
  const audio = getGlobalMusicAudio();
  if (!audio || audio.dataset.meyouMusicBound === '1') return;
  audio.dataset.meyouMusicBound = '1';

  let lastTick = 0;
  const onTimeUpdate = () => {
    const now = Date.now();
    if (now - lastTick < 250) return;
    lastTick = now;
    useMusicPlayerStore.getState().tickFromAudio();
  };
  const onLoadedMetadata = () => useMusicPlayerStore.getState().tickFromAudio();
  const onEnded = () => useMusicPlayerStore.getState().onTrackEnded();
  const onPlay = () => {
    useMusicPlayerStore.setState({ isPlaying: true, playbackStatus: 'playing' });
    syncMusicMediaSession(useMusicPlayerStore.getState().currentTrack, true);
  };
  const onPause = () => {
    useMusicPlayerStore.setState({ isPlaying: false, playbackStatus: 'paused' });
    syncMusicMediaSession(useMusicPlayerStore.getState().currentTrack, false);
  };
  const onError = () => {
    toast.error(i18n.t('musicUi.errors.playbackFailed'));
    useMusicPlayerStore.setState({ isPlaying: false, playbackStatus: 'error' });
  };

  audio.addEventListener('timeupdate', onTimeUpdate);
  audio.addEventListener('loadedmetadata', onLoadedMetadata);
  audio.addEventListener('ended', onEnded);
  audio.addEventListener('play', onPlay);
  audio.addEventListener('pause', onPause);
  audio.addEventListener('error', onError);

  const unbindMs = bindMusicMediaSessionHandlers({
    onPlay: () => void useMusicPlayerStore.getState().togglePlay(),
    onPause: () => void useMusicPlayerStore.getState().togglePlay(),
    onNext: () => void useMusicPlayerStore.getState().playNext(),
    onPrev: () => void useMusicPlayerStore.getState().playPrev(),
    onSeek: (sec) => useMusicPlayerStore.getState().seek(sec),
  });

  void useMusicPlayerStore.getState().hydrateLastTrack();

  return () => {
    unbindMs();
    audio.removeEventListener('timeupdate', onTimeUpdate);
    audio.removeEventListener('loadedmetadata', onLoadedMetadata);
    audio.removeEventListener('ended', onEnded);
    audio.removeEventListener('play', onPlay);
    audio.removeEventListener('pause', onPause);
    audio.removeEventListener('error', onError);
    delete audio.dataset.meyouMusicBound;
  };
}