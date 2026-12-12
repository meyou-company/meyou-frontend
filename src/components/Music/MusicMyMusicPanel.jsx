import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MUSIC_SEARCH_DEBOUNCE_MS } from '../../config/musicCatalog';
import MusicEmptyState from './MusicEmptyState';
import MusicSectionBlock from './MusicSectionBlock';
import { LuChevronDown, LuPlay, LuTrash2 } from 'react-icons/lu';

export default function MusicMyMusicPanel({
  library,
  sectionProps,
  onPlayAll,
}) {
  const { t } = useTranslation();
  // `library` is a new object on every parent render (player ticks re-render <Music />),
  // so effects must depend on the stable callbacks / primitive params only.
  const { loadLibrary, loadHistory, sort, libraryQuery } = library;
  const [debouncedQuery, setDebouncedQuery] = useState(() => libraryQuery.trim());

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(libraryQuery.trim());
    }, MUSIC_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [libraryQuery]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    void loadLibrary({ sort, q: debouncedQuery, offset: 0 });
  }, [loadLibrary, sort, debouncedQuery]);

  const sortControl = (
    <div className="musicLibrary__toolbar">
      <span className="musicLibrary__count">
        {t('musicUi.library.count', { count: library.libraryTotal || library.summary.total })}
      </span>
      <label className="musicLibrary__sort">
        <span className="musicLibrary__sortLabel">{t('musicUi.library.sort')}</span>
        <select
          value={library.sort}
          onChange={(e) => library.setSort(e.target.value)}
          aria-label={t('musicUi.library.sort')}
        >
          <option value="addedAt">{t('musicUi.library.sortAdded')}</option>
          <option value="title">{t('musicUi.library.sortTitle')}</option>
          <option value="artist">{t('musicUi.library.sortArtist')}</option>
        </select>
        <LuChevronDown aria-hidden="true" />
      </label>
      <input
        type="search"
        className="musicLibrary__search"
        value={library.libraryQuery}
        onChange={(e) => library.setLibraryQuery(e.target.value)}
        placeholder={t('musicUi.library.searchPlaceholder')}
        aria-label={t('musicUi.library.searchPlaceholder')}
      />
      {library.libraryItems.length > 0 ? (
        <button type="button" className="musicLibrary__playAll" onClick={() => onPlayAll?.(library.libraryItems)}>
          <LuPlay aria-hidden="true" />
          {t('musicUi.library.playAll')}
        </button>
      ) : null}
    </div>
  );

  return (
    <div className="musicLibrary">
      {sortControl}
      {library.loading && !library.libraryItems.length ? (
        <div className="musicState musicState--loading" role="status">
          {t('musicUi.loading')}
        </div>
      ) : null}
      <MusicSectionBlock sectionId="library" tracks={library.libraryItems} {...sectionProps} />
      {library.libraryItems.length > 0 &&
      library.libraryItems.length < (library.libraryTotal || 0) ? (
        <button
          type="button"
          className="music__loadMore"
          onClick={() => void library.loadMoreLibrary()}
        >
          {t('musicUi.loadMore')}
        </button>
      ) : null}
      {!library.libraryItems.length && !library.loading ? <MusicEmptyState variant="library" /> : null}
      <header className="musicLibrary__historyHead">
        <h2 className="musicSection__title">{t('musicUi.sections.recent')}</h2>
        {library.historyItems.length ? (
          <button type="button" className="musicLibrary__clearHistory" onClick={() => void library.clearHistory()}>
            <LuTrash2 aria-hidden="true" />
            {t('musicUi.history.clear')}
          </button>
        ) : null}
      </header>
      <MusicSectionBlock sectionId="recent" tracks={library.historyItems} {...sectionProps} hideHeading />
    </div>
  );
}
