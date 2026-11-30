import { useTranslation } from 'react-i18next';
import { MOCK_ARTISTS, MOCK_PLAYLISTS } from './musicMockData';

export default function MusicSidebar({ onUnavailable }) {
  const { t } = useTranslation();

  return (
    <aside className="musicSidebar" aria-label={t('musicUi.sidebar.aria')}>
      <section className="musicSidebar__block">
        <header className="musicSidebar__head">
          <h2 className="musicSidebar__title">{t('musicUi.sidebar.playlists')}</h2>
          <button type="button" className="musicSidebar__link" onClick={() => onUnavailable?.()}>
            {t('musicUi.showAll')}
          </button>
        </header>
        <ul className="musicSidebar__playlists">
          {MOCK_PLAYLISTS.map((pl) => (
            <li key={pl.id}>
              <button
                type="button"
                className="musicSidebar__playlist"
                onClick={() => onUnavailable?.()}
              >
                <span
                  className="musicSidebar__plCover"
                  style={{ background: `linear-gradient(135deg, ${pl.accent}, #8d75ff)` }}
                  aria-hidden="true"
                />
                <span className="musicSidebar__plMeta">
                  <span className="musicSidebar__plName">
                    {t(`musicUi.playlists.${pl.titleKey}`)}
                  </span>
                  <span className="musicSidebar__plCount">
                    {t('musicUi.playlists.trackCount', { count: pl.trackCount })}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="musicSidebar__block">
        <header className="musicSidebar__head">
          <h2 className="musicSidebar__title">{t('musicUi.sidebar.artists')}</h2>
          <button type="button" className="musicSidebar__link" onClick={() => onUnavailable?.()}>
            {t('musicUi.showAll')}
          </button>
        </header>
        <ul className="musicSidebar__artists">
          {MOCK_ARTISTS.map((artist) => (
            <li key={artist.id}>
              <button
                type="button"
                className="musicSidebar__artist"
                onClick={() => onUnavailable?.()}
              >
                <span className="musicSidebar__artistAvatar" aria-hidden="true">
                  {artist.name.charAt(0)}
                </span>
                <span className="musicSidebar__artistName">{artist.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}