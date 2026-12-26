import { useTranslation } from 'react-i18next';
import { MusicIconUpload } from './MusicIcons';
import {
  MUSIC_UPLOAD_NOT_EDITABLE,
  MUSIC_UPLOAD_STATUS_KEY,
  musicUploadProblemKey,
} from './musicTypes';
import './MusicMyUploadsPanel.scss';

export default function MusicMyUploadsPanel({
  items,
  loading,
  onOpenUpload,
  onRefresh,
  onDelete,
  onResubmit,
  onEdit,
}) {
  const { t } = useTranslation();

  if (loading && !items.length) {
    return <div className="musicMyUploads musicMyUploads--loading">{t('musicUi.upload.loadingList')}</div>;
  }

  if (!items.length) {
    return (
      <div className="musicMyUploads musicMyUploads--empty">
        <p>{t('musicUi.upload.empty')}</p>
        <button type="button" className="musicMyUploads__cta" onClick={onOpenUpload}>
          <MusicIconUpload />
          {t('musicUi.upload.open')}
        </button>
      </div>
    );
  }

  return (
    <div className="musicMyUploads">
      <ul className="musicMyUploads__list">
        {items.map((row) => {
          const statusKey = MUSIC_UPLOAD_STATUS_KEY[row.moderationStatus] ?? 'processing';
          return (
            <li key={row.id} className="musicMyUploads__row">
              <div
                className="musicMyUploads__art"
                style={row.coverUrl ? { backgroundImage: `url(${row.coverUrl})` } : undefined}
                role="img"
                aria-hidden
              />
              <div className="musicMyUploads__meta">
                <div className="musicMyUploads__title">{row.title}</div>
                <div className="musicMyUploads__artist">{row.artistName}</div>
                <div className={`musicMyUploads__status musicMyUploads__status--${statusKey}`}>
                  {t(`musicUi.upload.status.${statusKey}`)}
                </div>
                {row.rejectionReason ? (
                  <div className="musicMyUploads__reason">{row.rejectionReason}</div>
                ) : null}
                {row.processingError ? (
                  <div className="musicMyUploads__reason">
                    {t(`musicUi.upload.problem.${musicUploadProblemKey(row.processingError)}`)}
                  </div>
                ) : null}
              </div>
              <div className="musicMyUploads__actions">
                <button type="button" onClick={() => onRefresh?.(row)}>
                  {t('musicUi.upload.actions.refresh')}
                </button>
                {MUSIC_UPLOAD_NOT_EDITABLE.has(row.moderationStatus) ? null : (
                  <button type="button" onClick={() => onEdit?.(row)}>
                    {t('musicUi.upload.actions.edit')}
                  </button>
                )}
                {row.moderationStatus === 'REJECTED' ? (
                  <button type="button" onClick={() => onResubmit?.(row)}>
                    {t('musicUi.upload.actions.resubmit')}
                  </button>
                ) : null}
                <button type="button" onClick={() => onDelete?.(row)}>
                  {t('musicUi.upload.actions.delete')}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}