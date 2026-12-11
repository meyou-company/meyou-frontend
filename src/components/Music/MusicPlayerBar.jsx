import { useTranslation } from 'react-i18next';
import { formatTrackDuration } from './musicUtils';
import { MusicIconClose, MusicIconHeart, MusicIconVolume } from './MusicIcons';
import MusicTrackCover from './MusicTrackCover';

export default function MusicPlayerBar({
  track,
  isPlaying,
  progressSec,
  shuffleOn,
  repeatOn,
  repeatMode = 'off',
  volume,
  isMuted = false,
  isLiked,
  layout,
  onTogglePlay,
  onPrev,
  onNext,
  onToggleShuffle,
  onToggleRepeat,
  onVolumeChange,
  onToggleMute,
  onSeek,
  onToggleLike,
  onClose,
  onExpand,
}) {
  const { t } = useTranslation();

  if (!track) return null;

  const total = track.durationSec || 1;
  const pct = Math.min(100, Math.max(0, (progressSec / total) * 100));
  const isMobile = layout === 'mobile';

  if (isMobile) {
    return (
      <footer className="musicPlayer musicPlayer--mobile" role="region" aria-label={t('musicUi.player.aria')}>
        <input
          type="range"
          className="musicRange musicPlayer__mobileProgress"
          min={0}
          max={total}
          step={1}
          value={Math.min(progressSec, total)}
          onChange={(e) => onSeek?.(Number(e.target.value))}
          aria-label={t('musicUi.player.progress')}
          style={{ '--music-range-pct': `${pct}%` }}
        />
        <div className="musicPlayer__mobileRow">
          <button type="button" className="musicPlayer__mobileInfo" onClick={onExpand}>
            <MusicTrackCover track={track} className="musicPlayer__cover" aria-hidden="true" />
            <span className="musicPlayer__meta">
              <span className="musicPlayer__title">{track.title}</span>
              <span className="musicPlayer__artist">{track.artist}</span>
            </span>
          </button>
          <button
            type="button"
            className="musicPlayer__mobilePlay"
            onClick={onTogglePlay}
            aria-label={isPlaying ? t('musicUi.player.pause') : t('musicUi.player.play')}
          >
            {isPlaying ? '❚❚' : '▶'}
          </button>
          <button
            type="button"
            className="musicPlayer__mobileMute"
            onClick={onToggleMute}
            aria-label={isMuted ? t('musicUi.player.unmute') : t('musicUi.player.mute')}
            aria-pressed={isMuted}
          >
            <MusicIconVolume className="musicPlayer__volumeIcon" muted={isMuted} />
          </button>
          <button type="button" className="musicPlayer__mobileNext" onClick={onNext} aria-label={t('musicUi.player.next')}>
            ››
          </button>
          <button
            type="button"
            className="musicPlayer__close musicPlayer__mobileClose"
            onClick={onClose}
            aria-label={t('musicUi.player.close')}
            title={t('musicUi.player.close')}
          >
            <MusicIconClose />
          </button>
        </div>
      </footer>
    );
  }

  return (
    <footer className="musicPlayer musicPlayer--desktop" role="region" aria-label={t('musicUi.player.aria')}>
      <div className="musicPlayer__inner">
        <PlayerLeft t={t} track={track} isLiked={isLiked} onToggleLike={onToggleLike} />
        <PlayerCenter
          t={t}
          isPlaying={isPlaying}
          shuffleOn={shuffleOn}
          repeatOn={repeatOn}
          repeatMode={repeatMode}
          progressSec={progressSec}
          total={total}
          pct={pct}
          onToggleShuffle={onToggleShuffle}
          onToggleRepeat={onToggleRepeat}
          onPrev={onPrev}
          onNext={onNext}
          onTogglePlay={onTogglePlay}
          onSeek={onSeek}
        />
        <PlayerRight
          t={t}
          volume={volume}
          isMuted={isMuted}
          onVolumeChange={onVolumeChange}
          onToggleMute={onToggleMute}
          onClose={onClose}
        />
      </div>
    </footer>
  );
}

function PlayerLeft({ t, track, isLiked, onToggleLike }) {
  return (
    <div className="musicPlayer__left">
      <MusicTrackCover track={track} className="musicPlayer__cover" aria-hidden="true" />
      <div className="musicPlayer__meta">
        <span className="musicPlayer__title">{track.title}</span>
        <span className="musicPlayer__artist">{track.artist}</span>
      </div>
      <button
        type="button"
        className={`musicPlayer__like${isLiked ? ' is-on' : ''}`}
        onClick={() => onToggleLike?.(track)}
        aria-label={isLiked ? t('musicUi.unlike') : t('musicUi.like')}
      >
        <MusicIconHeart filled={isLiked} />
      </button>
    </div>
  );
}

function PlayerCenter(props) {
  const {
    t, isPlaying, shuffleOn, repeatOn, repeatMode = 'off', progressSec, total, pct,
    onToggleShuffle, onToggleRepeat, onPrev, onNext, onTogglePlay, onSeek,
  } = props;
  return (
    <div className="musicPlayer__center">
      <div className="musicPlayer__controls">
        <button type="button" className={`musicPlayer__toggler${shuffleOn ? ' is-on' : ''}`} onClick={onToggleShuffle} aria-label={t('musicUi.player.shuffle')}>⇄</button>
        <button type="button" className="musicPlayer__nav" onClick={onPrev} aria-label={t('musicUi.player.prev')}>‹‹</button>
        <button type="button" className="musicPlayer__play" onClick={onTogglePlay} aria-label={isPlaying ? t('musicUi.player.pause') : t('musicUi.player.play')}>
          {isPlaying ? '❚❚' : '▶'}
        </button>
        <button type="button" className="musicPlayer__nav" onClick={onNext} aria-label={t('musicUi.player.next')}>››</button>
        <button type="button" className={`musicPlayer__toggler${repeatOn ? ' is-on' : ''}${repeatMode === 'one' ? ' is-one' : ''}`} onClick={onToggleRepeat} aria-label={t(`musicUi.player.repeat${repeatMode === 'one' ? 'One' : repeatMode === 'all' ? 'All' : 'Off'}`)}>
          {repeatMode === 'one' ? '①' : '↻'}
        </button>
      </div>
      <div className="musicPlayer__timeline">
        <span className="musicPlayer__time">{formatTrackDuration(progressSec)}</span>
        <input
          type="range"
          className="musicRange musicPlayer__progress"
          min={0}
          max={total}
          step={1}
          value={Math.min(progressSec, total)}
          onChange={(e) => onSeek?.(Number(e.target.value))}
          aria-label={t('musicUi.player.progress')}
          style={{ '--music-range-pct': `${pct}%` }}
        />
        <span className="musicPlayer__time">{formatTrackDuration(total)}</span>
      </div>
    </div>
  );
}

function PlayerRight({ t, volume, isMuted, onVolumeChange, onToggleMute, onClose }) {
  return (
    <div className="musicPlayer__right">
      <button
        type="button"
        className="musicPlayer__muteBtn"
        onClick={onToggleMute}
        aria-label={isMuted ? t('musicUi.player.unmute') : t('musicUi.player.mute')}
        aria-pressed={isMuted}
      >
        <MusicIconVolume className="musicPlayer__volumeIcon" muted={isMuted} />
      </button>
      <input
        type="range"
        className="musicRange musicPlayer__volume"
        min={0}
        max={100}
        value={volume}
        onChange={(e) => onVolumeChange?.(Number(e.target.value))}
        aria-label={t('musicUi.player.volume')}
        style={{ '--music-range-pct': `${volume}%` }}
      />
      <button type="button" className="musicPlayer__close" onClick={onClose} aria-label={t('musicUi.player.close')}>
        <MusicIconClose />
      </button>
    </div>
  );
}
