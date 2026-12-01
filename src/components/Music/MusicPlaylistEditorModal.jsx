import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { LuCheck, LuChevronDown, LuGlobe, LuImagePlus, LuLock, LuMusic, LuUsers, LuX } from 'react-icons/lu';
import { musicLibraryApi } from '../../services/musicLibraryApi';
import { getApiErrorCode } from '../../utils/getApiErrorMessage';
import { musicErrorToastOptions } from '../../music/musicErrorToast';
import {
  MUSIC_PLAYLIST_COVER_ACCEPT,
  uploadPlaylistCover,
  validatePlaylistCoverFile,
} from '../../music/musicPlaylistCover';
import MusicModalShell from './MusicModalShell';

export const PLAYLIST_TITLE_MAX = 120;
const DESCRIPTION_MAX = 2000;

const VISIBILITY_OPTIONS = [
  { value: 'PRIVATE', Icon: LuLock },
  { value: 'FRIENDS', Icon: LuUsers },
  { value: 'PUBLIC', Icon: LuGlobe },
];

function toastApiError(err, t, fallbackKey) {
  const code = getApiErrorCode(err);
  const text = code && code.startsWith('MUSIC_') ? t(`errors.${code}`) : t(fallbackKey);
  toast.error(text, musicErrorToastOptions(code));
}

/** Compact visibility selector: current value + expandable radio list with icons. */
function VisibilityPicker({ value, onChange, disabled }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const listId = useId();
  const current = VISIBILITY_OPTIONS.find((o) => o.value === value) ?? VISIBILITY_OPTIONS[0];
  const CurrentIcon = current.Icon;

  return (
    <div className={`musicVisibility${open ? ' is-open' : ''}`}>
      <button
        type="button"
        className="musicVisibility__current"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
        disabled={disabled}
      >
        <CurrentIcon className="musicVisibility__icon" aria-hidden="true" />
        <span className="musicVisibility__label">{t(`musicUi.playlists.visibilityChoice.${current.value}`)}</span>
        <LuChevronDown className="musicVisibility__chevron" aria-hidden="true" />
      </button>
      {open ? (
        <ul
          id={listId}
          className="musicVisibility__options"
          role="radiogroup"
          aria-label={t('musicUi.playlists.visibilityLabel')}
        >
          {VISIBILITY_OPTIONS.map(({ value: optionValue, Icon }) => {
            const checked = optionValue === value;
            return (
              <li key={optionValue}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  className="musicVisibility__option"
                  onClick={() => {
                    onChange(optionValue);
                    setOpen(false);
                  }}
                >
                  <Icon className="musicVisibility__icon" aria-hidden="true" />
                  <span className="musicVisibility__text">
                    <span className="musicVisibility__label">{t(`musicUi.playlists.visibility.${optionValue}`)}</span>
                    <span className="musicVisibility__desc">{t(`musicUi.playlists.visibilityDesc.${optionValue}`)}</span>
                  </span>
                  {checked ? <LuCheck className="musicVisibility__check" aria-hidden="true" /> : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * Create / edit playlist.
 * - Create: cover (optional), name (required), visibility (private by default).
 *   With `trackToAdd`, the track is added to the new playlist right after creation.
 * - Edit: same + description and cover mode (default / from first track / custom).
 * `onSaved(playlist)` receives the saved playlist so lists can update without reloading.
 */
export default function MusicPlaylistEditorModal({ isOpen, onClose, onSaved, playlist = null, trackToAdd = null }) {
  const { t } = useTranslation();
  const isEdit = Boolean(playlist?.id);
  const titleId = useId();
  const nameId = useId();
  const descId = useId();
  const fileRef = useRef(null);
  const submittingRef = useRef(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState('PRIVATE');
  const [coverMode, setCoverMode] = useState('DEFAULT');
  const [coverFile, setCoverFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [saving, setSaving] = useState(false);

  // Fresh form on every open (and when another playlist is edited).
  useEffect(() => {
    if (!isOpen) return;
    setTitle(playlist?.title ?? '');
    setDescription(playlist?.description ?? '');
    setVisibility(playlist?.visibility ?? 'PRIVATE');
    setCoverMode(playlist?.coverMode ?? 'DEFAULT');
    setCoverFile(null);
    setSaving(false);
    submittingRef.current = false;
  }, [isOpen, playlist]);

  useEffect(() => {
    if (!coverFile) {
      setPreviewUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(coverFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [coverFile]);

  const trimmed = title.trim();
  const canSubmit = trimmed.length > 0 && !saving;
  const shownCover =
    previewUrl || (coverMode === 'CUSTOM' && !coverFile && playlist?.coverUrl ? playlist.coverUrl : '');

  const onPickFile = (e) => {
    const file = e.target.files?.[0] ?? null;
    e.target.value = '';
    if (!file) return;
    const problem = validatePlaylistCoverFile(file);
    if (problem) {
      toast.error(t(problem));
      return;
    }
    setCoverFile(file);
    setCoverMode('CUSTOM');
  };

  const clearCustomCover = () => {
    setCoverFile(null);
    setCoverMode('DEFAULT');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!trimmed || submittingRef.current) return;
    submittingRef.current = true;
    setSaving(true);
    try {
      if (isEdit) {
        const body = { title: trimmed, description, visibility, coverMode };
        if (coverFile) {
          try {
            body.coverUrl = await uploadPlaylistCover(playlist.id, coverFile);
            body.coverMode = 'CUSTOM';
          } catch {
            toast.error(t('musicUi.playlists.cover.uploadFailed'));
            delete body.coverMode; // keep the previous cover
          }
        } else if (coverMode === 'CUSTOM' && !playlist.coverUrl) {
          body.coverMode = 'DEFAULT';
        }
        const saved = await musicLibraryApi.updatePlaylist(playlist.id, body);
        toast.success(t('musicUi.playlists.updated'));
        onSaved?.(saved ?? { ...playlist, ...body });
        return;
      }

      const created = await musicLibraryApi.createPlaylist({ title: trimmed, visibility, coverMode: 'DEFAULT' });
      let result = created;
      if (coverFile && created?.id) {
        try {
          const coverUrl = await uploadPlaylistCover(created.id, coverFile);
          result = (await musicLibraryApi.updatePlaylist(created.id, { coverMode: 'CUSTOM', coverUrl })) ?? created;
        } catch {
          toast.error(t('musicUi.playlists.cover.uploadFailed'));
        }
      }
      if (trackToAdd?.externalId && created?.id) {
        try {
          // Server de-duplicates: adding an existing track is a no-op.
          await musicLibraryApi.addTrackToPlaylist(created.id, trackToAdd.externalId);
          toast.success(t('musicUi.playlists.createdWithTrack'));
          result = { ...result, trackCount: Math.max(1, Number(result?.trackCount) || 0) };
        } catch (err) {
          toast.success(t('musicUi.playlists.created'));
          toastApiError(err, t, 'musicUi.playlists.saveFailed');
        }
      } else {
        toast.success(t('musicUi.playlists.created'));
      }
      onSaved?.(result);
    } catch (err) {
      toastApiError(err, t, 'musicUi.playlists.saveFailed');
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <MusicModalShell isOpen={isOpen} onClose={saving ? undefined : onClose} labelledBy={titleId}>
      <form className="musicForm" onSubmit={(e) => void handleSubmit(e)} noValidate>
        <header className="musicModal__head">
          <h2 id={titleId} className="musicModal__title">
            {isEdit ? t('musicUi.playlists.edit') : t('musicUi.playlists.create')}
          </h2>
          <button
            type="button"
            className="musicModal__close"
            onClick={onClose}
            disabled={saving}
            aria-label={t('common.close')}
          >
            <LuX aria-hidden="true" />
          </button>
        </header>

        <div className="musicCoverPicker">
          <button
            type="button"
            className={`musicCoverPicker__tile${shownCover ? ' has-image' : ''}`}
            style={shownCover ? { backgroundImage: `url(${shownCover})` } : undefined}
            onClick={() => fileRef.current?.click()}
            disabled={saving}
            aria-label={shownCover ? t('musicUi.playlists.cover.change') : t('musicUi.playlists.cover.add')}
          >
            <span className="musicCoverPicker__placeholder" aria-hidden="true">
              {shownCover ? (
                <LuImagePlus className="musicCoverPicker__icon" />
              ) : (
                <LuMusic className="musicCoverPicker__icon" />
              )}
              {shownCover
                ? t('musicUi.playlists.cover.change')
                : coverMode === 'AUTO'
                  ? t('musicUi.playlists.coverMode.AUTO')
                  : t('musicUi.playlists.coverModeLabel')}
            </span>
          </button>
          <input
            ref={fileRef}
            type="file"
            className="musicCoverPicker__file"
            accept={MUSIC_PLAYLIST_COVER_ACCEPT}
            onChange={onPickFile}
            tabIndex={-1}
            aria-hidden="true"
          />
          {isEdit || coverFile ? (
            <div className="musicCoverPicker__actions">
              {isEdit ? (
                <>
                  <button
                    type="button"
                    className="musicBtn musicBtn--soft musicBtn--small"
                    aria-pressed={coverMode === 'DEFAULT' && !coverFile}
                    onClick={clearCustomCover}
                    disabled={saving}
                  >
                    {t('musicUi.playlists.coverMode.DEFAULT')}
                  </button>
                  <button
                    type="button"
                    className="musicBtn musicBtn--soft musicBtn--small"
                    aria-pressed={coverMode === 'AUTO' && !coverFile}
                    onClick={() => {
                      setCoverFile(null);
                      setCoverMode('AUTO');
                    }}
                    disabled={saving}
                  >
                    {t('musicUi.playlists.coverMode.AUTO')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="musicBtn musicBtn--ghost musicBtn--small"
                  onClick={clearCustomCover}
                  disabled={saving}
                >
                  {t('musicUi.playlists.cover.remove')}
                </button>
              )}
            </div>
          ) : null}
        </div>

        <div>
          <label className="musicForm__label" htmlFor={nameId}>
            {t('musicUi.playlists.nameField')}
          </label>
          <input
            id={nameId}
            className="musicForm__input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={PLAYLIST_TITLE_MAX}
            placeholder={t('musicUi.playlists.namePlaceholder')}
            autoComplete="off"
            enterKeyHint="done"
            required
            aria-required="true"
            disabled={saving}
            data-autofocus
          />
        </div>

        {isEdit ? (
          <div>
            <label className="musicForm__label" htmlFor={descId}>
              {t('musicUi.playlists.descriptionLabel')}
            </label>
            <textarea
              id={descId}
              className="musicForm__textarea"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={DESCRIPTION_MAX}
              rows={3}
              disabled={saving}
            />
          </div>
        ) : null}

        <VisibilityPicker value={visibility} onChange={setVisibility} disabled={saving} />

        <div className="musicForm__actions">
          <button type="submit" className="musicBtn musicBtn--primary musicBtn--block" disabled={!canSubmit}>
            {saving
              ? t('musicUi.playlists.saving')
              : isEdit
                ? t('common.save')
                : t('musicUi.playlists.create')}
          </button>
          <button
            type="button"
            className="musicBtn musicBtn--ghost musicBtn--block"
            onClick={onClose}
            disabled={saving}
          >
            {t('common.cancel')}
          </button>
        </div>
      </form>
    </MusicModalShell>
  );
}
