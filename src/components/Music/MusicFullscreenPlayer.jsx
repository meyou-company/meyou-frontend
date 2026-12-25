import { useTranslation } from 'react-i18next';
import { formatTrackDuration } from './musicUtils';
import MusicTrackCover from './MusicTrackCover';
import { MusicIconCollapse, MusicIconHeart } from './MusicIcons';
import { useEscapeClose } from '../../hooks/useEscapeClose';

export default function MusicFullscreenPlayer({
  track,
  isPlaying,
  progressSec,
  shuffleOn,
  repeatOn,
  repeatMode = 'off',
  isLiked,
  onTogglePlay,
  onPrev,
  onNext,
  onToggleShuffle,
  onToggleRepeat,
  onSeek,
  onToggleLike,
  onOpenMenu,
  onCollapse,
}) {
  const { t } = useTranslation();

  useEscapeClose(Boolean(track), onCollapse);

  if (!track) return null;

  const total = track.durationSec || 1;
  const pct = Math.min(100, Math.max(0, (progressSec / total) * 100));

  return (
    <div className="musicPlayerFs" role="dialog" aria-modal="true" aria-label={t('musicUi.player.fullscreen')}>
      <header className="musicPlayerFs__head">
        <button type="button" className="musicPlayerFs__collapse" onClick={onCollapse} aria-label={t('musicUi.player.collapse')}>
          <MusicIconCollapse />
        </button>
        <button
          type="button"
          className="musicPlayerFs__menu"
          onClick={(e) => onOpenMenu?.(e, track)}
          aria-label={t('musicUi.menu.open')}
        >
          ⋯
        </button>
      </header>

      <div className="musicPlayerFs__body">
        <MusicTrackCover track={track} className="musicPlayerFs__cover" aria-hidden="true" />
        <h2 className="musicPlayerFs__title">{track.title}</h2>
        <p className="musicPlayerFs__artist">{track.artist}</p>
        <button
          type="button"
          className={`musicPlayerFs__like${isLiked ? ' is-on' : ''}`}
          onClick={() => onToggleLike?.(track)}
          aria-label={isLiked ? t('musicUi.unlike') : t('musicUi.like')}
        >
          <MusicIconHeart filled={isLiked} />
        </button>

        <div className="musicPlayerFs__timeline">
          <span className="musicPlayerFs__time">{formatTrackDuration(progressSec)}</span>
          <input
            type="range"
            className="musicRange musicPlayerFs__progress"
            min={0}
            max={total}
            step={1}
            value={Math.min(progressSec, total)}
            onChange={(e) => onSeek?.(Number(e.target.value))}
            aria-label={t('musicUi.player.progress')}
            style={{ '--music-range-pct': `${pct}%` }}
          />
          <span className="musicPlayerFs__time">{formatTrackDuration(total)}</span>
        </div>

        <div className="musicPlayerFs__controls">
          <button type="button" className={`musicPlayerFs__toggler${shuffleOn ? ' is-on' : ''}`} onClick={onToggleShuffle} aria-label={t('musicUi.player.shuffle')}>⇄</button>
          <button type="button" className="musicPlayerFs__nav" onClick={onPrev} aria-label={t('musicUi.player.prev')}>‹‹</button>
          <button type="button" className="musicPlayerFs__play" onClick={onTogglePlay} aria-label={isPlaying ? t('musicUi.player.pause') : t('musicUi.player.play')}>
            {isPlaying ? '❚❚' : '▶'}
          </button>
          <button type="button" className="musicPlayerFs__nav" onClick={onNext} aria-label={t('musicUi.player.next')}>››</button>
          <button type="button" className={`musicPlayerFs__toggler${repeatOn ? ' is-on' : ''}${repeatMode === 'one' ? ' is-one' : ''}`} onClick={onToggleRepeat} aria-label={t(`musicUi.player.repeat${repeatMode === 'one' ? 'One' : repeatMode === 'all' ? 'All' : 'Off'}`)}>
            {repeatMode === 'one' ? '①' : '↻'}
          </button>
        </div>
      </div>
    </div>
  );
}