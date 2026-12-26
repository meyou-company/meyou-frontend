import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { musicUploadApi } from '../../services/musicUploadApi';
import { getApiErrorCode, getApiErrorMessage } from '../../utils/getApiErrorMessage';
import { MUSIC_FALLBACK_GENRE_IDS } from './musicTypes';
import { MusicIconClose, MusicIconImage, MusicIconUpload } from './MusicIcons';
import './MusicUploadModal.scss';

const AUDIO_ACCEPT = 'audio/mpeg,audio/wav,audio/mp4,audio/x-m4a,.mp3,.wav,.m4a';
const COVER_ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';

const AUDIO_EXT = /\.(mp3|wav|m4a)$/i;
/** Same limit as the server (`MUSIC_UPLOAD_MAX_AUDIO_BYTES` default). */
const AUDIO_MAX_BYTES = 50 * 1024 * 1024;
const COVER_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
/** Same limit as the server (`MUSIC_UPLOAD_MAX_COVER_BYTES`). */
const COVER_MAX_BYTES = 5 * 1024 * 1024;

/** Only reasons that are translated; never the text of the server or of the storage. */
function uploadErrorText(err, t) {
  const code = getApiErrorCode(err);
  return code.startsWith('MUSIC_') || code === 'NETWORK_ERROR' || code === 'RATE_LIMITED'
    ? getApiErrorMessage(err, 'musicUi.upload.failed')
    : t('musicUi.upload.failed');
}

/**
 * Draft → the file straight to the storage → confirm. A failed or stopped try is cancelled on the server, otherwise
 * it keeps one of the two upload places. When the answer of «confirm» was lost, the refusal to cancel shows that the
 * file was accepted.
 */
async function sendTrack(meta, audioFile, { signal, onProgress }) {
  const idempotencyKey = musicUploadApi.idempotencyKey();
  let trackId = null;
  let confirming = false;
  try {
    const init = await musicUploadApi.initUpload({ ...meta, idempotencyKey }, signal);
    trackId = init.track?.id ?? null;
    const presign = init.audioPresign;
    if (!trackId || !presign) throw new Error('missing upload session');
    await musicUploadApi.cloudinaryDirectUpload(presign, audioFile, {
      signal,
      onProgress: (ratio) => onProgress(Math.round(ratio * 85)),
    });
    onProgress(90);
    confirming = true;
    await musicUploadApi.confirmUpload(
      trackId,
      {
        audioFolder: presign.folder,
        audioPublicId: presign.publicId ?? presign.public_id,
        idempotencyKey,
      },
      signal
    );
    return trackId;
  } catch (err) {
    if (!trackId) throw err;
    try {
      await musicUploadApi.cancelUpload(trackId);
    } catch (cancelErr) {
      if (confirming && getApiErrorCode(cancelErr) === 'MUSIC_UPLOAD_STATE') return trackId;
    }
    throw err;
  }
}

/** @returns {Promise<boolean>} false when the chosen cover could not be added */
async function sendCover(trackId, coverFile, signal) {
  if (!coverFile) return true;
  try {
    const presign = await musicUploadApi.presignCover(trackId, signal);
    await musicUploadApi.cloudinaryDirectUpload(presign, coverFile, { signal });
    await musicUploadApi.bindCover(
      trackId,
      { coverFolder: presign.folder, coverPublicId: presign.publicId ?? presign.public_id },
      signal
    );
    return true;
  } catch {
    return false;
  }
}

/** Upload of a new track; with `edit` (a row of «My uploads») only its description and cover are changed. */
export default function MusicUploadModal({ isOpen, edit = null, onClose, onCompleted }) {
  const { t } = useTranslation();
  const audioRef = useRef(null);
  const coverRef = useRef(null);

  const [title, setTitle] = useState(edit?.title ?? '');
  const [artist, setArtist] = useState(edit?.artistName ?? '');
  const [album, setAlbum] = useState(edit?.album ?? '');
  const [genre, setGenre] = useState(edit?.genre || MUSIC_FALLBACK_GENRE_IDS[0]);
  const [audioFile, setAudioFile] = useState(null);
  const [coverFile, setCoverFile] = useState(null);
  const [coverPreview, setCoverPreview] = useState('');
  const [rightsAccepted, setRightsAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const abortRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onEscape = (e) => {
      if (e.key !== 'Escape') return;
      abortRef.current?.abort();
      onClose?.();
    };
    window.addEventListener('keydown', onEscape);
    return () => {
      window.removeEventListener('keydown', onEscape);
      document.body.style.overflow = prev;
    };
  }, [isOpen, onClose]);

  // Leaving the page stops the upload (and its draft is cancelled).
  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(
    () => () => {
      if (coverPreview) URL.revokeObjectURL(coverPreview);
    },
    [coverPreview]
  );

  if (!isOpen) return null;

  const coverShown = coverPreview || edit?.coverUrl || '';
  const genres = MUSIC_FALLBACK_GENRE_IDS.includes(genre)
    ? MUSIC_FALLBACK_GENRE_IDS
    : [genre, ...MUSIC_FALLBACK_GENRE_IDS];

  const reset = () => {
    if (coverPreview) URL.revokeObjectURL(coverPreview);
    setTitle('');
    setArtist('');
    setAlbum('');
    setGenre(MUSIC_FALLBACK_GENRE_IDS[0]);
    setAudioFile(null);
    setCoverFile(null);
    setCoverPreview('');
    setRightsAccepted(false);
  };

  const handleClose = () => {
    abortRef.current?.abort();
    reset();
    onClose?.();
  };

  const handleAudioChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!AUDIO_EXT.test(file.name)) {
      toast.error(t('musicUi.upload.validation.audioFormat'));
      return;
    }
    if (file.size > AUDIO_MAX_BYTES) {
      toast.error(t('musicUi.upload.validation.audioTooLarge'));
      return;
    }
    setAudioFile(file);
  };

  const handleCoverChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!COVER_TYPES.includes(file.type)) {
      toast.error(t('musicUi.upload.validation.coverFormat'));
      return;
    }
    if (file.size > COVER_MAX_BYTES) {
      toast.error(t('musicUi.upload.validation.coverTooLarge'));
      return;
    }
    if (coverPreview) URL.revokeObjectURL(coverPreview);
    setCoverFile(file);
    setCoverPreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (!edit && !audioFile) {
      toast.error(t('musicUi.upload.validation.audioRequired'));
      return;
    }
    if (!title.trim()) {
      toast.error(t('musicUi.upload.validation.titleRequired'));
      return;
    }
    if (!artist.trim()) {
      toast.error(t('musicUi.upload.validation.artistRequired'));
      return;
    }
    if (!edit && !rightsAccepted) {
      toast.error(t('musicUi.upload.validation.rightsRequired'));
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    const { signal } = controller;
    setSubmitting(true);
    setProgress(0);
    setError('');

    try {
      if (edit) {
        await musicUploadApi.patchUpload(
          edit.id,
          { title: title.trim(), artistName: artist.trim(), album: album.trim(), genre },
          signal
        );
        const coverOk = await sendCover(edit.id, coverFile, signal);
        if (coverOk) toast.success(t('musicUi.upload.saved'));
        else toast.error(t('musicUi.upload.coverFailed'));
        onCompleted?.(edit.id);
      } else {
        const trackId = await sendTrack(
          {
            title: title.trim(),
            artistName: artist.trim(),
            album: album.trim() || undefined,
            genre,
            rightsAccepted: true,
            audioMime: audioFile.type,
            audioExt: audioFile.name.split('.').pop()?.toLowerCase(),
            explicit: false,
          },
          audioFile,
          { signal, onProgress: setProgress }
        );
        // The track itself is accepted: a cover problem never reports the whole upload as failed.
        const coverOk = await sendCover(trackId, coverFile, signal);
        setProgress(100);
        if (coverOk) toast.success(t('musicUi.upload.success'));
        else toast.message(t('musicUi.upload.successNoCover'));
        onCompleted?.(trackId);
      }
      handleClose();
    } catch (err) {
      if (signal.aborted) {
        toast.message(t('musicUi.upload.cancelled'));
      } else {
        const text = uploadErrorText(err, t);
        setError(text);
        toast.error(text);
      }
    } finally {
      setSubmitting(false);
      abortRef.current = null;
    }
  };

  const handleCancelUpload = () => {
    abortRef.current?.abort();
  };

  return (
    <div
      className="musicUploadModal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="music-upload-title"
    >
      <div className="musicUploadModal__backdrop" onClick={handleClose} role="presentation" />
      <div className="musicUploadModal__panel" onClick={(e) => e.stopPropagation()} role="document">
        <header className="musicUploadModal__head">
          <h2 id="music-upload-title" className="musicUploadModal__title">
            {t(edit ? 'musicUi.upload.editTitle' : 'musicUi.upload.title')}
          </h2>
          <button
            type="button"
            className="musicUploadModal__close"
            onClick={handleClose}
            aria-label={t('common.close')}
          >
            <MusicIconClose className="musicUploadModal__closeIcon" />
          </button>
        </header>

        <form className="musicUploadModal__form" onSubmit={handleSubmit}>
          <div className="musicUploadModal__scroll">
            <div className="musicUploadModal__dropRow">
              {edit ? null : (
                <div className="musicUploadModal__drop">
                  <button
                    type="button"
                    className="musicUploadModal__dropBtn"
                    onClick={() => audioRef.current?.click()}
                  >
                    <MusicIconUpload className="musicUploadModal__dropIcon" />
                    <span className="musicUploadModal__dropTitle">
                      {audioFile
                        ? t('musicUi.upload.replaceAudio')
                        : t('musicUi.upload.chooseAudio')}
                    </span>
                    <span className="musicUploadModal__dropHint">
                      {t('musicUi.upload.audioFormats')}
                    </span>
                    {audioFile ? (
                      <span className="musicUploadModal__fileName">{audioFile.name}</span>
                    ) : null}
                  </button>
                  <input
                    ref={audioRef}
                    type="file"
                    accept={AUDIO_ACCEPT}
                    className="musicUploadModal__file"
                    onChange={handleAudioChange}
                  />
                </div>
              )}

              <div className="musicUploadModal__cover">
                <button
                  type="button"
                  className="musicUploadModal__coverBtn"
                  onClick={() => coverRef.current?.click()}
                >
                  {coverShown ? (
                    <img src={coverShown} alt="" className="musicUploadModal__coverImg" />
                  ) : (
                    <>
                      <MusicIconImage className="musicUploadModal__dropIcon" />
                      <span className="musicUploadModal__dropTitle">
                        {t('musicUi.upload.chooseCover')}
                      </span>
                      <span className="musicUploadModal__dropHint">
                        {t('musicUi.upload.coverFormats')}
                      </span>
                    </>
                  )}
                </button>
                {coverShown ? (
                  <button
                    type="button"
                    className="musicUploadModal__replace"
                    onClick={() => coverRef.current?.click()}
                  >
                    {t('musicUi.upload.replaceCover')}
                  </button>
                ) : null}
                <input
                  ref={coverRef}
                  type="file"
                  accept={COVER_ACCEPT}
                  className="musicUploadModal__file"
                  onChange={handleCoverChange}
                />
              </div>
            </div>

            <label className="musicUploadModal__field">
              <span className="musicUploadModal__label">{t('musicUi.upload.songTitle')}</span>
              <input
                className="musicUploadModal__input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                autoComplete="off"
              />
            </label>

            <label className="musicUploadModal__field">
              <span className="musicUploadModal__label">{t('musicUi.upload.artistName')}</span>
              <input
                className="musicUploadModal__input"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                autoComplete="off"
              />
            </label>

            <label className="musicUploadModal__field">
              <span className="musicUploadModal__label">{t('musicUi.upload.album')}</span>
              <input
                className="musicUploadModal__input"
                value={album}
                onChange={(e) => setAlbum(e.target.value)}
                autoComplete="off"
              />
            </label>

            <label className="musicUploadModal__field">
              <span className="musicUploadModal__label">{t('musicUi.upload.genre')}</span>
              <select
                className="musicUploadModal__input"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
              >
                {genres.map((id) => (
                  <option key={id} value={id}>
                    {t(`musicUi.genres.${id}`, { defaultValue: id })}
                  </option>
                ))}
              </select>
            </label>

            {edit ? (
              <p className="musicUploadModal__legalBody">{t('musicUi.upload.editReviewHint')}</p>
            ) : (
              <section className="musicUploadModal__legal">
                <h3 className="musicUploadModal__legalTitle">
                  {t('musicUi.upload.copyrightTitle')}
                </h3>
                <p className="musicUploadModal__legalBody">{t('musicUi.upload.copyrightBody')}</p>
                <label className="musicUploadModal__check">
                  <input
                    type="checkbox"
                    checked={rightsAccepted}
                    onChange={(e) => setRightsAccepted(e.target.checked)}
                  />
                  <span>{t('musicUi.upload.rightsCheckbox')}</span>
                </label>
                <p className="musicUploadModal__rulesNote">
                  <button
                    type="button"
                    className="musicUploadModal__rulesLink"
                    onClick={() => toast.message(t('musicUi.upload.rulesSoon'))}
                  >
                    {t('musicUi.upload.rulesLink')}
                  </button>
                </p>
              </section>
            )}
          </div>

          {submitting ? (
            <div className="musicUploadModal__progress" role="status">
              <span>{t('musicUi.upload.progress', { percent: progress })}</span>
              <progress value={progress} max="100" />
            </div>
          ) : null}
          {error ? (
            <p className="musicUploadModal__error" role="alert">
              {error}
            </p>
          ) : null}

          <footer className="musicUploadModal__footer">
            <button
              type="button"
              className="musicUploadModal__cancel"
              onClick={submitting ? handleCancelUpload : handleClose}
              disabled={false}
            >
              {submitting ? t('musicUi.upload.stop') : t('musicUi.upload.cancel')}
            </button>
            <button type="submit" className="musicUploadModal__submit" disabled={submitting}>
              {t(edit ? 'common.save' : 'musicUi.upload.submit')}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}
