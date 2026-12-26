import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import { useEscapeClose } from '../../hooks/useEscapeClose';

const REASON_MIN = 3;
const CONFIRM_KEY = {
  APPROVE: 'admin.music.confirmApprove',
  REJECT: 'admin.music.confirmReject',
  BLOCK: 'admin.music.confirmBlock',
};

/** Confirmation of a moderation decision; reject and block need a reason (stored in the moderation log). */
export default function AdminMusicActionModal({ pending, onClose, onConfirm }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const needsReason = pending.action !== 'APPROVE';
  const label = {
    APPROVE: t('admin.music.approve'),
    REJECT: t('admin.music.reject'),
    BLOCK: t('admin.music.block'),
  }[pending.action];

  useEscapeClose(!submitting, onClose);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    if (needsReason && reason.trim().length < REASON_MIN) {
      setError(t('admin.music.reasonTooShort'));
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onConfirm(needsReason ? reason.trim() : undefined);
    } catch (err) {
      setError(getApiErrorMessage(err));
      setSubmitting(false);
    }
  };

  return (
    <div
      className="adminModalBackdrop"
      onClick={submitting ? undefined : onClose}
      role="presentation"
    >
      <form
        className="adminModal"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(event) => event.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="adminModal__header">
          <h2>{label}</h2>
          <button
            type="button"
            className="adminModal__close"
            onClick={onClose}
            disabled={submitting}
            aria-label={t('common.close')}
          >
            ×
          </button>
        </div>
        <p>{t(CONFIRM_KEY[pending.action], { title: pending.track.title })}</p>
        {needsReason ? (
          <label className="adminField">
            <span>{t('admin.music.reasonRequired')}</span>
            <textarea
              required
              minLength={REASON_MIN}
              maxLength={2000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={4}
            />
          </label>
        ) : null}
        {error ? <p className="adminMusic__error">{error}</p> : null}
        <div className="adminModal__actions">
          <button type="button" className="adminBtn" onClick={onClose} disabled={submitting}>
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            className={`adminBtn ${needsReason ? 'adminBtn--danger' : 'adminBtn--primary'}`}
            disabled={submitting}
          >
            {label}
          </button>
        </div>
      </form>
    </div>
  );
}
