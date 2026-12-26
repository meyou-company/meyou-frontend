import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { MUSIC_UPLOAD_STATUS_KEY } from '../../components/Music/musicTypes';
import { adminApi } from '../../services/adminApi';
import { getApiErrorCode, getApiErrorMessage } from '../../utils/getApiErrorMessage';
import { ConflictBadge, ConflictNotice } from './AdminConflict';
import AdminMusicActionModal from './AdminMusicActionModal';
import AdminTrackAudio from './AdminTrackAudio';
import { canDecide } from './adminMusicRules';
import { formatDate } from './adminUtils';

const STATUSES = ['OPEN', 'REVIEWING', 'RESOLVED', 'DISMISSED'];
const LIMIT = 20;
/** What a moderator can do next with a report. */
const NEXT = {
  OPEN: [
    ['REVIEWING', 'take'],
    ['RESOLVED', 'resolve'],
    ['DISMISSED', 'dismiss'],
  ],
  REVIEWING: [
    ['RESOLVED', 'resolve'],
    ['DISMISSED', 'dismiss'],
  ],
  RESOLVED: [['OPEN', 'reopen']],
  DISMISSED: [['OPEN', 'reopen']],
};

function ReportCard({ report, saving, onStatus, onBlock }) {
  const { t } = useTranslation();
  const [note, setNote] = useState('');
  const { track } = report;
  const undecided = report.status === 'OPEN' || report.status === 'REVIEWING';
  const statusKey = MUSIC_UPLOAD_STATUS_KEY[track.moderationStatus];

  return (
    <li className="adminMusic__row" data-testid={`music-report-${report.id}`}>
      <div>
        <strong>
          {t(`admin.music.reports.reasons.${report.reason}`, { defaultValue: report.reason })}
        </strong>{' '}
        <span className={`adminStatus adminStatus--${report.status}`}>
          {t(`admin.music.reports.status.${report.status}`, { defaultValue: report.status })}
        </span>
        <br />
        <small>
          {formatDate(report.createdAt)} · {t('uiText.reporter')}:{' '}
          {report.reporter?.username
            ? `@${report.reporter.username}`
            : t('admin.music.reports.guest')}
          {report.contactEmail
            ? ` · ${t('admin.music.reports.contact')}: ${report.contactEmail}`
            : ''}
        </small>
        {report.details ? <p>{report.details}</p> : null}
        <p>
          {t('admin.music.reports.track')}: <strong>{track.title}</strong> — {track.artistName}
          <br />
          <small>
            {statusKey ? t(`musicUi.upload.status.${statusKey}`) : track.moderationStatus} ·{' '}
            {track.owner?.username ? `@${track.owner.username}` : track.ownerId}
          </small>
        </p>
        {report.resolutionNote ? <p>{report.resolutionNote}</p> : null}
        {track.hasAudio ? <AdminTrackAudio trackId={track.id} title={track.title} /> : null}
      </div>
      {report.conflictOfInterest ? (
        <div className="adminMusic__actions">
          <ConflictBadge t={t} />
          <ConflictNotice t={t} />
        </div>
      ) : (
        <div className="adminMusic__actions">
          {undecided ? (
            <label className="adminField">
              <span>{t('admin.music.reports.note')}</span>
              <textarea
                rows={2}
                maxLength={2000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          ) : null}
          {(NEXT[report.status] ?? []).map(([status, key]) => (
            <button
              key={status}
              type="button"
              className="adminBtn"
              disabled={saving}
              onClick={() => onStatus(report, status, note.trim())}
            >
              {t(`admin.music.reports.${key}`)}
            </button>
          ))}
          {canDecide(track, 'BLOCK') ? (
            <button
              type="button"
              className="adminBtn adminBtn--danger"
              disabled={saving}
              onClick={() => onBlock(report)}
            >
              {t('admin.music.block')}
            </button>
          ) : null}
        </div>
      )}
    </li>
  );
}

/** Reports on user tracks. A report changes nothing by itself: the track is blocked only by a moderator. */
export default function AdminMusicReports() {
  const { t } = useTranslation();
  const [status, setStatus] = useState('OPEN');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [blocking, setBlocking] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.listMusicReports({
        status: status || undefined,
        page,
        limit: LIMIT,
      });
      setData({ items: res?.items ?? [], total: Number(res?.total ?? 0) });
    } catch (err) {
      // Keep the rows already shown: a failed load is not an empty queue.
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [status, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const items = data?.items ?? [];
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / LIMIT));

  const changeStatus = async (report, next, note) => {
    if (saving) return;
    setSaving(true);
    try {
      await adminApi.updateMusicReportStatus(report.id, next, note);
      toast.success(t('admin.contentReports.updated'));
      // The last row of a page leaves this filter: step back instead of showing an empty page.
      if (status && items.length === 1 && page > 1) setPage((p) => p - 1);
      else await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const block = async (reason) => {
    const { track } = blocking;
    try {
      await adminApi.moderateMusicTrack(track.id, 'BLOCK', reason, track.updatedAt);
    } catch (err) {
      if (getApiErrorCode(err) !== 'MUSIC_UPLOAD_STATE') throw err;
      toast.error(t('admin.music.changed'));
    }
    setBlocking(null);
    await load();
  };

  return (
    <>
      <p>{t('admin.music.reports.hint')}</p>
      <div className="adminToolbar__filters">
        {['', ...STATUSES].map((id) => (
          <button
            key={id || 'all'}
            type="button"
            aria-pressed={status === id}
            className={`adminFilterBtn${status === id ? ' is-active' : ''}`}
            onClick={() => {
              setStatus(id);
              setPage(1);
            }}
          >
            {id ? t(`admin.music.reports.status.${id}`) : t('uiText.all')}
          </button>
        ))}
      </div>
      {error ? (
        <p className="adminMusic__error" role="alert">
          {error}{' '}
          <button type="button" className="adminBtn" onClick={() => void load()}>
            {t('common.refresh')}
          </button>
        </p>
      ) : null}
      {loading && !data ? <p>{t('common.loading')}</p> : null}
      {data && !items.length && !loading && !error ? (
        <div className="adminEmpty">{t('admin.contentReports.empty')}</div>
      ) : null}
      <ul className="adminMusic__list">
        {items.map((report) => (
          <ReportCard
            key={report.id}
            report={report}
            saving={saving}
            onStatus={changeStatus}
            onBlock={setBlocking}
          />
        ))}
      </ul>
      {data?.total ? (
        <div className="adminPagination">
          <span>
            {t('uiText.page')} {page} / {totalPages} · {data.total} {t('uiText.total')}
          </span>
          <div className="adminPagination__actions">
            <button
              type="button"
              className="adminBtn"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => p - 1)}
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
      ) : null}
      {blocking ? (
        <AdminMusicActionModal
          pending={{ track: blocking.track, action: 'BLOCK' }}
          onClose={() => setBlocking(null)}
          onConfirm={block}
        />
      ) : null}
    </>
  );
}
