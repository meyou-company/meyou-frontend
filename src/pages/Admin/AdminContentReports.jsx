import { useTranslation } from 'react-i18next';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { adminApi } from '../../services/adminApi';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import {
  auditActorName,
  auditChangesText,
  formatDate,
  formatUserLabel,
  formatUserSubline,
  profilePath,
} from './adminUtils';
import { ConflictBadge, ConflictNotice } from './AdminConflict';
import AdminEvidence from './AdminEvidence';
import AdminContentActions, { ModerationState } from './AdminContentActions';
import { clickableRow } from '../../utils/clickableRow';
import { useEscapeClose } from '../../hooks/useEscapeClose';

const STATUS_FILTERS = ['ALL', 'PENDING', 'REVIEWED', 'DISMISSED'];
const LIMIT = 20;

/**
 * What differs between the queues. Post and comment reports (FINAL-RELEASE-BLOCKERS-01B) carry a reason code plus
 * the reporter's description, and their review history is read from the audit log (`audit`: report / content target).
 */
const KINDS = {
  stories: { subtitle: 'admin.contentReports.storiesSubtitle' },
  messages: { subtitle: 'admin.contentReports.messagesSubtitle' },
  posts: {
    subtitle: 'admin.contentReports.postsSubtitle',
    reasonCode: true,
    audit: { report: 'POST_REPORT', content: 'POST' },
  },
  comments: {
    subtitle: 'admin.contentReports.commentsSubtitle',
    reasonCode: true,
    audit: { report: 'COMMENT_REPORT', content: 'COMMENT' },
  },
  /** Answers of Luna: the author is the AI, nobody else sees them, so there is no action besides the status. */
  'luna-messages': {
    subtitle: 'admin.contentReports.lunaSubtitle',
    reasonCode: true,
    audit: { report: 'LUNA_MESSAGE_REPORT' },
    author: 'admin.contentReports.lunaAuthor',
    gone: 'admin.contentReports.lunaGone',
  },
};
const HISTORY_LIMIT = 50;

function kindConfig(kind) {
  return KINDS[kind] ?? KINDS.stories;
}

/** A reason code of a post / comment report is localized; story and message reports carry free text. */
function reasonText(t, kind, reason) {
  if (!reason) return '—';
  return kindConfig(kind).reasonCode
    ? t(`posts.report.reasons.${reason}`, { defaultValue: reason })
    : reason;
}

function authorLabel(t, kind, report) {
  const { author } = kindConfig(kind);
  return author ? t(author) : formatUserLabel(report.author);
}

/** A post / comment that is gone answers only `{ id, state }`: nothing else to show. */
function isGone(kind, c) {
  if (c.state === 'UNAVAILABLE') return true;
  return Boolean(kindConfig(kind).reasonCode && c.state && c.state !== 'ACTIVE');
}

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
function stateLabel(t, kind, c) {
  if (c.state === 'DELETED' && kindConfig(kind).gone) return t(kindConfig(kind).gone);
  if (c.moderation?.state === 'REMOVED' || c.state === 'REMOVED') {
    return t('admin.contentActions.state.REMOVED');
  }
  return t(`admin.contentReports.state.${c.state}`, { defaultValue: c.state });
}

function ContentSummary({ kind, report }) {
  const { t } = useTranslation();
  const c = report.content ?? {};
  const state = stateLabel(t, kind, c);
  if (isGone(kind, c)) return <em>{state}</em>;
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

/** A post: its text, audience, media kinds (no links: media open through the evidence) and flags. */
function PostDetails({ c, state }) {
  const { t } = useTranslation();
  const media = (c.media ?? []).map((m) =>
    t(`admin.contentReports.mediaType.${m.kind}`, { defaultValue: m.kind })
  );
  const flags = [
    c.isRepost ? t('admin.contentReports.flags.repost') : null,
    c.edited ? t('admin.contentReports.flags.edited') : null,
    c.hasMusic ? t('admin.contentReports.flags.music') : null,
  ].filter(Boolean);
  return (
    <div className="adminReportContent" data-testid="report-content-post">
      <strong>{state}</strong>
      <p>{c.text?.trim() ? c.text : t('admin.contentReports.noText')}</p>
      <small>
        {t('admin.contentReports.visibility.label')}:{' '}
        {t(`admin.contentReports.visibility.${c.visibility}`, { defaultValue: c.visibility })}
      </small>
      {media.length ? (
        <small>
          {t('admin.contentReports.mediaLabel')}: {media.join(', ')} ·{' '}
          {t('admin.contentReports.mediaInEvidence')}
        </small>
      ) : null}
      {flags.length ? <small>{flags.join(' · ')}</small> : null}
      <small>
        {t('uiText.date')}: {formatDate(c.createdAt)}
      </small>
    </div>
  );
}

/** A comment, a reply or an answer of Luna (`label`): its text only, never the rest of the thread. */
function CommentDetails({ c, state, label }) {
  const { t } = useTranslation();
  return (
    <div className="adminReportContent" data-testid="report-content-comment">
      <strong>{state}</strong>
      <p>{c.text?.trim() ? c.text : t('admin.contentReports.noText')}</p>
      <small>
        {label ??
          t(c.isReply ? 'admin.contentReports.flags.reply' : 'admin.contentReports.flags.comment')}
      </small>
      <small>
        {t('uiText.date')}: {formatDate(c.createdAt)}
      </small>
    </div>
  );
}

function ContentDetails({ kind, report }) {
  const { t } = useTranslation();
  const c = report.content ?? {};
  const state = stateLabel(t, kind, c);
  if (isGone(kind, c)) {
    return <div className="adminReportContent">{state}</div>;
  }
  if (kind === 'posts') return <PostDetails c={c} state={state} />;
  if (kind === 'comments') return <CommentDetails c={c} state={state} />;
  if (kind === 'luna-messages') {
    return <CommentDetails c={c} state={state} label={t('admin.contentReports.lunaAnswer')} />;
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

/**
 * Review history of a post / comment report: the audit entries of the report itself and of the actions on its
 * content (newest first). Read-only; the audit log stays the source of truth.
 */
function ReportHistory({ audit, report }) {
  const { t } = useTranslation();
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const contentId = report.content?.id ?? null;
  const moderationState = report.content?.moderation?.state ?? report.content?.state ?? null;

  useEffect(() => {
    let cancelled = false;
    const targets = [
      { targetType: audit.report, targetId: report.id },
      ...(contentId && audit.content ? [{ targetType: audit.content, targetId: contentId }] : []),
    ];
    (async () => {
      try {
        const pages = await Promise.all(
          targets.map((q) => adminApi.listAuditLog({ ...q, page: 1, limit: HISTORY_LIMIT }))
        );
        if (cancelled) return;
        const seen = new Set();
        const merged = pages
          .flatMap((p) => (Array.isArray(p?.items) ? p.items : []))
          .filter((row) => (seen.has(row.id) ? false : seen.add(row.id)))
          .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        setRows(merged);
        setFailed(false);
      } catch {
        // Keep the rows already shown: a failed load is not an empty history.
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Reload after a decision: the status or the content state changes.
  }, [audit.report, audit.content, report.id, report.status, contentId, moderationState]);

  return (
    <section className="adminReportHistory" data-testid="report-history">
      <h3>{t('admin.contentReports.history.title')}</h3>
      {failed ? (
        <p className="adminContentActions__hint" role="alert">
          {t('admin.contentReports.history.loadError')}
        </p>
      ) : null}
      {rows === null ? (
        failed ? null : <p className="adminContentActions__hint">{t('common.loading')}</p>
      ) : rows.length === 0 ? (
        <p className="adminContentActions__hint">{t('admin.contentReports.history.empty')}</p>
      ) : (
        <ul className="adminReportHistory__list">
          {rows.map((row) => {
            const changes = auditChangesText(t, row);
            return (
              <li key={row.id} data-testid={`report-history-${row.id}`}>
                <strong>
                  {t(`admin.audit.actions.${row.action}`, { defaultValue: row.action })}
                  {row.result === 'DENIED' ? ` · ${t('admin.audit.resultDenied')}` : ''}
                </strong>
                <small>
                  {formatDate(row.createdAt)} · {auditActorName(row)}
                  {changes ? ` · ${changes}` : ''}
                </small>
                {row.reason ? <small className="adminAudit__reason">{row.reason}</small> : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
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
            <strong>{authorLabel(t, kind, report)}</strong>
            <small>{formatUserSubline(report.author)}</small>
          </div>
          <div className="adminDetailRow">
            <span>{t('uiText.reason')}</span>
            <strong>{reasonText(t, kind, report.reason)}</strong>
          </div>
          {kindConfig(kind).reasonCode ? (
            <div className="adminDetailRow">
              <span>{t('admin.contentReports.reporterDetails')}</span>
              <strong className="adminReportDetailsText">
                {report.details?.trim() ? report.details : '—'}
              </strong>
            </div>
          ) : null}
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
        {kindConfig(kind).audit ? <ReportHistory audit={kindConfig(kind).audit} report={report} /> : null}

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

/** Queue of story, message, post, comment or Luna answer reports. `userId` keeps the filter of the user card (reporter or author). */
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
      <p>{t(kindConfig(kind).subtitle)}</p>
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
                      <strong>{authorLabel(t, kind, report)}</strong>
                      <small>{formatUserSubline(report.author)}</small>
                    </div>
                  </td>
                  <td>{reasonText(t, kind, report.reason)}</td>
                  <td>
                    <ContentSummary kind={kind} report={report} />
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
