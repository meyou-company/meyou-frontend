import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useLoad } from '../../hooks/useLoad';
import { adminApi } from '../../services/adminApi';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import { formatPrice } from '../../utils/lunaCredits';
import { PERIODS, shortId, timeZone, toCents } from '../../utils/wallet';
import { formatDate, formatUserLabel } from './adminUtils';

const LIMIT = 20;
const PAYMENT = ['PENDING', 'PAID', 'FAILED', 'CANCELLED', 'REVIEW'];
const PAYOUT = ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'REJECTED', 'CANCELLED'];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** VIP finance: the numbers of the server, two lists and two audited actions. No row can be edited or deleted. */
export default function AdminFinancePage() {
  const { t, i18n } = useTranslation();
  const [period, setPeriod] = useState('LAST_30_DAYS');
  const [dates, setDates] = useState({ from: '', to: '' });
  const ready = period !== 'CUSTOM' || (dates.from && dates.to && dates.from <= dates.to);
  // An unfinished custom period keeps the numbers of the last complete one.
  const [asked, setAsked] = useState({ period });
  const next = period === 'CUSTOM' ? { period, ...dates } : { period };
  if (ready && JSON.stringify(next) !== JSON.stringify(asked)) setAsked(next);
  const { data, error, loading, reload } = useLoad(JSON.stringify(asked), () =>
    adminApi.getFinance({ ...asked, timeZone: timeZone() }),
  );
  const money = (cents) =>
    formatPrice(i18n.language, { priceCents: cents, currency: data?.currency ?? 'EUR' });
  const payouts = (...statuses) =>
    data.payoutsNow.filter((p) => statuses.includes(p.status)).reduce((n, p) => n + p.cents, 0);
  const problems = data ? Object.values(data.integrity.problems).reduce((a, b) => a + b, 0) : 0;

  const cards = data
    ? [
        ['walletPage.totalSales', money(data.sales.salesCents)],
        ['walletPage.purchases', data.sales.purchases],
        ['admin.finance.vat', money(data.sales.vatCents)],
        ['admin.finance.fees', money(data.sales.feesCents)],
        ['admin.finance.creatorNet', money(data.sales.creatorNetCents)],
        ['walletPage.refunds', `${money(data.refunds.cents)} (${data.refunds.count})`],
        ['admin.finance.chargebacks', `${money(data.chargebacks.cents)} (${data.chargebacks.count})`],
        ['walletPage.referralSales', `${money(data.sales.referralSalesCents)} (${data.sales.referralPurchases})`],
        ['admin.finance.payoutsDone', `${money(data.payoutsCompleted.cents)} (${data.payoutsCompleted.count})`],
        ['admin.finance.uncovered', money(data.uncoveredCents)],
        ['admin.finance.platform', money(data.sales.platformCents)],
      ]
    : [];
  const now = data
    ? [
        ['admin.finance.rewardsPending', money(data.rewardsNow.pendingCents)],
        ['admin.finance.rewardsAvailable', money(data.rewardsNow.availableCents)],
        ['admin.finance.payoutsWaiting', money(payouts('PENDING', 'PROCESSING'))],
        ['admin.finance.review', data.review],
      ]
    : [];
  const grid = (items) => (
    <div className="adminCards">
      {items.map(([key, value]) => (
        <article key={key} className="adminCard">
          <strong>{value}</strong>
          <span>{t(key)}</span>
        </article>
      ))}
    </div>
  );

  return (
    <section className="adminPage">
      <header className="adminPage__header">
        <h1>{t('admin.finance.title')}</h1>
        <p>{t('admin.finance.subtitle')}</p>
      </header>

      {data && !data.state.paymentsAvailable ? (
        <p className="adminConflictNotice" role="note" data-testid="admin-finance-off">
          {t('admin.finance.off')} {data.state.payoutsAvailable ? '' : t('admin.finance.payoutsOff')}
        </p>
      ) : null}

      <div className="adminToolbar">
        <div className="adminToolbar__filters">
          <select
            className="adminSelect"
            aria-label={t('walletPage.periodLabel')}
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          >
            {PERIODS.map((id) => (
              <option key={id} value={id}>
                {t(`walletPage.period.${id}`)}
              </option>
            ))}
          </select>
          {period === 'CUSTOM'
            ? ['from', 'to'].map((side) => (
                <input
                  key={side}
                  type="date"
                  className="adminSelect"
                  aria-label={t(`walletPage.${side}`)}
                  value={dates[side]}
                  onChange={(e) => setDates({ ...dates, [side]: e.target.value })}
                />
              ))
            : null}
        </div>
        <button type="button" className="adminBtn" onClick={reload} disabled={loading}>
          {t('common.refresh')}
        </button>
      </div>
      {error ? (
        <p className="adminMusic__error" role="alert">
          {getApiErrorMessage(error)}
        </p>
      ) : null}
      {loading && !data ? <p>{t('common.loading')}</p> : null}

      {data ? (
        <>
          <p
            className={data.integrity.ok ? 'adminAudit__ok' : 'adminConflictNotice'}
            role="status"
            data-testid="admin-finance-integrity"
          >
            {data.integrity.ok
              ? t('admin.finance.integrityOk')
              : t('admin.finance.integrityBroken', { count: problems })}
          </p>
          {grid(cards)}
          <p>
            <small>
              {t('admin.finance.platformHint')}{' '}
              {data.sales.incomplete
                ? t('admin.finance.incomplete', { count: data.sales.incomplete })
                : ''}
            </small>
          </p>
          {grid(now)}
          {data.channels.length ? (
            <div className="adminTableWrap">
              <table className="adminTable">
                <caption>{t('admin.finance.channels')}</caption>
                <tbody>
                  {data.channels.map((c) => (
                    <tr key={c.channel}>
                      <th scope="row">{t(`admin.finance.channel.${c.channel}`)}</th>
                      <td>{money(c.salesCents)}</td>
                      <td>{c.purchases}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      ) : null}

      <Purchases />
      <Payouts onChanged={reload} />
      <Adjustment currency={data?.currency ?? 'EUR'} onDone={reload} />
    </section>
  );
}

function usePage(name, statusLabel, statuses, load) {
  const { t } = useTranslation();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const query = useLoad(`${status}|${page}`, () =>
    load({ status: status || undefined, page, limit: LIMIT }),
  );
  const pages = Math.max(1, Math.ceil((query.data?.total ?? 0) / LIMIT));
  const filter = (
    <select
      className="adminSelect"
      aria-label={`${name}: ${t('admin.finance.status')}`}
      value={status}
      onChange={(e) => {
        setStatus(e.target.value);
        setPage(1);
      }}
    >
      <option value="">{t('admin.finance.allStatuses')}</option>
      {statuses.map((s) => (
        <option key={s} value={s}>
          {t(`${statusLabel}.${s}`)}
        </option>
      ))}
    </select>
  );
  const pager = (
    <div className="adminPagination">
      <span>
        {t('uiText.page')} {page} / {pages} · {query.data?.total ?? '—'} {t('uiText.total')}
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
  );
  return { ...query, filter, pager };
}

function ListState({ query }) {
  const { t } = useTranslation();
  if (query.error) {
    return (
      <p className="adminMusic__error" role="alert">
        {getApiErrorMessage(query.error)}
      </p>
    );
  }
  if (!query.data) return <div className="adminEmpty">{t('common.loading')}</div>;
  return query.data.items.length ? null : <div className="adminEmpty">{t('admin.finance.empty')}</div>;
}

function Purchases() {
  const { t, i18n } = useTranslation();
  const title = t('admin.finance.purchasesTitle');
  const q = usePage(title, 'admin.finance.payment', PAYMENT, adminApi.listVipPurchases);
  const who = (user) => (user ? formatUserLabel(user) : t('admin.finance.deleted'));
  return (
    <>
      <h2>{title}</h2>
      <div className="adminToolbar">{q.filter}</div>
      <ListState query={q} />
      {q.data?.items.length ? (
        <div className="adminTableWrap">
          <table className="adminTable" data-testid="admin-finance-purchases">
            <thead>
              <tr>
                <th>{t('admin.audit.when')}</th>
                <th>{t('admin.finance.buyer')}</th>
                <th>{t('admin.finance.owner')}</th>
                <th>{t('admin.finance.amount')}</th>
                <th>{t('walletPage.net')}</th>
                <th>{t('admin.finance.status')}</th>
              </tr>
            </thead>
            <tbody>
              {q.data.items.map((p) => {
                const money = (priceCents) =>
                  formatPrice(i18n.language, { priceCents, currency: p.currency });
                return (
                  <tr key={p.id}>
                    <td>
                      {formatDate(p.paidAt ?? p.createdAt)}
                      <br />
                      <small title={p.id}>{shortId(p.id)}</small>
                    </td>
                    <td>{who(p.buyer)}</td>
                    <td>{who(p.owner)}</td>
                    <td>
                      {money(p.amountCents)}
                      <br />
                      <small>{t(`admin.finance.channel.${p.channel}`)}</small>
                    </td>
                    <td>{money(p.creatorNetCents)}</td>
                    <td>
                      {t(`admin.finance.payment.${p.paymentStatus}`)}
                      {p.reviewReason ? <small> {p.reviewReason}</small> : null}
                      {p.refundedCents ? (
                        <>
                          <br />
                          <small>
                            {t('walletPage.refunds')}: {money(p.refundedCents)}
                          </small>
                        </>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      {q.pager}
    </>
  );
}

function Payouts({ onChanged }) {
  const { t, i18n } = useTranslation();
  const title = t('admin.finance.payoutsTitle');
  const q = usePage(title, 'walletPage.status', PAYOUT, adminApi.listPayouts);
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const reject = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await adminApi.rejectPayout(rejecting, reason.trim());
      setRejecting(null);
      onChanged();
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    } finally {
      setBusy(false);
      q.reload();
    }
  };

  return (
    <>
      <h2>{title}</h2>
      <div className="adminToolbar">{q.filter}</div>
      <ListState query={q} />
      {q.data?.items.length ? (
        <div className="adminTableWrap">
          <table className="adminTable" data-testid="admin-finance-payouts">
            <thead>
              <tr>
                <th>{t('admin.audit.when')}</th>
                <th>{t('admin.finance.owner')}</th>
                <th>{t('admin.finance.amount')}</th>
                <th>{t('walletPage.payout.fee')}</th>
                <th>{t('admin.finance.status')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {q.data.items.map((p) => (
                <tr key={p.id}>
                  <td>
                    {formatDate(p.createdAt)}
                    <br />
                    <small title={p.id}>{shortId(p.id)}</small>
                  </td>
                  <td>{p.user ? formatUserLabel(p.user) : t('admin.finance.deleted')}</td>
                  <td>{formatPrice(i18n.language, { priceCents: p.amountCents, currency: p.currency })}</td>
                  <td>{formatPrice(i18n.language, { priceCents: p.feeCents, currency: p.currency })}</td>
                  <td>{t(`walletPage.status.${p.status}`)}</td>
                  <td>
                    {p.status === 'PENDING' ? (
                      <button
                        type="button"
                        className="adminBtn"
                        onClick={() => {
                          setRejecting(p.id);
                          setReason('');
                        }}
                      >
                        {t('admin.finance.reject')}
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {q.pager}
      {rejecting ? (
        <form className="adminCard" onSubmit={reject} aria-label={t('admin.finance.rejectTitle')}>
          <h3>
            {t('admin.finance.rejectTitle')} {shortId(rejecting)}
          </h3>
          <label className="adminField">
            <span>{t('admin.finance.reason')}</span>
            <textarea maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <div className="adminToolbar">
            <button type="submit" className="adminBtn adminBtn--primary" disabled={busy || reason.trim().length < 3}>
              {t('admin.finance.reject')}
            </button>
            <button type="button" className="adminBtn" onClick={() => setRejecting(null)}>
              {t('common.cancel')}
            </button>
          </div>
        </form>
      ) : null}
    </>
  );
}

const EMPTY = { userId: '', amount: '', reason: '' };

function Adjustment({ currency, onDone }) {
  const { t } = useTranslation();
  const [form, setForm] = useState(EMPTY);
  // One id for one written correction: sending it again after a lost answer books nothing twice.
  const [clientId, setClientId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const change = (key) => (e) => {
    setForm({ ...form, [key]: e.target.value });
    setClientId(crypto.randomUUID());
  };

  const submit = async (event) => {
    event.preventDefault();
    const amountCents = toCents(form.amount);
    const userId = form.userId.trim();
    const reason = form.reason.trim();
    if (!amountCents || !UUID.test(userId) || reason.length < 3) {
      setError(t('admin.finance.adjustInvalid'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await adminApi.adjustWallet({ userId, clientId, currency, amountCents, reason });
      setForm(EMPTY);
      setClientId(crypto.randomUUID());
      toast.success(t('admin.finance.adjustDone'));
      onDone();
    } catch (e) {
      setError(getApiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="adminCard" onSubmit={submit} aria-label={t('admin.finance.adjustTitle')}>
      <h2>{t('admin.finance.adjustTitle')}</h2>
      <p>{t('admin.finance.adjustHint')}</p>
      <div className="adminToolbar">
        <input
          className="adminSearch"
          aria-label={t('admin.finance.userId')}
          placeholder={t('admin.finance.userId')}
          value={form.userId}
          onChange={change('userId')}
        />
        <input
          className="adminSearch"
          aria-label={t('admin.finance.adjustAmount')}
          placeholder={`${t('admin.finance.adjustAmount')}, ${currency}`}
          value={form.amount}
          onChange={change('amount')}
        />
      </div>
      <label className="adminField">
        <span>{t('admin.finance.reason')}</span>
        <textarea maxLength={500} value={form.reason} onChange={change('reason')} />
      </label>
      {error ? (
        <p className="adminMusic__error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="adminBtn adminBtn--primary" disabled={busy}>
        {t('admin.finance.adjustSubmit')}
      </button>
    </form>
  );
}
