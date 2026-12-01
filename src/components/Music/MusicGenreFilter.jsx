import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MusicIconChevronDown } from './MusicIcons';
import { musicGenreKey, splitMusicGenres } from './musicGenreModel';

/**
 * Compact genre filter: "All" + primary genres, the rest expands in place.
 * Purely presentational — expanding/collapsing never triggers requests; selecting a
 * genre calls `onSelect(genre.id)` with the original API value ('' = all genres).
 */
export default function MusicGenreFilter({ genres, selectedGenre, onSelect }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const regionId = useId();

  const { primary, extra } = useMemo(() => splitMusicGenres(genres), [genres]);
  // A genre picked from the expanded list stays visible in the row after collapsing.
  const pinnedExtra = useMemo(
    () => (expanded ? null : (extra.find((genre) => genre.id === selectedGenre) ?? null)),
    [expanded, extra, selectedGenre],
  );

  const label = (genre) =>
    t(`musicUi.genres.${musicGenreKey(genre.id)}`, { defaultValue: genre.name || genre.id });

  const renderChip = (genre) => {
    const active = selectedGenre === genre.id;
    return (
      <li key={genre.id}>
        <button
          type="button"
          className={`musicGenres__chip${active ? ' is-active' : ''}`}
          aria-pressed={active}
          onClick={() => onSelect(active ? '' : genre.id)}
        >
          {label(genre)}
        </button>
      </li>
    );
  };

  const allActive = !selectedGenre;

  return (
    <div className="musicGenres">
      <div className="musicGenres__head">
        <h2 className="musicGenres__title">{t('musicUi.sections.genres')}</h2>
        {extra.length > 0 ? (
          <button
            type="button"
            className={`musicGenres__toggle${expanded ? ' is-expanded' : ''}`}
            aria-expanded={expanded}
            aria-controls={regionId}
            onClick={() => setExpanded((v) => !v)}
          >
            <span>{expanded ? t('musicUi.genreFilter.showLess') : t('musicUi.genreFilter.showAll')}</span>
            <MusicIconChevronDown className="musicGenres__toggleIcon" />
          </button>
        ) : null}
      </div>

      <ul className="musicGenres__list">
        <li>
          <button
            type="button"
            className={`musicGenres__chip${allActive ? ' is-active' : ''}`}
            aria-pressed={allActive}
            onClick={() => onSelect('')}
          >
            {t('musicUi.genreFilter.all')}
          </button>
        </li>
        {primary.map(renderChip)}
        {pinnedExtra ? renderChip(pinnedExtra) : null}
      </ul>

      {extra.length > 0 ? (
        <div
          id={regionId}
          className={`musicGenres__more${expanded ? ' is-open' : ''}`}
          role="region"
          aria-label={t('musicUi.genreFilter.moreLabel')}
          aria-hidden={!expanded}
          inert={!expanded}
        >
          <div className="musicGenres__moreInner">
            <ul className="musicGenres__grid">{extra.map(renderChip)}</ul>
          </div>
        </div>
      ) : null}
    </div>
  );
}
