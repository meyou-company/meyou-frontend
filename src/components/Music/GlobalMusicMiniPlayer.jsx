import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useMusicPlayerStore } from '../../zustand/useMusicPlayerStore';
import MusicPlayerBar from './MusicPlayerBar';
import './GlobalMusicMiniPlayer.scss';

export default function GlobalMusicMiniPlayer({ pathname }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const currentTrack = useMusicPlayerStore((s) => s.currentTrack);
  const isPlaying = useMusicPlayerStore((s) => s.isPlaying);
  const currentTime = useMusicPlayerStore((s) => s.currentTime);
  const volume = useMusicPlayerStore((s) => s.volume);
  const shuffle = useMusicPlayerStore((s) => s.shuffle);
  const repeatMode = useMusicPlayerStore((s) => s.repeatMode);
  const togglePlay = useMusicPlayerStore((s) => s.togglePlay);
  const playNext = useMusicPlayerStore((s) => s.playNext);
  const playPrev = useMusicPlayerStore((s) => s.playPrev);
  const toggleShuffle = useMusicPlayerStore((s) => s.toggleShuffle);
  const cycleRepeatMode = useMusicPlayerStore((s) => s.cycleRepeatMode);
  const setVolume = useMusicPlayerStore((s) => s.setVolume);
  const seek = useMusicPlayerStore((s) => s.seek);
  const stopAndClear = useMusicPlayerStore((s) => s.stopAndClear);

  const onMusicRoute = pathname === '/music' || pathname.startsWith('/music/');
  const visible = Boolean(currentTrack) && !onMusicRoute;

  const repeatOn = repeatMode !== 'off';

  const layout = useMemo(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) return 'mobile';
    return 'desktop';
  }, []);

  if (!visible) return null;

  return (
    <div
      className={`globalMusicMini globalMusicMini--${layout}`}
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
        isLiked={currentTrack.isLiked}
        layout={layout}
        onTogglePlay={() => void togglePlay()}
        onPrev={() => void playPrev()}
        onNext={() => void playNext()}
        onToggleShuffle={toggleShuffle}
        onToggleRepeat={cycleRepeatMode}
        onVolumeChange={setVolume}
        onSeek={seek}
        onToggleLike={() => {}}
        onClose={stopAndClear}
        onExpand={() => navigate('/music')}
      />
    </div>
  );
}