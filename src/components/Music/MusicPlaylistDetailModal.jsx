import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { musicLibraryApi } from '../../services/musicLibraryApi';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import { mapPlaylistTracksToUi } from './musicPlaylistModel';
import MusicSectionBlock from './MusicSectionBlock';
import MusicPlaylistEditorModal from './MusicPlaylistEditorModal';

export default function MusicPlaylistDetailModal({
  playlist,
  onClose,
  sectionProps,
  onPlayAll,
  onEnqueue,
  onDeleted,
}) {
  const { t } = useTranslation();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);

  useEffect(() => {
    if (!playlist?.id) return undefined;
    let alive = true;
    setLoading(true);
    void musicLibraryApi
      .getPlaylist(playlist.id)
      .then((data) => {
        if (alive) setDetail(data);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [playlist?.id]);

  if (!playlist) return null;

  const tracks = detail ? mapPlaylistTracksToUi(detail) : [];
  const meta = detail?.playlist ?? playlist;

  const confirmDelete = async () => {
    if (!window.confirm(t('musicUi.playlists.deleteConfirm'))) return;
    try {
      await musicLibraryApi.deletePlaylist(playlist.id);
      toast.message(t('musicUi.playlists.deleted'));
      onDeleted?.();
      onClose?.();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  return (
    <div className="musicModal musicModal--playlist" role="dialog" aria-modal="true">
      <PlaylistModalBackdrop onClose={onClose} />
      <div className="musicModal__panel musicModal__panel--wide">
        <header className="musicModal__head">
          <div>
            <h2 className="musicModal__title">{meta.title}</h2>
            {meta.description ? <p className="musicModal__desc">{meta.description}</p> : null}
            <p className="musicModal__meta">
              {t(`musicUi.playlists.visibility.${meta.visibility}`)} ·{' '}
              {t('musicUi.playlists.trackCount', { count: tracks.length })}
            </p>
          </div>
          <button type="button" className="musicModal__close" onClick={onClose} aria-label={t('common.close')}>
            ×
          </button>
        </header>
        {loading ? (
          <div className="musicState musicState--loading" role="status">
            {t('musicUi.loading')}
          </div>
        ) : (
          <MusicSectionBlock sectionId="playlist" tracks={tracks} {...sectionProps} />
        )}
        <footer className="musicModal__actionsRow">
          <button type="button" onClick={() => onPlayAll?.(tracks)} disabled={!tracks.length}>
            {t('musicUi.library.playAll')}
          </button>
          <button type="button" onClick={() => onEnqueue?.(playlist)}>
            {t('musicUi.playlists.addToQueue')}
          </button>
          <button type="button" onClick={() => setEditOpen(true)}>
            {t('musicUi.playlists.edit')}
          </button>
          <button type="button" className="is-danger" onClick={() => void confirmDelete()}>
            {t('musicUi.playlists.delete')}
          </button>
        </footer>
      </div>
      <MusicPlaylistEditorModal
        isOpen={editOpen}
        playlist={meta}
        onClose={() => setEditOpen(false)}
        onSaved={() => {
          setEditOpen(false);
          void musicLibraryApi.getPlaylist(playlist.id).then(setDetail);
        }}
      />
    </div>
  );
}

function PlaylistModalBackdrop({ onClose }) {
  return <button type="button" className="musicModal__backdrop" onClick={onClose} aria-label="Close" />;
}