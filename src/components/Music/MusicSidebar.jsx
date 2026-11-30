import { useTranslation } from 'react-i18next';

export default function MusicSidebar({ playlists = [], onOpenPlaylist }) {
  const { t } = useTranslation();

  if (!playlists?.length) {
    return null;
  }

  return (
    <aside className="musicSidebar" aria-label={t('musicUi.sidebar.aria')}>
      <section className="musicSidebar__block">
        <header className="musicSidebar__head">
          <h2 className="musicSidebar__title">{t('musicUi.sidebar.playlists')}</h2>
        </header>
        <ul className="musicSidebar__playlists">
          {playlists.slice(0, 8).map((pl) => (
            <li key={pl.id}>
              <button type="button" className="musicSidebar__playlist" onClick={() => onOpenPlaylist?.(pl)}>
                <span
                  className="musicSidebar__plCover"
                  style={
                    pl.coverUrl
                      ? { backgroundImage: `url(${pl.coverUrl})`, backgroundSize: 'cover' }
                      : undefined
                  }
                  aria-hidden="true"
                />
                <span className="musicSidebar__plMeta">
                  <span className="musicSidebar__plName">{pl.title}</span>
                  <span className="musicSidebar__plCount">
                    {t('musicUi.playlists.trackCount', { count: pl.trackCount ?? 0 })}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}