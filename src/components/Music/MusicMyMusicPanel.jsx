import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import MusicEmptyState from './MusicEmptyState';
import MusicSectionBlock from './MusicSectionBlock';

export default function MusicMyMusicPanel({
  library,
  sectionProps,
  onPlayAll,
}) {
  const { t } = useTranslation();

  useEffect(() => {
    void library.loadLibrary();
    void library.loadHistory();
  }, [library]);

  useEffect(() => {
    void library.loadLibrary({ sort: library.sort, q: library.libraryQuery });
  }, [library, library.sort, library.libraryQuery]);

  const sortControl = (
    <div className="musicLibrary__toolbar">
      <span className="musicLibrary__count">
        {t('musicUi.library.count', { count: library.libraryTotal || library.summary.total })}
      </span>
      <label className="musicLibrary__sort">
        <span className="visually-hidden">{t('musicUi.library.sort')}</span>
        <select
          value={library.sort}
          onChange={(e) => library.setSort(e.target.value)}
          aria-label={t('musicUi.library.sort')}
        >
          <option value="addedAt">{t('musicUi.library.sortAdded')}</option>
          <option value="title">{t('musicUi.library.sortTitle')}</option>
          <option value="artist">{t('musicUi.library.sortArtist')}</option>
        </select>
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
            {t('musicUi.history.clear')}
          </button>
        ) : null}
      </header>
      <MusicSectionBlock sectionId="recent" tracks={library.historyItems} {...sectionProps} />
    </div>
  );
}
