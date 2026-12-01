import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { LuMusic, LuPlus, LuX } from 'react-icons/lu';
import { musicLibraryApi } from '../../services/musicLibraryApi';
import { getApiErrorCode } from '../../utils/getApiErrorMessage';
import { musicErrorToastOptions } from '../../music/musicErrorToast';
import MusicModalShell from './MusicModalShell';
import MusicPlaylistEditorModal from './MusicPlaylistEditorModal';

/**
 * Pick a playlist for a track, or create a new one: the new playlist gets the track
 * right away (MusicPlaylistEditorModal `trackToAdd`) — no second request from here.
 * `onPlaylistsChanged(playlist)` lets the page refresh its playlist list.
 */
export default function MusicAddToPlaylistModal({ isOpen, track, onClose, onPlaylistsChanged }) {
  const { t } = useTranslation();
  const titleId = useId();
  const [playlists, setPlaylists] = useState([]);
  const [loading, setLoading] = useState(false);
  const [addingId, setAddingId] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;
    let cancelled = false;
    setCreateOpen(false);
    setLoading(true);
    musicLibraryApi
      .listPlaylists({ limit: 50 })
      .then((res) => {
        if (!cancelled) setPlaylists(res.items ?? []);
      })
      .catch(() => {
        if (!cancelled) setPlaylists([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen || !track) return null;

  const add = async (playlist) => {
    if (addingId) return;
    setAddingId(playlist.id);
    try {
      await musicLibraryApi.addTrackToPlaylist(playlist.id, track.externalId);
      toast.success(t('musicUi.playlists.addedTrack'));
      onPlaylistsChanged?.(playlist);
      onClose?.();
    } catch (err) {
      const code = getApiErrorCode(err);
      toast.error(
        code && code.startsWith('MUSIC_') ? t(`errors.${code}`) : t('musicUi.playlists.saveFailed'),
        musicErrorToastOptions(code),
      );
    } finally {
      setAddingId(null);
    }
  };

  return (
    <>
      <MusicModalShell isOpen={!createOpen} onClose={onClose} labelledBy={titleId}>
        <header className="musicModal__head">
          <h2 id={titleId} className="musicModal__title">
            {t('musicUi.menu.addToPlaylist')}
          </h2>
          <button type="button" className="musicModal__close" onClick={onClose} aria-label={t('common.close')}>
            <LuX aria-hidden="true" />
          </button>
        </header>
        {loading ? (
          <p className="musicModal__state" role="status">
            {t('musicUi.loading')}
          </p>
        ) : null}
        {!loading && !playlists.length ? <p className="musicModal__state">{t('musicUi.empty.playlists')}</p> : null}
        <ul className="musicPlaylistPickList">
          {playlists.map((pl) => (
            <li key={pl.id}>
              <button
                type="button"
                className="musicPlaylistPick"
                onClick={() => void add(pl)}
                disabled={Boolean(addingId)}
              >
                <span
                  className="musicPlaylistPick__cover"
                  style={pl.coverUrl ? { backgroundImage: `url(${pl.coverUrl})` } : undefined}
                  aria-hidden="true"
                >
                  {pl.coverUrl ? null : <LuMusic />}
                </span>
                <span className="musicPlaylistPick__text">
                  <span className="musicPlaylistPick__title">{pl.title}</span>
                  <span className="musicPlaylistPick__meta">
                    {t('musicUi.playlists.trackCount', { count: pl.trackCount ?? 0 })}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="musicBtn musicBtn--soft musicBtn--block"
          onClick={() => setCreateOpen(true)}
          disabled={Boolean(addingId)}
        >
          <LuPlus aria-hidden="true" />
          {t('musicUi.playlists.createNew')}
        </button>
      </MusicModalShell>
      <MusicPlaylistEditorModal
        isOpen={createOpen}
        trackToAdd={track}
        onClose={() => setCreateOpen(false)}
        onSaved={(playlist) => {
          setCreateOpen(false);
          onPlaylistsChanged?.(playlist);
          onClose?.();
        }}
      />
    </>
  );
}
