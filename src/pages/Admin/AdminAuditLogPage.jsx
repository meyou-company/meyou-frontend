import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adminApi } from '../../services/adminApi';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';

/** Values of the Backend enums `AdminAuditAction` / `AdminAuditTarget` (labels: `admin.audit.actions.*`, `.targets.*`). */
const AUDIT_ACTIONS = [
  'REPORT_STATUS_CHANGED',
  'USER_WARNED',
  'USER_SUSPENDED',
  'USER_UNSUSPENDED',
  'MUSIC_APPROVED',
  'MUSIC_REJECTED',
  'MUSIC_BLOCKED',
  'FEEDBACK_STATUS_CHANGED',
  'EVIDENCE_VIEWED',
  'EVIDENCE_MEDIA_OPENED',
  'EVIDENCE_HOLD_SET',
  'EARLY_ACCESS_DELETED',
  'BETA_INVITATION_CREATED',
  'BETA_INVITATION_RESENT',
  'BETA_INVITATION_REVOKED',
  'ACTION_DENIED',
];
const AUDIT_TARGETS = [
  'USER',
  'USER_REPORT',
  'STORY_REPORT',
  'MESSAGE_REPORT',
  'MUSIC_TRACK',
  'FEEDBACK',
  'EVIDENCE',
  'EARLY_ACCESS',
  'BETA_INVITATION',
];
const LIMIT = 30;

function actorName(row) {
  if (!row.actor) return '—';
  const full = [row.actor.firstName, row.actor.lastName].filter(Boolean).join(' ');
  return row.actor.username ? `@${row.actor.username}` : full || '—';
}

/** Short readable summary of `changes`: `from → to`, the suspension end, the refused attempt. */
function auditChangesText(t, row) {
  const c = row.changes || {};
  const parts = [];
  if (c.from || c.to) parts.push(`${c.from ?? '—'} → ${c.to ?? '—'}`);
  if (c.until) parts.push(t('admin.audit.until', { date: new Date(c.until).toLocaleString() }));
  if (c.denied) {
    parts.push(
      t('admin.audit.deniedReason', {
        reason: t(`admin.audit.denied.${c.denied}`, { defaultValue: c.denied }),
      }),
    );
  }
  if (c.attempted) {
    parts.push(t(`admin.audit.actions.${c.attempted}`, { defaultValue: c.attempted }));
  }
  return parts.join(' · ');
}

/** Admin audit log: read-only, newest first, filters and pages. Rows cannot be edited or deleted anywhere. */
export default function AdminAuditLogPage() {
  const { t } = useTranslation();
  const [action, setAction] = useState('');
  const [targetType, setTargetType] = useState('');
  const [targetInput, setTargetInput] = useState('');
  const [targetId, setTargetId] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [integrity, setIntegrity] = useState(null);
  const [checking, setChecking] = useState(false);

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil(Number(data?.total ?? 0) / LIMIT)),
    [data],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(
        await adminApi.listAuditLog({
          action: action || undefined,
          targetType: targetType || undefined,
          targetId: targetId || undefined,
          page,
          limit: LIMIT,
        }),
      );
    } catch (err) {
      // Keep the rows already shown on a failed load.
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [action, targetType, targetId, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const value = targetInput.trim();
    // Only a full id filters (the API takes a UUID); a partial one waits.
    const timer = window.setTimeout(() => {
      const next = /^[0-9a-f-]{36}$/i.test(value) ? value : '';
      setTargetId((prev) => {
        if (prev !== next) setPage(1);
        return next;
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [targetInput]);

  const checkIntegrity = async () => {
    setChecking(true);
    try {
      setIntegrity(await adminApi.getAuditIntegrity());
    } catch (err) {
      setIntegrity({ error: getApiErrorMessage(err) });
    } finally {
      setChecking(false);
    }
  };

  const items = data?.items ?? [];

  return (
    <section className="adminPage adminAudit">
      <header className="adminPage__header">
        <h1>{t('admin.audit.title')}</h1>
        <p>{t('admin.audit.subtitle')}</p>
      </header>

      {data && data.enabled === false ? (
        <p className="adminConflictNotice" role="note" data-testid="admin-audit-disabled">
          {t('admin.audit.disabled')}
        </p>
      ) : null}

      <div className="adminToolbar">
        <div className="adminToolbar__filters">
          <select
            className="adminSelect"
            aria-label={t('admin.audit.filterAction')}
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t('admin.audit.allActions')}</option>
            {AUDIT_ACTIONS.map((a) => (
              <option key={a} value={a}>
                {t(`admin.audit.actions.${a}`)}
              </option>
            ))}
          </select>
          <select
            className="adminSelect"
            aria-label={t('admin.audit.filterTarget')}
            value={targetType}
            onChange={(e) => {
              setTargetType(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t('admin.audit.allTargets')}</option>
            {AUDIT_TARGETS.map((a) => (
              <option key={a} value={a}>
                {t(`admin.audit.targets.${a}`)}
              </option>
            ))}
          </select>
        </div>
        <input
          type="search"
          className="adminSearch"
          placeholder={t('admin.audit.targetIdPlaceholder')}
          value={targetInput}
          onChange={(e) => setTargetInput(e.target.value)}
        />
        <button
          type="button"
          className="adminBtn"
          onClick={() => void checkIntegrity()}
          disabled={checking}
          data-testid="admin-audit-integrity"
        >
          {t('admin.audit.checkIntegrity')}
        </button>
      </div>

      {integrity ? (
        <p
          className={integrity.ok ? 'adminAudit__ok' : 'adminConflictNotice'}
          role="status"
          data-testid="admin-audit-integrity-result"
        >
          {integrity.error
            ? integrity.error
            : integrity.ok
              ? t('admin.audit.integrityOk', { count: integrity.checked ?? 0 })
              : t('admin.audit.integrityBroken', { seq: integrity.atSeq ?? '—' })}
        </p>
      ) : null}

      {error ? <p className="adminMusic__error">{error}</p> : null}

      <div className="adminTableWrap">
        {loading && !data ? (
          <div className="adminEmpty">{t('common.loading')}</div>
        ) : items.length === 0 ? (
          <div className="adminEmpty">{t('admin.audit.empty')}</div>
        ) : (
          <table className="adminTable" data-testid="admin-audit-table">
            <thead>
              <tr>
                <th>{t('admin.audit.when')}</th>
                <th>{t('admin.audit.who')}</th>
                <th>{t('admin.audit.action')}</th>
                <th>{t('admin.audit.object')}</th>
                <th>{t('admin.audit.details')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr key={row.id} data-testid={`admin-audit-row-${row.id}`}>
                  <td>{new Date(row.createdAt).toLocaleString()}</td>
                  <td>
                    {actorName(row)}
                    <br />
                    <small>{t(`admin.audit.roles.${row.actorRole}`, { defaultValue: row.actorRole })}</small>
                  </td>
                  <td>
                    {t(`admin.audit.actions.${row.action}`, { defaultValue: row.action })}
                    {row.result === 'DENIED' ? (
                      <>
                        {' '}
                        <span className="adminStatus adminStatus--CONFLICT">
                          {t('admin.audit.resultDenied')}
                        </span>
                      </>
                    ) : null}
                  </td>
                  <td>
                    {t(`admin.audit.targets.${row.targetType}`, { defaultValue: row.targetType })}
                    <br />
                    <small className="adminAudit__id">{row.targetId}</small>
                  </td>
                  <td>
                    {auditChangesText(t, row)}
                    {row.reason ? <p className="adminAudit__reason">{row.reason}</p> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="adminPagination">
        <span>
          {t('uiText.page')} {page} / {totalPages} · {data?.total ?? 0} {t('uiText.total')}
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
    </section>
  );
}
