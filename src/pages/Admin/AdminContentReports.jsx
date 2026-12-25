import { useTranslation } from 'react-i18next';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { adminApi } from '../../services/adminApi';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import { formatDate, formatUserLabel, formatUserSubline, profilePath } from './adminUtils';
import { ConflictBadge, ConflictNotice } from './AdminConflict';
import AdminEvidence from './AdminEvidence';
import AdminContentActions, { ModerationState } from './AdminContentActions';
import { clickableRow } from '../../utils/clickableRow';
import { useEscapeClose } from '../../hooks/useEscapeClose';

const STATUS_FILTERS = ['ALL', 'PENDING', 'REVIEWED', 'DISMISSED'];
const LIMIT = 20;

function StatusBadge({ status }) {
  const { t } = useTranslation();
  return (
    <span className={`adminStatus adminStatus--${status}`}>
      {t(`admin.contentReports.status.${status}`, { defaultValue: status })}
    </span>
  );
}

/** One line about the reported item: its state, then its text (never other messages of the chat). */
/** Deleted by an admin (STAGE-02 G) is not «deleted by the author»: the API keeps `state` for older apps. */
function stateLabel(t, c) {
  if (c.moderation?.state === 'REMOVED') return t('admin.contentActions.state.REMOVED');
  return t(`admin.contentReports.state.${c.state}`, { defaultValue: c.state });
}

function ContentSummary({ report }) {
  const { t } = useTranslation();
  const c = report.content ?? {};
  const state = stateLabel(t, c);
  if (c.state === 'UNAVAILABLE') return <em>{state}</em>;
  const text = c.text?.trim() ? c.text : null;
  return (
    <div className="adminUserCell">
      <strong>{text ? text.slice(0, 120) : t('admin.contentReports.noText')}</strong>
      <small>{state}</small>
      {c.moderation?.state === 'HIDDEN' ? (
        <ModerationState moderation={c.moderation} />
      ) : null}
    </div>
  );
}

function ContentDetails({ kind, report }) {
  const { t } = useTranslation();
  const c = report.content ?? {};
  const state = stateLabel(t, c);
  if (c.state === 'UNAVAILABLE') {
    return <div className="adminReportContent">{state}</div>;
  }
  const media =
    kind === 'stories'
      ? [t(`admin.contentReports.mediaType.${c.mediaType}`, { defaultValue: c.mediaType })]
      : (c.attachments ?? []).map((a) =>
          t(`admin.contentReports.mediaType.${a.kind}`, { defaultValue: a.kind })
        );
  return (
    <div className="adminReportContent">
      <strong>{state}</strong>
      <p>{c.text?.trim() ? c.text : t('admin.contentReports.noText')}</p>
      {media.length ? (
        <small>
          {kind === 'stories'
            ? t('admin.contentReports.mediaLabel')
            : t('admin.contentReports.attachments')}
          : {media.join(', ')} ·{' '}
          {c.mediaRemoved
            ? t('admin.contentReports.mediaRemoved')
            : t('admin.contentReports.mediaNotShown')}
        </small>
      ) : null}
      {kind === 'stories' ? (
        <small>
          {t('admin.contentReports.visibility.label')}:{' '}
          {t(`admin.contentReports.visibility.${c.visibility}`, { defaultValue: c.visibility })} ·{' '}
          {t('admin.contentReports.expiresAt')}: {formatDate(c.expiresAt)}
        </small>
      ) : (
        <small>
          {t('admin.contentReports.conversation.label')}:{' '}
          {t(`admin.contentReports.conversation.${c.conversationType}`, {
            defaultValue: c.conversationType,
          })}
        </small>
      )}
      <small>
        {t('uiText.date')}: {formatDate(c.createdAt)}
      </small>
    </div>
  );
}

function ContentReportModal({ kind, report, onClose, onUpdated, onStale }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [confirmDismiss, setConfirmDismiss] = useState(false);
  // An API from before STAGE-02 G sends no `actions`: the old status buttons stay as they were.
  const withActions = Array.isArray(report.actions);

  useEscapeClose(!saving, onClose);

  const updateStatus = async (status) => {
    if (saving) return;
    try {
      setSaving(true);
      const updated = await adminApi.updateContentReportStatus(kind, report.id, status);
      toast.success(t('admin.contentReports.updated'));
      onUpdated?.(updated);
    } catch (error) {
      toast.error(getApiErrorMessage(error) || t('adminAudit.updateError'));
    } finally {
      setSaving(false);
      setConfirmDismiss(false);
    }
  };

  return (
    <div className="adminModalBackdrop" onClick={saving ? undefined : onClose} role="presentation">
      <div
        className="adminModal"
        role="dialog"
        aria-modal="true"
        aria-label={t('admin.contentReports.details')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="adminModal__header">
          <h2>{t('admin.contentReports.details')}</h2>
          <button
            type="button"
            className="adminModal__close"
            onClick={onClose}
            aria-label={t('uiText.close')}
          >
            ×
          </button>
        </div>

        <div className="adminDetailGrid">
          <div className="adminDetailRow">
            <span>{t('uiText.status')}</span>
            <strong>
              <StatusBadge status={report.status} />
            </strong>
          </div>
          <div className="adminDetailRow">
            <span>{t('uiText.date')}</span>
            <strong>{formatDate(report.createdAt)}</strong>
          </div>
          <div className="adminDetailRow">
            <span>{t('uiText.reporter')}</span>
            <strong>{formatUserLabel(report.reporter)}</strong>
            <small>{formatUserSubline(report.reporter)}</small>
          </div>
          <div className="adminDetailRow">
            <span>{t('admin.contentReports.author')}</span>
            <strong>{formatUserLabel(report.author)}</strong>
            <small>{formatUserSubline(report.author)}</small>
          </div>
          <div className="adminDetailRow">
            <span>{t('uiText.reason')}</span>
            <strong>{report.reason}</strong>
          </div>
        </div>

        <h3>{t('admin.contentReports.content')}</h3>
        <ContentDetails kind={kind} report={report} />
        <AdminEvidence
          summary={report.evidence}
          conflictOfInterest={report.conflictOfInterest}
        />
        {withActions ? (
          <AdminContentActions
            kind={kind}
            report={report}
            onUpdated={onUpdated}
            onStale={onStale}
          />
        ) : null}

        {confirmDismiss ? <p>{t('admin.contentReports.confirmDismiss')}</p> : null}
        <div className="adminModal__actions">
          {report.author ? (
            <button
              type="button"
              className="adminBtn"
              onClick={() => navigate(profilePath(report.author))}
            >
              {t('uiText.view_profile')}
            </button>
          ) : null}
          {report.conflictOfInterest ? null : (
            <>
              {report.status !== 'PENDING' ? (
                <button
                  type="button"
                  className="adminBtn"
                  disabled={saving}
                  onClick={() => updateStatus('PENDING')}
                >
                  {t('admin.contentReports.reopen')}
                </button>
              ) : null}
              <button
                type="button"
                className="adminBtn adminBtn--primary"
                disabled={saving || report.status === 'REVIEWED'}
                onClick={() => updateStatus('REVIEWED')}
              >
                {t('admin.contentReports.markReviewed')}
              </button>
              {/* With STAGE-02 G a report is dismissed with a reason in «Moderation actions». */}
              {withActions ? null : (
                <button
                  type="button"
                  className="adminBtn adminBtn--danger"
                  disabled={saving || report.status === 'DISMISSED'}
                  onClick={() =>
                    confirmDismiss ? updateStatus('DISMISSED') : setConfirmDismiss(true)
                  }
                >
                  {t('admin.contentReports.dismiss')}
                </button>
              )}
            </>
          )}
        </div>
        {report.conflictOfInterest ? <ConflictNotice t={t} /> : null}
      </div>
    </div>
  );
}

/** Queue of story or message reports. `userId` keeps the filter of the user card (reporter or author). */
export default function AdminContentReports({ kind, userId }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState('PENDING');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);

  const totalPages = useMemo(() => Math.max(1, Math.ceil(total / LIMIT)), [total]);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const data = await adminApi.listContentReports(kind, {
        status: status === 'ALL' ? undefined : status,
        userId: userId || undefined,
        page,
        limit: LIMIT,
      });
      setItems(Array.isArray(data?.items) ? data.items : []);
      setTotal(Number(data?.total ?? 0));
    } catch (error) {
      // Keep the rows already shown: a network error is not an empty queue.
      toast.error(getApiErrorMessage(error) || t('admin.contentReports.loadError'));
    } finally {
      setLoading(false);
    }
  }, [kind, status, userId, page, t]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setPage(1);
    setSelected(null);
  }, [kind, userId]);

  const open = async (report) => {
    try {
      setSelected(await adminApi.getContentReport(kind, report.id));
    } catch (error) {
      toast.error(getApiErrorMessage(error) || t('adminAudit.openReportError'));
    }
  };

  const onUpdated = (updated) => {
    setSelected(updated);
    void load();
  };

  /** The action was refused because the report changed meanwhile: show it as it is now. */
  const onStale = async () => {
    void load();
    if (!selected) return;
    try {
      setSelected(await adminApi.getContentReport(kind, selected.id));
    } catch {
      // Keep what is shown; the next open reloads it.
    }
  };

  return (
    <>
      <p>
        {kind === 'stories'
          ? t('admin.contentReports.storiesSubtitle')
          : t('admin.contentReports.messagesSubtitle')}
      </p>
      <div className="adminToolbar">
        <div className="adminToolbar__filters">
          {STATUS_FILTERS.map((id) => (
            <button
              key={id}
              type="button"
              className={`adminFilterBtn${status === id ? ' is-active' : ''}`}
              onClick={() => {
                setStatus(id);
                setPage(1);
              }}
            >
              {id === 'ALL' ? t('uiText.all') : t(`admin.contentReports.status.${id}`)}
            </button>
          ))}
        </div>
      </div>

      <div className="adminTableWrap">
        {loading && items.length === 0 ? (
          <div className="adminEmpty">{t('common.loading')}</div>
        ) : items.length === 0 ? (
          <div className="adminEmpty">{t('admin.contentReports.empty')}</div>
        ) : (
          <table className="adminTable">
            <thead>
              <tr>
                <th>{t('uiText.status')}</th>
                <th>{t('uiText.date')}</th>
                <th>{t('uiText.reporter')}</th>
                <th>{t('admin.contentReports.author')}</th>
                <th>{t('uiText.reason')}</th>
                <th>{t('admin.contentReports.content')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((report) => (
                <tr key={report.id} {...clickableRow(() => open(report))}>
                  <td>
                    <StatusBadge status={report.status} />
                    {report.conflictOfInterest ? <ConflictBadge t={t} /> : null}
                  </td>
                  <td>{formatDate(report.createdAt)}</td>
                  <td>
                    <div className="adminUserCell">
                      <strong>{formatUserLabel(report.reporter)}</strong>
                      <small>{formatUserSubline(report.reporter)}</small>
                    </div>
                  </td>
                  <td>
                    <div className="adminUserCell">
                      <strong>{formatUserLabel(report.author)}</strong>
                      <small>{formatUserSubline(report.author)}</small>
                    </div>
                  </td>
                  <td>{report.reason}</td>
                  <td>
                    <ContentSummary report={report} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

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

      {selected ? (
        <ContentReportModal
          kind={kind}
          report={selected}
          onClose={() => setSelected(null)}
          onUpdated={onUpdated}
          onStale={onStale}
        />
      ) : null}
    </>
  );
}
