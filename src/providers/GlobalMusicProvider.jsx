import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { initMusicPlayerEngine, useMusicPlayerStore } from '../zustand/useMusicPlayerStore';
import { useCallsStore } from '../zustand/useCallsStore';
import { useAuthStore } from '../zustand/useAuthStore';
import GlobalMusicMiniPlayer from '../components/Music/GlobalMusicMiniPlayer';

const CALL_PHASES = new Set(['outgoing', 'incoming', 'connecting', 'active']);

export default function GlobalMusicProvider() {
  const location = useLocation();
  const userId = useAuthStore((s) => s.user?.id);

  useEffect(() => initMusicPlayerEngine(), []);

  useEffect(() => {
    return useCallsStore.subscribe((state, prev) => {
      const now = CALL_PHASES.has(state.phase);
      const before = CALL_PHASES.has(prev.phase);
      if (now && !before) useMusicPlayerStore.getState().pauseForExternalMedia();
      if (!now && before) useMusicPlayerStore.getState().resumeAfterExternalMedia();
    });
  }, []);

  useEffect(() => {
    if (location.pathname.startsWith('/live')) {
      useMusicPlayerStore.getState().pauseForExternalMedia();
    }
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