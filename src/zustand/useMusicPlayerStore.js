import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { i18n } from '../i18n';
import { toast } from 'sonner';
import { canStreamUiTrack, mapApiTrackToUi } from '../components/Music/musicTrackModel';
import { clearMusicApiInFlight, musicApi } from '../services/musicApi';
import { clearMusicLibraryInFlight } from '../services/musicLibraryApi';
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
  clearMusicLastTrackPrefs,
  readMusicPlayerPrefs,
  writeMusicPlayerPrefs,
} from '../music/musicPlayerPersistence';
import { bindMusicMediaSessionHandlers, syncMusicMediaSession } from '../music/musicMediaSession';
import { AUTH_SESSION_CLEARED_EVENT } from '../services/api';
import { clearMusicStreamCache } from '../music/musicStreamCache';
import { refreshMusicStreamUrlAfterError, resolveMusicStreamUrl } from '../music/resolveMusicStreamUrl';
import { mediaSoundForceReset } from '../music/mediaSoundCoordinator';
import { maybeRecordMusicPlayHistory, resetMusicHistoryUserState } from '../music/musicPlaybackHistory';
import { useAuthStore } from './useAuthStore';

let playGeneration = 0;
let playbackAbort = null;

function toastMusicError(error) {
  const code = getApiErrorCode(error);
  const localized =
    code && code.startsWith('MUSIC_')
      ? i18n.t(`errors.${code}`, { defaultValue: getApiErrorMessage(error) })
      : getApiErrorMessage(error);
  toast.error(localized || i18n.t('musicUi.errors.generic'));
}

function ownerUserId() {
  return useAuthStore.getState().user?.id ?? null;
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
    externalSuppressionDepth: 0,
    wasPlayingBeforeSuppression: false,
    userPausedManually: false,
    pendingSeekSec: null,
    hydrated: false,

    setQueue(queue) {
      set({ queue: queue.slice() });
    },

    enqueueTracks(extraTracks) {
      const { queue } = get();
      const ids = new Set(queue.map((t) => t.id));
      const merged = queue.slice();
      for (const tr of extraTracks ?? []) {
        if (!tr?.id || ids.has(tr.id)) continue;
        ids.add(tr.id);
        merged.push(tr);
      }
      set({ queue: merged });
    },

    patchCurrentTrack(patch) {
      const { currentTrack } = get();
      if (!currentTrack) return;
      set({ currentTrack: { ...currentTrack, ...patch } });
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
      const max = get().duration || (Number.isFinite(audio?.duration) ? audio.duration : 0);
      const clamped = max > 0 ? Math.min(next, max) : next;
      set({ currentTime: clamped });
      if (audio?.src) audio.currentTime = clamped;
    },

    applyPendingSeek() {
      const audio = getGlobalMusicAudio();
      const pending = get().pendingSeekSec;
      if (pending == null || !audio?.src) return;
      const max = Number.isFinite(audio.duration) ? audio.duration : get().duration;
      const clamped = max > 0 ? Math.min(pending, max) : pending;
      audio.currentTime = clamped;
      set({ pendingSeekSec: null, currentTime: clamped, duration: max > 0 ? max : get().duration });
    },

    async hydrateLastTrack() {
      if (get().hydrated) return;
      const { lastTrackExternalId, lastPositionSec, lastOwnerUserId } = readMusicPlayerPrefs();
      set({ hydrated: true });
      const uid = ownerUserId();
      if (!lastTrackExternalId || (lastOwnerUserId && uid && lastOwnerUserId !== uid)) {
        return;
      }
      try {
        const raw = await musicApi.getTrack(lastTrackExternalId);
        const track = mapApiTrackToUi(raw);
        set({
          currentTrack: track,
          duration: track.durationSec || 0,
          currentTime: 0,
          pendingSeekSec: Math.max(0, Number(lastPositionSec) || 0),
          playbackStatus: 'idle',
          isPlaying: false,
        });
      } catch {
        clearMusicLastTrackPrefs();
      }
    },

    acquireExternalSuppression() {
      const { externalSuppressionDepth, isPlaying } = get();
      if (externalSuppressionDepth === 0) {
        set({ wasPlayingBeforeSuppression: isPlaying && !get().userPausedManually });
      }
      set({ externalSuppressionDepth: externalSuppressionDepth + 1 });
      const audio = getGlobalMusicAudio();
      audio?.pause();
      set({ isPlaying: false, playbackStatus: 'paused' });
      syncMusicMediaSession(get().currentTrack, false);
    },

    releaseExternalSuppression() {
      const depth = Math.max(0, get().externalSuppressionDepth - 1);
      set({ externalSuppressionDepth: depth });
      if (depth > 0) return;
      const { wasPlayingBeforeSuppression, userPausedManually, currentTrack } = get();
      if (wasPlayingBeforeSuppression && !userPausedManually && currentTrack) {
        void get().togglePlay();
      }
      set({ wasPlayingBeforeSuppression: false });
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
      clearMusicStreamCache();
      // stopAndClear runs on logout / account switch / session cleared:
      // drop every per-user music cache so accounts never share data.
      clearMusicApiInFlight();
      clearMusicLibraryInFlight();
      resetMusicHistoryUserState();
      mediaSoundForceReset();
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
        externalSuppressionDepth: 0,
        wasPlayingBeforeSuppression: false,
        userPausedManually: false,
        pendingSeekSec: null,
      });
      syncMusicMediaSession(null, false);
    },

    dismissPlayer() {
      playbackAbort?.abort();
      playGeneration += 1;
      const audio = getGlobalMusicAudio();
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      clearMusicStreamCache();
      clearMusicLastTrackPrefs();
      set({
        currentTrack: null,
        queue: [],
        currentIndex: -1,
        isPlaying: false,
        currentTime: 0,
        playbackStatus: 'idle',
        playbackError: null,
        musicPageFullscreen: false,
        userPausedManually: false,
        pendingSeekSec: null,
      });
      syncMusicMediaSession(null, false);
    },

    async playTrack(track, queue, opts = {}) {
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

      const startSec = Math.max(0, Number(opts.startSec) || 0);

      set({
        queue: nextQueue,
        currentIndex: index,
        currentTrack: track,
        shuffleOrder,
        playbackStatus: 'loading',
        playbackError: null,
        duration: track.durationSec || 0,
        userPausedManually: false,
        pendingSeekSec: null,
      });

      try {
        const cdnUrl = await resolveMusicStreamUrl(track.externalId, {
          signal: controller.signal,
          forceRefresh: Boolean(opts.forceRefresh),
        });
        if (generation !== playGeneration) return;

        const audio = getGlobalMusicAudio();
        if (!audio) return;
        audio.pause();
        audio.src = cdnUrl;
        audio.volume = get().isMuted ? 0 : get().volume / 100;

        await new Promise((resolve, reject) => {
          const onMeta = () => {
            audio.removeEventListener('loadedmetadata', onMeta);
            audio.removeEventListener('error', onErr);
            resolve();
          };
          const onErr = () => {
            audio.removeEventListener('loadedmetadata', onMeta);
            audio.removeEventListener('error', onErr);
            reject(new Error('MUSIC_METADATA_ERROR'));
          };
          audio.addEventListener('loadedmetadata', onMeta);
          audio.addEventListener('error', onErr);
          audio.load();
        });

        if (generation !== playGeneration) return;

        const max = Number.isFinite(audio.duration) ? audio.duration : track.durationSec;
        const seekTo = max > 0 ? Math.min(startSec, max) : startSec;
        audio.currentTime = seekTo;
        set({ currentTime: seekTo, duration: max > 0 ? max : get().duration });

        await audio.play();

        const uid = ownerUserId();
        writeMusicPlayerPrefs({
          lastTrackExternalId: track.externalId,
          lastPositionSec: Math.floor(seekTo),
          ...(uid ? { lastOwnerUserId: String(uid) } : {}),
        });

        set({
          isPlaying: true,
          playbackStatus: 'playing',
        });
        syncMusicMediaSession(track, true);
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
        toastMusicError(err);
        set({
          isPlaying: false,
          playbackStatus: 'error',
          playbackError: getApiErrorCode(err) || 'error',
        });
      }
    },

    async togglePlay() {
      const { currentTrack, playbackStatus, externalSuppressionDepth } = get();
      if (!currentTrack) return;
      if (externalSuppressionDepth > 0) return;
      const audio = getGlobalMusicAudio();
      if (!audio) return;

      if (playbackStatus === 'loading') return;

      if (!audio.src || playbackStatus === 'error') {
        await get().playTrack(currentTrack, get().queue);
        return;
      }

      if (get().isPlaying) {
        audio.pause();
        set({ isPlaying: false, playbackStatus: 'paused', userPausedManually: true });
        syncMusicMediaSession(currentTrack, false);
        return;
      }

      set({ userPausedManually: false });

      try {
        await audio.play();
        set({ isPlaying: true, playbackStatus: 'playing' });
        syncMusicMediaSession(currentTrack, true);
      } catch {
        const refreshed = await refreshMusicStreamUrlAfterError(
          currentTrack.externalId,
          playbackAbort?.signal,
        );
        if (refreshed) {
          audio.src = refreshed;
          try {
            await audio.play();
            set({ isPlaying: true, playbackStatus: 'playing' });
            syncMusicMediaSession(currentTrack, true);
            return;
          } catch {
            /* fall through */
          }
        }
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

    async handlePlaybackError() {
      const { currentTrack } = get();
      if (!currentTrack) {
        set({ isPlaying: false, playbackStatus: 'error' });
        return;
      }
      const refreshed = await refreshMusicStreamUrlAfterError(
        currentTrack.externalId,
        playbackAbort?.signal,
      );
      if (!refreshed) {
        toast.error(i18n.t('musicUi.errors.playbackFailed'));
        set({ isPlaying: false, playbackStatus: 'error' });
        return;
      }
      const audio = getGlobalMusicAudio();
      if (!audio) return;
      const pos = audio.currentTime || get().currentTime;
      audio.src = refreshed;
      audio.currentTime = pos;
      try {
        await audio.play();
        set({ isPlaying: true, playbackStatus: 'playing' });
      } catch {
        toast.error(i18n.t('musicUi.errors.playbackFailed'));
        set({ isPlaying: false, playbackStatus: 'error' });
      }
    },

    tickFromAudio() {
      const audio = getGlobalMusicAudio();
      if (!audio || !get().currentTrack) return;
      const t = audio.currentTime || 0;
      const d = Number.isFinite(audio.duration) ? audio.duration : get().duration;
      set({ currentTime: t, duration: d > 0 ? d : get().duration });
      // Only while the *current* track is actually playing: during a track switch
      // (`playbackStatus: 'loading'`) the element still plays the previous track, and its
      // position must not be saved / recorded as history for the new one.
      if (get().isPlaying && get().playbackStatus === 'playing') {
        const max = d > 0 ? d : t;
        writeMusicPlayerPrefs({
          lastTrackExternalId: get().currentTrack.externalId,
          lastPositionSec: Math.floor(Math.min(t, max)),
          ...(ownerUserId() ? { lastOwnerUserId: String(ownerUserId()) } : {}),
        });
        void maybeRecordMusicPlayHistory({
          externalId: get().currentTrack.externalId,
          generation: playGeneration,
          currentTimeSec: t,
          isPlaying: true,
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
  const onLoadedMetadata = () => {
    useMusicPlayerStore.getState().applyPendingSeek();
    useMusicPlayerStore.getState().tickFromAudio();
  };
  const onEnded = () => useMusicPlayerStore.getState().onTrackEnded();
  const onPlay = () => {
    if (useMusicPlayerStore.getState().externalSuppressionDepth > 0) {
      audio.pause();
      return;
    }
    useMusicPlayerStore.setState({ isPlaying: true, playbackStatus: 'playing' });
    syncMusicMediaSession(useMusicPlayerStore.getState().currentTrack, true);
  };
  const onPause = () => {
    useMusicPlayerStore.setState({ isPlaying: false, playbackStatus: 'paused' });
    syncMusicMediaSession(useMusicPlayerStore.getState().currentTrack, false);
  };
  const onError = () => {
    void useMusicPlayerStore.getState().handlePlaybackError();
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