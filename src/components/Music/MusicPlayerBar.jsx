import { useTranslation } from 'react-i18next';
import { formatTrackDuration } from './musicUtils';

export default function MusicPlayerBar({
  track,
  isPlaying,
  progressSec,
  shuffleOn,
  repeatOn,
  volume,
  onTogglePlay,
  onPrev,
  onNext,
  onToggleShuffle,
  onToggleRepeat,
  onVolumeChange,
  onSeek,
  onClose,
  showVolume,
}) {
  const { t } = useTranslation();

  if (!track) return null;

  const total = track.durationSec || 1;
  const pct = Math.min(100, Math.max(0, (progressSec / total) * 100));

  return (
    <footer className="musicPlayer" role="region" aria-label={t('musicUi.player.aria')}>
      <div className="musicPlayer__inner">
        <div className="musicPlayer__track">
          <span className="musicPlayer__cover" style={{ background: track.coverGradient }} aria-hidden="true" />
          <div className="musicPlayer__meta">
            <span className="musicPlayer__title">{track.title}</span>
            <span className="musicPlayer__artist">{track.artist}</span>
          </div>
          <button
            type="button"
            className="musicPlayer__close"
            onClick={onClose}
            aria-label={t('musicUi.player.close')}
          >
            ×
          </button>
        </div>

        <div className="musicPlayer__controls">
          <button
            type="button"
            className={`musicPlayer__toggler${shuffleOn ? ' is-on' : ''}`}
            onClick={onToggleShuffle}
            aria-label={t('musicUi.player.shuffle')}
          >
            ⇄
          </button>
          <button type="button" className="musicPlayer__nav" onClick={onPrev} aria-label={t('musicUi.player.prev')}>
            ‹‹
          </button>
          <button
            type="button"
            className="musicPlayer__play"
            onClick={onTogglePlay}
            aria-label={isPlaying ? t('musicUi.player.pause') : t('musicUi.player.play')}
          >
            {isPlaying ? '❚❚' : '▶'}
          </button>
          <button type="button" className="musicPlayer__nav" onClick={onNext} aria-label={t('musicUi.player.next')}>
            ››
          </button>
          <button
            type="button"
            className={`musicPlayer__toggler${repeatOn ? ' is-on' : ''}`}
            onClick={onToggleRepeat}
            aria-label={t('musicUi.player.repeat')}
          >
            ↻
          </button>
        </div>

        <div className="musicPlayer__timeline">
          <span className="musicPlayer__time">{formatTrackDuration(progressSec)}</span>
          <input
            type="range"
            className="musicPlayer__progress"
            min={0}
            max={total}
            step={1}
            value={Math.min(progressSec, total)}
            onChange={(e) => onSeek?.(Number(e.target.value))}
            aria-label={t('musicUi.player.progress')}
            style={{ '--music-progress': `${pct}%` }}
          />
          <span className="musicPlayer__time">{formatTrackDuration(total)}</span>
        </div>

        {showVolume ? (
          <label className="musicPlayer__volume">
            <span className="musicPlayer__volumeLabel">{t('musicUi.player.volume')}</span>
            <input
              type="range"
              min={0}
              max={100}
              value={volume}
              onChange={(e) => onVolumeChange?.(Number(e.target.value))}
              aria-label={t('musicUi.player.volume')}
            />
          </label>
        ) : null}
      </div>
    </footer>
  );
}