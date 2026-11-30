import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { initMusicPlayerEngine, useMusicPlayerStore } from '../zustand/useMusicPlayerStore';
import { useCallsStore } from '../zustand/useCallsStore';
import { useAuthStore } from '../zustand/useAuthStore';
import {
  MEDIA_SOUND_PRIORITY,
  mediaSoundAcquire,
  mediaSoundRelease,
} from '../music/mediaSoundCoordinator';
import GlobalMusicMiniPlayer from '../components/Music/GlobalMusicMiniPlayer';

const CALL_PHASES = new Set(['outgoing', 'incoming', 'connecting', 'active']);
const CALL_SOUND_ID = 'call-active';
const LIVE_ROUTE_SOUND_ID = 'live-route';

export default function GlobalMusicProvider() {
  const location = useLocation();
  const userId = useAuthStore((s) => s.user?.id);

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
    if (!userId) return;
    void useMusicPlayerStore.getState().hydrateLastTrack();
  }, [userId]);

  return <GlobalMusicMiniPlayer pathname={location.pathname} />;
}