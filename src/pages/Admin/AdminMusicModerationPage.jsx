import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adminApi } from '../../services/adminApi';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import { MUSIC_UPLOAD_STATUS_KEY } from '../../components/Music/musicTypes';
import { ConflictBadge } from './AdminConflict';
import { useEscapeClose } from '../../hooks/useEscapeClose';

const STATUS_FILTERS = ['', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'BLOCKED'];
const LIMIT = 30;
const REASON_MIN = 3;
const CONFIRM_KEY = {
  APPROVE: 'admin.music.confirmApprove',
  REJECT: 'admin.music.confirmReject',
  BLOCK: 'admin.music.confirmBlock',
};

/** Confirmation of a moderation decision; reject and block need a reason (stored in the moderation log). */
function MusicActionModal({ pending, onClose, onConfirm }) {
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

export default function AdminMusicModerationPage() {
  const { t } = useTranslation();
  const statusLabel = (value) =>
    MUSIC_UPLOAD_STATUS_KEY[value]
      ? t(`musicUi.upload.status.${MUSIC_UPLOAD_STATUS_KEY[value]}`)
      : value;
  const [status, setStatus] = useState('PENDING_REVIEW');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(null);

  const totalPages = useMemo(() => Math.max(1, Math.ceil(total / LIMIT)), [total]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.listMusicTracks({
        status: status || undefined,
        q: query || undefined,
        page,
        limit: LIMIT,
      });
      setItems(res.items ?? []);
      setTotal(Number(res.total ?? 0));
    } catch (err) {
      // A failed load keeps the rows already shown (a network error must not empty the list).
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [query, status, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(q.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [q]);

  const confirm = async (reason) => {
    await adminApi.moderateMusicTrack(pending.track.id, pending.action, reason);
    setPending(null);
    // The last row of a page may leave this filter: step back instead of showing an empty page.
    if (items.length === 1 && page > 1) setPage((p) => p - 1);
    else await load();
  };

  return (
    <div className="adminMusic">
      <h1>{t('admin.music.title', { defaultValue: 'Music moderation' })}</h1>
      <div className="adminMusic__filters">
        <select
          aria-label={t('uiText.status')}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          {STATUS_FILTERS.map((s) => (
            <option key={s || 'all'} value={s}>
              {s ? statusLabel(s) : t('admin.music.allStatuses', { defaultValue: 'All' })}
            </option>
          ))}
        </select>
        <input
          type="search"
          value={q}
          maxLength={100}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('admin.music.search', { defaultValue: 'Search title or artist' })}
        />
        <button type="button" onClick={() => void load()}>
          {t('common.refresh', { defaultValue: 'Refresh' })}
        </button>
      </div>
      {error ? <p className="adminMusic__error">{error}</p> : null}
      {loading ? <p>{t('musicUi.loading')}</p> : null}
      <ul className="adminMusic__list">
        {items.map((row) => (
          <li key={row.id} className="adminMusic__row">
            <div>
              <strong>{row.title}</strong> — {row.artistName}
              <br />
              <small>
                {statusLabel(row.moderationStatus)} · {row.rightsStatus} ·{' '}
                {row.owner?.username || row.ownerId}
              </small>
              {row.rejectionReason ? <p>{row.rejectionReason}</p> : null}
            </div>
            {row.conflictOfInterest ? (
              <div className="adminMusic__actions">
                <ConflictBadge t={t} />
                <small>{t('admin.conflict.musicNotice')}</small>
              </div>
            ) : (
              <div className="adminMusic__actions">
                {row.moderationStatus === 'PENDING_REVIEW' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setPending({ track: row, action: 'APPROVE' })}
                    >
                      {t('admin.music.approve', { defaultValue: 'Approve' })}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPending({ track: row, action: 'REJECT' })}
                    >
                      {t('admin.music.reject', { defaultValue: 'Reject' })}
                    </button>
                  </>
                ) : null}
                {row.moderationStatus !== 'BLOCKED' ? (
                  <button type="button" onClick={() => setPending({ track: row, action: 'BLOCK' })}>
                    {t('admin.music.block', { defaultValue: 'Block' })}
                  </button>
                ) : null}
              </div>
            )}
          </li>
        ))}
      </ul>

      <div className="adminPagination">
        <span>
          {t('uiText.page')} {page} / {totalPages} · {total} {t('uiText.total')}
        </span>
        <div className="adminPagination__actions">
          <button
            type="button"
            className="adminBtn"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            {t('uiText.previous')}
          </button>
          <button
            type="button"
            className="adminBtn"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => p + 1)}
          >
            {t('uiText.next')}
          </button>
        </div>
      </div>

      {pending ? (
        <MusicActionModal pending={pending} onClose={() => setPending(null)} onConfirm={confirm} />
      ) : null}
    </div>
  );
}
