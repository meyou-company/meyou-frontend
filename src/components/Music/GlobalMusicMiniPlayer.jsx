import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useMusicPlayerStore } from '../../zustand/useMusicPlayerStore';
import { useMusicFavoriteToggle } from '../../hooks/useMusicFavoriteToggle';
import MusicPlayerBar from './MusicPlayerBar';
// Player bar styles live in Music.scss; import them here so the mini-player is styled
// on every page, not only after the /music chunk happened to load.
import './Music.scss';
import './GlobalMusicMiniPlayer.scss';

export default function GlobalMusicMiniPlayer({ pathname }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const currentTrack = useMusicPlayerStore((s) => s.currentTrack);
  const isPlaying = useMusicPlayerStore((s) => s.isPlaying);
  const currentTime = useMusicPlayerStore((s) => s.currentTime);
  const volume = useMusicPlayerStore((s) => s.volume);
  const isMuted = useMusicPlayerStore((s) => s.isMuted);
  const shuffle = useMusicPlayerStore((s) => s.shuffle);
  const repeatMode = useMusicPlayerStore((s) => s.repeatMode);
  const togglePlay = useMusicPlayerStore((s) => s.togglePlay);
  const playNext = useMusicPlayerStore((s) => s.playNext);
  const playPrev = useMusicPlayerStore((s) => s.playPrev);
  const toggleShuffle = useMusicPlayerStore((s) => s.toggleShuffle);
  const cycleRepeatMode = useMusicPlayerStore((s) => s.cycleRepeatMode);
  const setVolume = useMusicPlayerStore((s) => s.setVolume);
  const toggleMute = useMusicPlayerStore((s) => s.toggleMute);
  const seek = useMusicPlayerStore((s) => s.seek);
  const dismissPlayer = useMusicPlayerStore((s) => s.dismissPlayer);
  const toggleLike = useMusicFavoriteToggle();

  const onMusicRoute = pathname === '/music' || pathname.startsWith('/music/');
  const visible = Boolean(currentTrack) && !onMusicRoute;

  const repeatOn = repeatMode !== 'off';

  const layout = useMemo(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) return 'mobile';
    return 'desktop';
  }, []);

  const onMessagesRoute =
    pathname === '/messages' || (pathname.startsWith('/messages/') && pathname.length > '/messages'.length);

  useEffect(() => {
    if (typeof window === 'undefined' || layout !== 'mobile') return undefined;
    const root = document.documentElement;
    const syncKeyboardInset = () => {
      const viewport = window.visualViewport;
      if (!viewport) {
        root.style.setProperty('--music-keyboard', '0px');
        return;
      }
      const keyboard = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      root.style.setProperty('--music-keyboard', `${keyboard}px`);
    };
    syncKeyboardInset();
    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', syncKeyboardInset);
    viewport?.addEventListener('scroll', syncKeyboardInset);
    return () => {
      viewport?.removeEventListener('resize', syncKeyboardInset);
      viewport?.removeEventListener('scroll', syncKeyboardInset);
      root.style.removeProperty('--music-keyboard');
    };
  }, [layout]);

  if (!visible) return null;

  return (
    <div
      className={`globalMusicMini globalMusicMini--${layout}${onMessagesRoute ? ' globalMusicMini--messenger' : ''}`}
      role="region"
      aria-label={t('musicUi.player.globalAria')}
    >
      <MusicPlayerBar
        track={currentTrack}
        isPlaying={isPlaying}
        progressSec={currentTime}
        shuffleOn={shuffle}
        repeatOn={repeatOn}
        repeatMode={repeatMode}
        volume={volume}
        isMuted={isMuted}
        isLiked={currentTrack.isLiked}
        layout={layout}
        onTogglePlay={() => void togglePlay()}
        onPrev={() => void playPrev()}
        onNext={() => void playNext()}
        onToggleShuffle={toggleShuffle}
        onToggleRepeat={cycleRepeatMode}
        onVolumeChange={setVolume}
        onToggleMute={toggleMute}
        onSeek={seek}
        onToggleLike={(track) => void toggleLike(track)}
        onClose={dismissPlayer}
        onExpand={() => navigate('/music')}
      />
    </div>
  );
}