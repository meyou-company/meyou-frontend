import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import MusicEmptyState from './MusicEmptyState';
import MusicPlaylistEditorModal from './MusicPlaylistEditorModal';
import { LuMusic, LuPlay, LuPlus } from 'react-icons/lu';

export default function MusicPlaylistsPanel({ library, onOpenPlaylist, onPlayPlaylist }) {
  const { t } = useTranslation();
  const [editorOpen, setEditorOpen] = useState(false);

  const { loadPlaylists } = library;

  // Depend on the stable callback, not on `library` (new object every parent render).
  useEffect(() => {
    void loadPlaylists();
  }, [loadPlaylists]);

  return (
    <div className="musicPlaylists">
      <PlaylistsToolbar t={t} onCreate={() => setEditorOpen(true)} count={library.playlists.length} />
      {library.loading && !library.playlists.length ? (
        <div className="musicState musicState--loading" role="status">
          {t('musicUi.loading')}
        </div>
      ) : null}
      <ul className="musicPlaylists__grid">
        {library.playlists.map((pl) => (
          <li key={pl.id}>
            <article className="musicPlaylistCard">
              <button
                type="button"
                className="musicPlaylistCard__main"
                onClick={() => onOpenPlaylist?.(pl)}
              >
                <div
                  className="musicPlaylistCard__cover"
                  style={pl.coverUrl ? { backgroundImage: `url(${pl.coverUrl})` } : undefined}
                  aria-hidden="true"
                >
                  {!pl.coverUrl ? <LuMusic /> : null}
                </div>
                <h3 className="musicPlaylistCard__title">{pl.title}</h3>
                <p className="musicPlaylistCard__meta">
                  {t('musicUi.playlists.trackCount', { count: pl.trackCount ?? 0 })}
                </p>
                <span className="musicPlaylistCard__vis">{t(`musicUi.playlists.visibility.${pl.visibility}`)}</span>
              </button>
              <button type="button" className="musicPlaylistCard__play" onClick={() => onPlayPlaylist?.(pl)} aria-label={t('musicUi.player.play')} title={t('musicUi.player.play')}>
                <LuPlay aria-hidden="true" />
              </button>
            </article>
          </li>
        ))}
      </ul>
      {!library.playlists.length && !library.loading ? <MusicEmptyState variant="playlists" /> : null}
      <MusicPlaylistEditorModal
        isOpen={editorOpen}
        onClose={() => setEditorOpen(false)}
        onSaved={() => {
          setEditorOpen(false);
          void library.loadPlaylists();
        }}
      />
    </div>
  );
}

function PlaylistsToolbar({ t, onCreate, count }) {
  return (
    <div className="musicPlaylists__head">
      <h2 className="musicSection__title">{t('musicUi.tabs.playlists')}</h2>
      <p className="musicPlaylists__count">{t('musicUi.playlists.total', { count })}</p>
      <button type="button" className="musicPlaylists__create" onClick={onCreate}>
        <LuPlus aria-hidden="true" />
        {t('musicUi.playlists.create')}
      </button>
    </div>
  );
}
