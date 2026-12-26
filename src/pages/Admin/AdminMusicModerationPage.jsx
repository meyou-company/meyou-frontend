import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { adminApi } from '../../services/adminApi';
import { getApiErrorCode, getApiErrorMessage } from '../../utils/getApiErrorMessage';
import { MUSIC_UPLOAD_STATUS_KEY } from '../../components/Music/musicTypes';
import AdminMusicActionModal from './AdminMusicActionModal';
import { canDecide } from './adminMusicRules';
import AdminMusicReports from './AdminMusicReports';
import AdminTrackAudio from './AdminTrackAudio';
import { ConflictBadge } from './AdminConflict';

const STATUS_FILTERS = ['', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'BLOCKED'];
const LIMIT = 30;
function TracksQueue() {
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
    const { track, action } = pending;
    try {
      await adminApi.moderateMusicTrack(track.id, action, reason, track.updatedAt);
    } catch (err) {
      if (getApiErrorCode(err) !== 'MUSIC_UPLOAD_STATE') throw err;
      // The owner or another moderator changed the track: show it as it is now before a new decision.
      toast.error(t('admin.music.changed'));
    }
    setPending(null);
    // The last row of a page may leave this filter: step back instead of showing an empty page.
    if (items.length === 1 && page > 1) setPage((p) => p - 1);
    else await load();
  };

  return (
    <>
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
        <button type="button" className="adminBtn" onClick={() => void load()}>
          {t('common.refresh', { defaultValue: 'Refresh' })}
        </button>
      </div>
      {error ? <p className="adminMusic__error">{error}</p> : null}
      {loading ? <p>{t('musicUi.loading')}</p> : null}
      <ul className="adminMusic__list">
        {items.map((row) => (
          <li key={row.id} className="adminMusic__row">
            <div>
              {row.coverUrl ? (
                <img className="adminMusic__cover" src={row.coverUrl} alt="" />
              ) : null}
              <strong>{row.title}</strong> — {row.artistName}
              <br />
              <small>
                {statusLabel(row.moderationStatus)} · {row.rightsStatus} ·{' '}
                {row.owner?.username || row.ownerId}
              </small>
              {row.rejectionReason ? <p>{row.rejectionReason}</p> : null}
              {row.hasAudio ? <AdminTrackAudio trackId={row.id} title={row.title} /> : null}
            </div>
            {row.conflictOfInterest ? (
              <div className="adminMusic__actions">
                <ConflictBadge t={t} />
                <small>{t('admin.conflict.musicNotice')}</small>
              </div>
            ) : (
              <div className="adminMusic__actions">
                {canDecide(row, 'APPROVE') ? (
                  <button
                    type="button"
                    className="adminBtn adminBtn--primary"
                    onClick={() => setPending({ track: row, action: 'APPROVE' })}
                  >
                    {t('admin.music.approve', { defaultValue: 'Approve' })}
                  </button>
                ) : null}
                {canDecide(row, 'REJECT') ? (
                  <button
                    type="button"
                    className="adminBtn"
                    onClick={() => setPending({ track: row, action: 'REJECT' })}
                  >
                    {t('admin.music.reject', { defaultValue: 'Reject' })}
                  </button>
                ) : null}
                {canDecide(row, 'BLOCK') ? (
                  <button
                    type="button"
                    className="adminBtn adminBtn--danger"
                    onClick={() => setPending({ track: row, action: 'BLOCK' })}
                  >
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
        <AdminMusicActionModal
          pending={pending}
          onClose={() => setPending(null)}
          onConfirm={confirm}
        />
      ) : null}
    </>
  );
}

const TABS = ['tracks', 'reports'];

/** Music moderation: the tracks by status and the reports on them. */
export default function AdminMusicModerationPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState('tracks');
  return (
    <div className="adminMusic">
      <h1>{t('admin.music.title', { defaultValue: 'Music moderation' })}</h1>
      <div className="adminToolbar__filters" role="tablist">
        {TABS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`adminFilterBtn${tab === id ? ' is-active' : ''}`}
            onClick={() => setTab(id)}
          >
            {t(`admin.music.tabs.${id}`)}
          </button>
        ))}
      </div>
      {tab === 'tracks' ? <TracksQueue /> : <AdminMusicReports />}
    </div>
  );
}
