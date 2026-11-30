import { useTranslation } from 'react-i18next';
import profileIcons from '../../constants/profileIcons';
import { formatTrackDuration } from './musicUtils';

export default function MusicTrackRow({
  track,
  onPlay,
  onToggleLike,
  onToggleLibrary,
  onOpenMenu,
  isActive,
  isPlaying,
}) {
  const { t } = useTranslation();

  return (
    <article className={`musicTrack${isActive ? ' musicTrack--active' : ''}`}>
      <button
        type="button"
        className="musicTrack__play"
        onClick={() => onPlay?.(track)}
        aria-label={isPlaying ? t('musicUi.player.pause') : t('musicUi.player.play')}
      >
        <span className="musicTrack__playIcon" aria-hidden="true">
          {isPlaying ? '❚❚' : '▶'}
        </span>
      </button>

      <div
        className="musicTrack__cover"
        style={{ background: track.coverGradient }}
        aria-hidden="true"
      />

      <button type="button" className="musicTrack__main" onClick={() => onPlay?.(track)}>
        <span className="musicTrack__title">{track.title}</span>
        <span className="musicTrack__artist">{track.artist}</span>
      </button>

      <span className="musicTrack__duration">{formatTrackDuration(track.durationSec)}</span>

      <div className="musicTrack__actions">
      <button
        type="button"
        className={`musicTrack__iconBtn${track.isLiked ? ' is-on' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          onToggleLike?.(track);
        }}
        aria-label={track.isLiked ? t('musicUi.unlike') : t('musicUi.like')}
      >
        <img src={profileIcons.heartBlack} alt="" />
      </button>
      <button
        type="button"
        className={`musicTrack__iconBtn${track.inLibrary ? ' is-on' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          onToggleLibrary?.(track);
        }}
        aria-label={
          track.inLibrary ? t('musicUi.removeFromLibrary') : t('musicUi.addToLibrary')
        }
      >
        <img src={profileIcons.plusBlack} alt="" />
      </button>
      <button
        type="button"
        className="musicTrack__iconBtn musicTrack__menuBtn"
        onClick={(e) => onOpenMenu?.(e, track)}
        aria-label={t('musicUi.menu.open')}
        aria-haspopup="menu"
      >
        <span aria-hidden="true">⋯</span>
      </button>
      </div>
    </article>
  );
}