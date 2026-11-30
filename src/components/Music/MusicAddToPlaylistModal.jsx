import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { musicLibraryApi } from '../../services/musicLibraryApi';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import MusicPlaylistEditorModal from './MusicPlaylistEditorModal';

export default function MusicAddToPlaylistModal({ isOpen, track, onClose }) {
  const { t } = useTranslation();
  const [playlists, setPlaylists] = useState([]);
  const [loading, setLoading] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    void musicLibraryApi
      .listPlaylists({ limit: 50 })
      .then((res) => setPlaylists(res.items ?? []))
      .finally(() => setLoading(false));
  }, [isOpen]);

  if (!isOpen || !track) return null;

  const add = async (playlistId) => {
    try {
      await musicLibraryApi.addTrackToPlaylist(playlistId, track.externalId);
      toast.success(t('musicUi.playlists.addedTrack'));
      onClose?.();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  return (
  <>
      <div className="musicModal" role="dialog" aria-modal="true">
        <button type="button" className="musicModal__backdrop" onClick={onClose} aria-label={t('common.close')} />
        <div className="musicModal__panel">
          <h2 className="musicModal__title">{t('musicUi.menu.addToPlaylist')}</h2>
          {loading ? <p>{t('musicUi.loading')}</p> : null}
          <ul className="musicModal__playlistList">
            {playlists.map((pl) => (
              <li key={pl.id}>
                <button type="button" onClick={() => void add(pl.id)}>
                  {pl.title}
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="musicModal__link" onClick={() => setCreateOpen(true)}>
            {t('musicUi.playlists.createNew')}
          </button>
        </div>
      </div>
      <MusicPlaylistEditorModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={async () => {
          setCreateOpen(false);
          const res = await musicLibraryApi.listPlaylists({ limit: 50 });
          const items = res.items ?? [];
          setPlaylists(items);
          const newest = items[0];
          if (newest) await add(newest.id);
        }}
      />
    </>
  );
}