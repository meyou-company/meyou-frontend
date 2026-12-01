import { lazy, Suspense, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { initMusicPlayerEngine, useMusicPlayerStore } from '../zustand/useMusicPlayerStore';
import { useCallsStore } from '../zustand/useCallsStore';
import { useAuthStore } from '../zustand/useAuthStore';
import {
  MEDIA_SOUND_PRIORITY,
  mediaSoundAcquire,
  mediaSoundRelease,
} from '../music/mediaSoundCoordinator';
// Lazy: the mini-player chunk carries the player styles (Music.scss), so it is only
// fetched for signed-in users who actually have a track — never on public pages.
const GlobalMusicMiniPlayer = lazy(() => import('../components/Music/GlobalMusicMiniPlayer'));

const CALL_PHASES = new Set(['outgoing', 'incoming', 'connecting', 'active']);
const CALL_SOUND_ID = 'call-active';
const LIVE_ROUTE_SOUND_ID = 'live-route';

export default function GlobalMusicProvider() {
  const location = useLocation();
  const userId = useAuthStore((s) => s.user?.id);
  const isAuthed = useAuthStore((s) => s.isAuthed);
  const isAuthLoading = useAuthStore((s) => s.isAuthLoading);
  const hasTrack = useMusicPlayerStore((s) => Boolean(s.currentTrack));

  useEffect(() => initMusicPlayerEngine(), []);

  useEffect(() => {
    return useCallsStore.subscribe((state, prev) => {
      const now = CALL_PHASES.has(state.phase);
      const before = CALL_PHASES.has(prev.phase);
      if (now && !before) {
        mediaSoundAcquire(CALL_SOUND_ID, MEDIA_SOUND_PRIORITY.call, { kind: 'call' });
      }
      if (!now && before) {
        mediaSoundRelease(CALL_SOUND_ID);
      }
    });
  }, []);

  useEffect(() => {
    if (location.pathname.startsWith('/live')) {
      mediaSoundAcquire(LIVE_ROUTE_SOUND_ID, MEDIA_SOUND_PRIORITY.live, { kind: 'live' });
      return () => mediaSoundRelease(LIVE_ROUTE_SOUND_ID);
    }
    return undefined;
  }, [location.pathname]);

  useEffect(() => {
    return useAuthStore.subscribe((state, prev) => {
      if (prev.user?.id && state.user?.id && state.user.id !== prev.user.id) {
        useMusicPlayerStore.getState().stopAndClear();
      }
      if (prev.isAuthed && !state.isAuthed) {
        useMusicPlayerStore.getState().stopAndClear();
      }
    });
  }, []);

  useEffect(() => {
    if (!userId || !isAuthed) return;
    void useMusicPlayerStore.getState().hydrateLastTrack();
  }, [userId, isAuthed]);

  // Safety net: a signed-out session must never keep a player (e.g. state restored by a
  // late response). Waits for auth bootstrap so a reload does not wipe saved prefs.
  useEffect(() => {
    if (!isAuthLoading && !isAuthed && hasTrack) {
      // Local repair only: the logout transition itself already notified other tabs.
      useMusicPlayerStore.getState().stopAndClear({ broadcast: false });
    }
  }, [isAuthLoading, isAuthed, hasTrack]);

  if (!isAuthed || !hasTrack) return null;

  return (
    <Suspense fallback={null}>
      <GlobalMusicMiniPlayer pathname={location.pathname} />
    </Suspense>
  );
}