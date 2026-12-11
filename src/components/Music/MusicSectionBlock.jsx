import { useTranslation } from 'react-i18next';
import MusicTrackRow from './MusicTrackRow';

export default function MusicSectionBlock({
  sectionId,
  tracks,
  onPlay,
  onTogglePlay,
  onToggleLike,
  onToggleLibrary,
  onOpenMenu,
  currentTrackId,
  isPlaying,
  compact = false,
  hideHeading = false,
}) {
  const { t } = useTranslation();

  if (!tracks?.length) return null;

  return (
    <section className="musicSection" aria-labelledby={`music-section-${sectionId}`}>
      <header className={`musicSection__head${hideHeading ? ' musicSection__head--hidden' : ''}`}>
        <h2 className="musicSection__title" id={`music-section-${sectionId}`}>
          {t(`musicUi.sections.${sectionId}`)}
        </h2>
      </header>
      <ul className="musicSection__list">
        {tracks.map((track) => (
          <li key={`${sectionId}-${track.id}`}>
            <MusicTrackRow
              track={track}
              compact={compact}
              onPlay={onPlay}
              onTogglePlay={onTogglePlay}
              onToggleLike={onToggleLike}
              onToggleLibrary={onToggleLibrary}
              onOpenMenu={onOpenMenu}
              isActive={currentTrackId === track.id}
              isPlaying={isPlaying && currentTrackId === track.id}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
