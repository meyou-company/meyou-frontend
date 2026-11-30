import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { musicLibraryApi } from '../../services/musicLibraryApi';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';

export default function MusicPlaylistEditorModal({ isOpen, onClose, onSaved, playlist = null }) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(playlist?.title ?? '');
  const [description, setDescription] = useState(playlist?.description ?? '');
  const [visibility, setVisibility] = useState(playlist?.visibility ?? 'PRIVATE');
  const [coverMode, setCoverMode] = useState(playlist?.coverMode ?? 'DEFAULT');
  const [saving, setSaving] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      toast.error(t('musicUi.playlists.titleRequired'));
      return;
    }
    setSaving(true);
    try {
      if (playlist?.id) {
        await musicLibraryApi.updatePlaylist(playlist.id, {
          title: trimmed,
          description,
          visibility,
          coverMode,
        });
        toast.success(t('musicUi.playlists.updated'));
      } else {
        await musicLibraryApi.createPlaylist({ title: trimmed, description, visibility, coverMode });
        toast.success(t('musicUi.playlists.created'));
      }
      onSaved?.();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="musicModal" role="dialog" aria-modal="true" aria-labelledby="music-playlist-editor-title">
      <button type="button" className="musicModal__backdrop" onClick={onClose} aria-label={t('common.close')} />
      <form className="musicModal__panel" onSubmit={(e) => void handleSubmit(e)}>
        <h2 id="music-playlist-editor-title" className="musicModal__title">
          {playlist ? t('musicUi.playlists.edit') : t('musicUi.playlists.create')}
        </h2>
        <label className="musicModal__field">
          <span>{t('musicUi.playlists.nameLabel')}</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required />
        </label>
        <label className="musicModal__field">
          <span>{t('musicUi.playlists.descriptionLabel')}</span>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={3} />
        </label>
        <label className="musicModal__field">
          <span>{t('musicUi.playlists.visibilityLabel')}</span>
          <select value={visibility} onChange={(e) => setVisibility(e.target.value)}>
            <option value="PRIVATE">{t('musicUi.playlists.visibility.PRIVATE')}</option>
            <option value="FRIENDS">{t('musicUi.playlists.visibility.FRIENDS')}</option>
            <option value="PUBLIC">{t('musicUi.playlists.visibility.PUBLIC')}</option>
          </select>
        </label>
        <label className="musicModal__field">
          <span>{t('musicUi.playlists.coverModeLabel')}</span>
          <select value={coverMode} onChange={(e) => setCoverMode(e.target.value)}>
            <option value="DEFAULT">{t('musicUi.playlists.coverMode.DEFAULT')}</option>
            <option value="AUTO">{t('musicUi.playlists.coverMode.AUTO')}</option>
            <option value="CUSTOM">{t('musicUi.playlists.coverMode.CUSTOM')}</option>
          </select>
        </label>
        <p className="musicModal__hint">{t('musicUi.playlists.visibilityHint')}</p>
        <div className="musicModal__actions">
          <button type="button" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" disabled={saving}>
            {t('common.save')}
          </button>
        </div>
      </form>
    </div>
  );
}