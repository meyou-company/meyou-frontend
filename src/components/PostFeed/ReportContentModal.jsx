import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { lunaApi } from '../../services/lunaApi';
import { postsApi } from '../../services/postsApi';
import { getApiErrorCode } from '../../utils/getApiErrorMessage';
import { useEscapeClose } from '../../hooks/useEscapeClose';
import { CONTENT_REPORT_REASONS } from '../../constants/contentReportReasons';
import '../Messages/ForwardMessageModal.scss';
import './ReportContentModal.scss';

const DETAILS_MIN = 3;
const DETAILS_MAX = 1000;
const TITLES = {
  post: 'posts.report.titlePost',
  comment: 'posts.report.titleComment',
  luna: 'posts.report.titleLuna',
};

/** API error code → text key; anything else (network, 5xx, validation) is the generic text. */
function errorKey(error) {
  const status = error?.response?.status ?? error?.status;
  const code = getApiErrorCode(error);
  if (code === 'DUPLICATE_REPORT') return 'posts.report.errors.duplicate';
  if (code === 'RATE_LIMITED' || status === 429) return 'posts.report.errors.rateLimited';
  if (code === 'CANNOT_REPORT_SELF') return 'posts.report.errors.self';
  if (code === 'NOT_FOUND' || status === 404) return 'posts.report.errors.notFound';
  return 'posts.report.errors.generic';
}

/**
 * Report a post, a comment / reply (FINAL-RELEASE-BLOCKERS-01B) or an answer of Luna. `kind`: 'post' | 'comment' | 'luna'.
 * The author is never told who reported; the reporter gets only «sent».
 */
export default function ReportContentModal({ isOpen, kind = 'post', targetId, onClose }) {
  const { t } = useTranslation();
  const uid = useId();
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState('');
  const formRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setReason('');
      setDetails('');
      setSubmitting(false);
      setErrorText('');
    }
  }, [isOpen, targetId]);

  const open = Boolean(isOpen && targetId);
  useEscapeClose(open, onClose);
  useEffect(() => {
    if (open) formRef.current?.focus({ preventScroll: true });
  }, [open]);

  if (!open) return null;

  const trimmed = details.trim();
  // The API takes a description of 3..1000 characters; it is required for «Other».
  const detailsRequired = reason === 'OTHER';
  const detailsOk = trimmed
    ? trimmed.length >= DETAILS_MIN && trimmed.length <= DETAILS_MAX
    : !detailsRequired;
  const canSubmit = Boolean(reason) && detailsOk && !submitting;
  const titleId = `${uid}-title`;
  const detailsId = `${uid}-details`;
  const hintId = `${uid}-hint`;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    try {
      setSubmitting(true);
      setErrorText('');
      const payload = { reason, details: trimmed };
      if (kind === 'luna') await lunaApi.reportAnswer(targetId, payload);
      else if (kind === 'comment') await postsApi.reportComment(targetId, payload);
      else await postsApi.reportPost(targetId, payload);
      toast.success(t('posts.report.success'));
      onClose?.();
    } catch (err) {
      setErrorText(t(errorKey(err)));
    } finally {
      setSubmitting(false);
    }
  };

  const showShortHint = trimmed.length > 0 && trimmed.length < DETAILS_MIN;

  return createPortal(
    // React events bubble out of a portal to the card that rendered it: stop them here.
    <div
      className={`msgModalOverlay${kind === 'luna' ? ' reportContentOverlay--luna' : ''}`}
      role="presentation"
      onClick={(e) => {
        e.stopPropagation();
        onClose?.();
      }}
    >
      <form
        ref={formRef}
        tabIndex={-1}
        className="msgModal msgModal--report reportContentModal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        noValidate
      >
        <header className="msgModal__head">
          <h2 id={titleId}>
            {t(TITLES[kind] ?? TITLES.post)}
          </h2>
          <button
            type="button"
            className="msgModal__close"
            onClick={onClose}
            aria-label={t('common.close')}
          >
            ×
          </button>
        </header>

        <fieldset className="reportContentModal__reasons" disabled={submitting}>
          <legend className="msgModal__label">{t('posts.report.reasonLabel')}</legend>
          {CONTENT_REPORT_REASONS.map((code) => (
            <label
              key={code}
              className={`reportContentModal__reason${reason === code ? ' is-selected' : ''}`}
            >
              <input
                type="radio"
                name={`${uid}-reason`}
                value={code}
                checked={reason === code}
                onChange={() => {
                  setReason(code);
                  setErrorText('');
                }}
              />
              <span>{t(`posts.report.reasons.${code}`)}</span>
            </label>
          ))}
        </fieldset>

        <label className="msgModal__label reportContentModal__details" htmlFor={detailsId}>
          {detailsRequired ? t('posts.report.detailsRequired') : t('posts.report.detailsOptional')}
        </label>
        <textarea
          id={detailsId}
          className="msgModal__textarea"
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          placeholder={t('posts.report.detailsPlaceholder')}
          rows={3}
          maxLength={DETAILS_MAX}
          required={detailsRequired}
          aria-describedby={hintId}
          disabled={submitting}
        />
        <div className="reportContentModal__meta" id={hintId}>
          <span>{showShortHint ? t('posts.report.detailsShort', { min: DETAILS_MIN }) : ''}</span>
          <span>
            {details.length} / {DETAILS_MAX}
          </span>
        </div>

        <p className="msgModal__hint reportContentModal__privacy">{t(kind === 'luna' ? 'posts.report.privacyLuna' : 'posts.report.privacy')}</p>

        {errorText ? (
          <p className="reportContentModal__error" role="alert">
            {errorText}
          </p>
        ) : null}

        <button
          type="submit"
          className="msgModal__submit"
          disabled={!canSubmit}
          aria-busy={submitting || undefined}
        >
          {submitting ? t('posts.report.sending') : t('posts.report.submit')}
        </button>
      </form>
    </div>,
    document.body,
  );
}
