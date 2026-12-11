import { useTranslation } from 'react-i18next';
import { formatTrackDuration } from './musicUtils';
import { MusicIconHeart, MusicIconPause, MusicIconPlay, MusicIconPlus } from './MusicIcons';
import MusicTrackCover from './MusicTrackCover';
import { LuEllipsis } from 'react-icons/lu';

export default function MusicTrackRow({
  track,
  compact,
  onPlay,
  onTogglePlay,
  onToggleLike,
  onToggleLibrary,
  onOpenMenu,
  isActive,
  isPlaying,
}) {
  const { t } = useTranslation();

  const handleCoverClick = () => {
    if (isActive) {
      onTogglePlay?.();
      return;
    }
    onPlay?.(track);
  };

  const showCoverPlay = compact;

  return (
    <article className={`musicTrack${isActive ? ' musicTrack--active' : ''}${compact ? ' musicTrack--compact' : ''}`}>
      {!compact ? (
        <button
          type="button"
          className="musicTrack__play"
          onClick={handleCoverClick}
          aria-label={isPlaying ? t('musicUi.player.pause') : t('musicUi.player.play')}
        >
          <span className="musicTrack__playIcon" aria-hidden="true">
            {isPlaying ? <MusicIconPause /> : <MusicIconPlay />}
          </span>
        </button>
      ) : null}

      <div className="musicTrack__coverWrap">
        <MusicTrackCover
          track={track}
          as="button"
          type="button"
          className="musicTrack__coverBtn"
          onClick={handleCoverClick}
          aria-label={
            isActive
              ? isPlaying
                ? t('musicUi.player.pause')
                : t('musicUi.player.play')
              : track.title
          }
        />
        {showCoverPlay ? (
          <span className="musicTrack__coverPlay" aria-hidden="true">
            {isActive && isPlaying ? <MusicIconPause /> : <MusicIconPlay />}
          </span>
        ) : null}
      </div>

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
          <MusicIconHeart filled={track.isLiked} />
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
          <MusicIconPlus />
        </button>
        <button
          type="button"
          className="musicTrack__iconBtn musicTrack__menuBtn"
          onClick={(e) => onOpenMenu?.(e, track)}
          aria-label={t('musicUi.menu.open')}
          aria-haspopup="menu"
        >
          <LuEllipsis aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}
