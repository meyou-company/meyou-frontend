import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { musicUploadApi } from '../../services/musicUploadApi';
import { MUSIC_FALLBACK_GENRE_IDS } from './musicTypes';
import { MusicIconClose, MusicIconImage, MusicIconUpload } from './MusicIcons';
import './MusicUploadModal.scss';

const AUDIO_ACCEPT = 'audio/mpeg,audio/wav,audio/mp4,audio/x-m4a,.mp3,.wav,.m4a';
const COVER_ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';

export default function MusicUploadModal({ isOpen, onClose, onCompleted }) {
  const { t } = useTranslation();
  const audioRef = useRef(null);
  const coverRef = useRef(null);

  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
  const [genre, setGenre] = useState(MUSIC_FALLBACK_GENRE_IDS[0]);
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
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onEscape);
    return () => {
      window.removeEventListener('keydown', onEscape);
      document.body.style.overflow = prev;
    };
  }, [isOpen, onClose]);

  useEffect(
    () => () => {
      if (coverPreview) URL.revokeObjectURL(coverPreview);
    },
    [coverPreview],
  );

  if (!isOpen) return null;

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
    reset();
    onClose?.();
  };

  const handleAudioChange = (e) => {
    const file = e.target.files?.[0];
    setAudioFile(file || null);
    e.target.value = '';
  };

  const handleCoverChange = (e) => {
    const file = e.target.files?.[0];
    if (coverPreview) URL.revokeObjectURL(coverPreview);
    setCoverFile(file || null);
    setCoverPreview(file ? URL.createObjectURL(file) : '');
    e.target.value = '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (!audioFile) {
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
    if (!rightsAccepted) {
      toast.error(t('musicUi.upload.validation.rightsRequired'));
      return;
    }

    const idempotencyKey = musicUploadApi.idempotencyKey();
    const controller = new AbortController();
    abortRef.current = controller;
    setSubmitting(true);
    setProgress(0);
    setError('');

    try {
      const init = await musicUploadApi.initUpload(
        {
          title: title.trim(),
          artistName: artist.trim(),
          album: album.trim() || undefined,
          genre,
          rightsAccepted: true,
          idempotencyKey,
          audioMime: audioFile.type,
          audioExt: audioFile.name.split('.').pop()?.toLowerCase(),
          explicit: false,
        },
        controller.signal,
      );

      const trackId = init.track?.id;
      const audioPresign = init.audioPresign;
      if (!trackId || !audioPresign) {
        throw new Error('missing upload session');
      }

      await musicUploadApi.cloudinaryDirectUpload(audioPresign, audioFile, {
        signal: controller.signal,
        onProgress: (ratio) => setProgress(Math.round(ratio * 85)),
      });

      setProgress(90);
      await musicUploadApi.confirmUpload(
        trackId,
        {
          audioFolder: audioPresign.folder,
          audioPublicId: audioPresign.publicId ?? audioPresign.public_id,
          idempotencyKey,
        },
        controller.signal,
      );

      if (coverFile) {
        {
          const coverPresign = await musicUploadApi.presignCover(trackId, controller.signal);
          const uploaded = await musicUploadApi.cloudinaryDirectUpload(coverPresign, coverFile, {
            signal: controller.signal,
          });
          await musicUploadApi.bindCover(
            trackId,
            {
              coverFolder: coverPresign.folder,
              coverPublicId: coverPresign.publicId ?? coverPresign.public_id,
              coverDeliveryUrl: uploaded?.secure_url ?? uploaded?.secureUrl,
            },
            controller.signal,
          );
        }
      }

      setProgress(100);
      toast.success(t('musicUi.upload.success'));
      onCompleted?.(trackId);
      handleClose();
    } catch (err) {
      if (err?.name === 'AbortError') {
        toast.message(t('musicUi.upload.cancelled'));
      } else {
        setError(err?.message || t('musicUi.upload.failed'));
        toast.error(t('musicUi.upload.failed'));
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
    <div className="musicUploadModal" role="dialog" aria-modal="true" aria-labelledby="music-upload-title">
      <div className="musicUploadModal__backdrop" onClick={handleClose} role="presentation" />
      <div className="musicUploadModal__panel" onClick={(e) => e.stopPropagation()} role="document">
        <header className="musicUploadModal__head">
          <h2 id="music-upload-title" className="musicUploadModal__title">
            {t('musicUi.upload.title')}
          </h2>
          <button type="button" className="musicUploadModal__close" onClick={handleClose} aria-label={t('common.close')}>
            <MusicIconClose className="musicUploadModal__closeIcon" />
          </button>
        </header>

        <form className="musicUploadModal__form" onSubmit={handleSubmit}>
          <div className="musicUploadModal__scroll">
            <div className="musicUploadModal__dropRow">
              <div className="musicUploadModal__drop">
                <button type="button" className="musicUploadModal__dropBtn" onClick={() => audioRef.current?.click()}>
                  <MusicIconUpload className="musicUploadModal__dropIcon" />
                  <span className="musicUploadModal__dropTitle">
                    {audioFile ? t('musicUi.upload.replaceAudio') : t('musicUi.upload.chooseAudio')}
                  </span>
                  <span className="musicUploadModal__dropHint">{t('musicUi.upload.audioFormats')}</span>
                  {audioFile ? <span className="musicUploadModal__fileName">{audioFile.name}</span> : null}
                </button>
                <input
                  ref={audioRef}
                  type="file"
                  accept={AUDIO_ACCEPT}
                  className="musicUploadModal__file"
                  onChange={handleAudioChange}
                />
              </div>

              <div className="musicUploadModal__cover">
                <button type="button" className="musicUploadModal__coverBtn" onClick={() => coverRef.current?.click()}>
                  {coverPreview ? (
                    <img src={coverPreview} alt="" className="musicUploadModal__coverImg" />
                  ) : (
                    <>
                      <MusicIconImage className="musicUploadModal__dropIcon" />
                      <span className="musicUploadModal__dropTitle">{t('musicUi.upload.chooseCover')}</span>
                      <span className="musicUploadModal__dropHint">{t('musicUi.upload.coverFormats')}</span>
                    </>
                  )}
                </button>
                {coverPreview ? (
                  <button type="button" className="musicUploadModal__replace" onClick={() => coverRef.current?.click()}>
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
              <select className="musicUploadModal__input" value={genre} onChange={(e) => setGenre(e.target.value)}>
                {MUSIC_FALLBACK_GENRE_IDS.map((id) => (
                  <option key={id} value={id}>
                    {t(`musicUi.genres.${id}`)}
                  </option>
                ))}
              </select>
            </label>

            <section className="musicUploadModal__legal">
              <h3 className="musicUploadModal__legalTitle">{t('musicUi.upload.copyrightTitle')}</h3>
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
          </div>

          {submitting ? (
            <div className="musicUploadModal__progress" role="status">
              <span>{t('musicUi.upload.progress', { percent: progress })}</span>
              <progress value={progress} max="100" />
            </div>
          ) : null}
          {error ? <p className="musicUploadModal__error">{error}</p> : null}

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
              {t('musicUi.upload.submit')}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}