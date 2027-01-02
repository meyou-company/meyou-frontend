import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useLoad } from '../../hooks/useLoad';
import { adminApi } from '../../services/adminApi';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import { shortId } from '../../utils/wallet';
import { ConflictBadge } from './AdminConflict';
import { formatDate, formatUserLabel } from './adminUtils';

const LIMIT = 20;
const FILTERS = ['ALL', 'ACTIVE', 'SUSPENDED', 'ENDED', 'APPEALS'];
const DAY_MS = 86_400_000;
const isOpen = (appeal) => appeal?.status === 'NEW' || appeal?.status === 'IN_PROGRESS';

/**
 * Paid VIP access: suspend (always with an end), restore, end, allow a new purchase. The server decides what fits
 * (`actions`), writes the audit row and tells the subscriber. Nothing here moves money.
 */
export default function AdminVipAccessPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const id = params.get('id') || undefined;
  const [filter, setFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [chosen, setChosen] = useState(null);
  const { data, error, reload } = useLoad(`${id}|${filter}|${page}`, () =>
    adminApi.listVipAccess({
      id,
      filter: id || filter === 'ALL' ? undefined : filter,
      page,
      limit: LIMIT,
    }),
  );
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / LIMIT));
  const who = (user) => (user ? formatUserLabel(user) : t('admin.finance.deleted'));
  const actionLabel = (row, action) =>
    t(`admin.vipAccess.action.${action === 'SUSPEND' && row.state === 'SUSPENDED' ? 'EXTEND' : action}`);

  return (
    <section className="adminPage">
      <header className="adminPage__header">
        <h1>{t('admin.vipAccess.title')}</h1>
        <p>{t('admin.vipAccess.subtitle')}</p>
      </header>
      <div className="adminToolbar">
        <div className="adminToolbar__filters">
          {id ? (
            <button type="button" className="adminFilterBtn" onClick={() => setParams({})}>
              {t('admin.vipAccess.showAll')}
            </button>
          ) : (
            FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                className={`adminFilterBtn${filter === f ? ' is-active' : ''}`}
                aria-pressed={filter === f}
                onClick={() => {
                  setFilter(f);
                  setPage(1);
                  setChosen(null);
                }}
              >
                {t(`admin.vipAccess.filter.${f}`)}
              </button>
            ))
          )}
        </div>
        <button type="button" className="adminBtn" onClick={reload}>
          {t('common.refresh')}
        </button>
      </div>
      {error ? (
        <p className="adminMusic__error" role="alert">
          {getApiErrorMessage(error)}
        </p>
      ) : null}
      {!data && !error ? <div className="adminEmpty">{t('common.loading')}</div> : null}
      {data && !data.items.length ? (
        <div className="adminEmpty">{t('admin.vipAccess.empty')}</div>
      ) : null}
      {data?.items.length ? (
        <div className="adminTableWrap">
          <table className="adminTable" data-testid="admin-vip-access">
            <thead>
              <tr>
                <th>{t('admin.audit.when')}</th>
                <th>{t('admin.vipAccess.subscriber')}</th>
                <th>{t('admin.vipAccess.owner')}</th>
                <th>{t('admin.finance.status')}</th>
                <th>{t('admin.vipAccess.decision')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.items.map((row) => (
                <tr key={row.id}>
                  <td>
                    {formatDate(row.startedAt)}
                    <br />
                    <small title={row.id}>{shortId(row.id)}</small>
                  </td>
                  <td>{who(row.subscriber)}</td>
                  <td>{who(row.owner)}</td>
                  <td>
                    {row.state
                      ? t(`vipSubscriptions.state.${row.state}`)
                      : t(`admin.vipAccess.end.${row.endReason}`)}
                    {row.suspendedUntil ? (
                      <>
                        <br />
                        <small>
                          {t('admin.audit.until', { date: formatDate(row.suspendedUntil) })}
                        </small>
                      </>
                    ) : null}
                    {isOpen(row.appeal) ? (
                      <>
                        <br />
                        <strong>{t('admin.vipAccess.appealOpen')}</strong>
                      </>
                    ) : null}
                  </td>
                  <td>
                    {row.decisionReason ? (
                      <>
                        <bdi>{row.decisionReason}</bdi>
                        <br />
                        <small>{formatDate(row.decidedAt)}</small>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    {row.conflictOfInterest ? <ConflictBadge t={t} /> : null}
                    {row.actions.map((action) => (
                      <button
                        key={action}
                        type="button"
                        className="adminBtn"
                        onClick={() => setChosen({ row, action })}
                      >
                        {actionLabel(row, action)}
                      </button>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <div className="adminPagination">
        <span>
          {t('uiText.page')} {page} / {pages} · {data?.total ?? '—'} {t('uiText.total')}
        </span>
        <div className="adminPagination__actions">
          <button type="button" className="adminBtn" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            {t('uiText.previous')}
          </button>
          <button type="button" className="adminBtn" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            {t('uiText.next')}
          </button>
        </div>
      </div>
      {chosen ? (
        <Decision
          key={`${chosen.row.id}:${chosen.action}`}
          {...chosen}
          title={`${actionLabel(chosen.row, chosen.action)}: ${who(chosen.row.subscriber)} → ${who(chosen.row.owner)}`}
          onClose={() => setChosen(null)}
          onDone={reload}
        />
      ) : null}
    </section>
  );
}

function Decision({ row, action, title, onClose, onDone }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [days, setDays] = useState('');
  const [busy, setBusy] = useState(false);
  const count = Number(days);
  const ready =
    reason.trim().length >= 3 &&
    (action !== 'SUSPEND' || (Number.isInteger(count) && count >= 1 && count <= 9999));

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await adminApi.decideVipAccess(row.id, {
        action,
        reason: reason.trim(),
        ...(action === 'SUSPEND' ? { until: new Date(Date.now() + count * DAY_MS).toISOString() } : {}),
      });
      toast.success(t('admin.vipAccess.done'));
      onClose();
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    } finally {
      setBusy(false);
      onDone();
    }
  };

  return (
    <form className="adminCard" onSubmit={submit} aria-label={title}>
      <h3>{title}</h3>
      {action === 'SUSPEND' ? (
        <label className="adminField">
          <span>{t('admin.vipAccess.days')}</span>
          <input
            type="number"
            min="1"
            max="9999"
            step="1"
            className="adminSelect"
            value={days}
            onChange={(e) => setDays(e.target.value)}
          />
          <small>{t('admin.vipAccess.daysHint')}</small>
        </label>
      ) : null}
      <label className="adminField">
        <span>{t('admin.vipAccess.reason')}</span>
        <textarea maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        <small>{t('admin.vipAccess.reasonHint')}</small>
      </label>
      <div className="adminToolbar">
        <button type="submit" className="adminBtn adminBtn--primary" disabled={busy || !ready}>
          {t('admin.vipAccess.confirm')}
        </button>
        <button type="button" className="adminBtn" onClick={onClose}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}
