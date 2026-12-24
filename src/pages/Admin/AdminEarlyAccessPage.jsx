import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { SUPPORTED_LOCALES, normalizeLocale } from '../../i18n/config';
import { adminApi } from '../../services/adminApi';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import { formatDate } from './adminUtils';

const LIMIT = 25;
const STATS = ['total', 'confirmed', 'invited', 'registered', 'news'];
const STATUSES = ['PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED'];
const TERM = { min: 1, max: 60, initial: 7 };
/** Every language under its own name. */
const languageName = (code) => new Intl.DisplayNames([code], { type: 'language' }).of(code);
/** Neutral, good or bad: the colours of the existing admin statuses. */
const STATUS_CLASS = {
  PENDING: 'PENDING',
  ACCEPTED: 'ANSWERED',
  EXPIRED: 'CLOSED',
  REVOKED: 'DISMISSED',
};

/** Server list with search (300 ms after the last key), filters and pages. */
function useAdminList(fetchPage, filters) {
  const [query, setQuery] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const key = JSON.stringify(filters);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQ(query.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => setPage(1), [key]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await fetchPage({ q: q || undefined, ...JSON.parse(key), page, limit: LIMIT }));
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [fetchPage, q, key, page]);

  useEffect(() => {
    void load();
  }, [load]);

  return { query, setQuery, page, setPage, data, error, loading, load };
}

function StatusBadge({ status }) {
  const { t } = useTranslation();
  if (!status) return t('admin.earlyAccess.status.NONE');
  return (
    <span className={`adminStatus adminStatus--${STATUS_CLASS[status]}`}>
      {t(`admin.earlyAccess.status.${status}`)}
    </span>
  );
}

function TermInput({ value, onChange }) {
  const { t } = useTranslation();
  return (
    <label className="adminEarly__term">
      {t('admin.earlyAccess.term')}
      <input
        type="number"
        min={TERM.min}
        max={TERM.max}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function Pages({ list }) {
  const { t } = useTranslation();
  const total = Number(list.data?.total ?? 0);
  const pages = Math.max(1, Math.ceil(total / LIMIT));
  return (
    <div className="adminPagination">
      <span>
        {t('uiText.page')} {list.page} / {pages} · {total} {t('uiText.total')}
      </span>
      <div className="adminPagination__actions">
        <button
          type="button"
          className="adminBtn"
          disabled={list.page <= 1 || list.loading}
          onClick={() => list.setPage((p) => p - 1)}
        >
          {t('uiText.previous')}
        </button>
        <button
          type="button"
          className="adminBtn"
          disabled={list.page >= pages || list.loading}
          onClick={() => list.setPage((p) => p + 1)}
        >
          {t('uiText.next')}
        </button>
      </div>
    </div>
  );
}

function Requests({ term, setTerm, days, onChanged }) {
  const { t } = useTranslation();
  const [confirmed, setConfirmed] = useState('');
  const [invitation, setInvitation] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const list = useAdminList(adminApi.listEarlyAccess, {
    confirmed: confirmed || undefined,
    invitation: invitation || undefined,
  });
  const items = useMemo(() => list.data?.items ?? [], [list.data]);

  // Only people of the visible page are ever invited.
  useEffect(() => setSelected(new Set()), [items]);

  /** The server refuses the others anyway; here they simply cannot be ticked. */
  const canInvite = (row) =>
    Boolean(row.confirmedAt) &&
    row.registration === 'NONE' &&
    (!row.invitation || ['EXPIRED', 'REVOKED'].includes(row.invitation.status));

  const toggle = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const run = async (action) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setBusy(false);
      onChanged();
      await list.load();
    }
  };

  const invite = () => {
    const ids = [...selected];
    if (!window.confirm(t('admin.earlyAccess.confirmInvite', { number: ids.length }))) return;
    void run(async () => {
      const { results } = await adminApi.inviteApplicants(ids, days);
      const counts = {};
      for (const { outcome } of results) counts[outcome] = (counts[outcome] ?? 0) + 1;
      for (const [outcome, number] of Object.entries(counts)) {
        const text = `${t(`admin.earlyAccess.outcome.${outcome}`)}: ${number}`;
        if (outcome === 'SENT') toast.success(text);
        else toast.error(text);
      }
    });
  };

  const remove = (row) => {
    if (!window.confirm(t('admin.earlyAccess.confirmDelete', { email: row.email }))) return;
    void run(async () => {
      await adminApi.deleteEarlyAccess(row.id);
      toast.success(t('admin.earlyAccess.deleted'));
    });
  };

  return (
    <>
      <div className="adminToolbar">
        <div className="adminToolbar__filters">
          <select
            className="adminSelect"
            aria-label={t('admin.earlyAccess.columns.email')}
            value={confirmed}
            onChange={(e) => setConfirmed(e.target.value)}
          >
            <option value="">{t('admin.earlyAccess.allEmails')}</option>
            <option value="true">{t('admin.earlyAccess.emailConfirmed')}</option>
            <option value="false">{t('admin.earlyAccess.emailNotConfirmed')}</option>
          </select>
          <select
            className="adminSelect"
            aria-label={t('admin.earlyAccess.columns.invitation')}
            value={invitation}
            onChange={(e) => setInvitation(e.target.value)}
          >
            <option value="">{t('admin.earlyAccess.allInvitations')}</option>
            {['NONE', ...STATUSES].map((s) => (
              <option key={s} value={s}>
                {t(`admin.earlyAccess.status.${s}`)}
              </option>
            ))}
          </select>
        </div>
        <input
          type="search"
          className="adminSearch"
          placeholder={t('admin.earlyAccess.search')}
          value={list.query}
          onChange={(e) => list.setQuery(e.target.value)}
        />
      </div>

      <div className="adminToolbar">
        <span>{t('admin.earlyAccess.selected', { number: selected.size })}</span>
        <TermInput value={term} onChange={setTerm} />
        <button
          type="button"
          className="adminBtn adminBtn--primary"
          disabled={!selected.size || !days || busy}
          onClick={invite}
          data-testid="early-access-invite"
        >
          {t('admin.earlyAccess.inviteSelected')}
        </button>
      </div>

      {list.error ? <p className="adminMusic__error">{list.error}</p> : null}
      <div className="adminTableWrap">
        {items.length === 0 ? (
          <div className="adminEmpty">
            {t(list.loading ? 'common.loading' : 'admin.earlyAccess.empty')}
          </div>
        ) : (
          <table className="adminTable">
            <thead>
              <tr>
                {['select', 'person', 'date', 'email', 'invitation', 'registration', 'actions'].map(
                  (c) => (
                    <th key={c}>{t(`admin.earlyAccess.columns.${c}`)}</th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr key={row.id}>
                  <td>
                    <input
                      type="checkbox"
                      className="adminEarly__check"
                      aria-label={`${t('admin.earlyAccess.columns.select')}: ${row.email}`}
                      checked={selected.has(row.id)}
                      disabled={!canInvite(row) || busy}
                      onChange={() => toggle(row.id)}
                    />
                  </td>
                  <td className="adminEarly__person">
                    <strong>{row.name || '—'}</strong>
                    <bdi>{row.email}</bdi>
                    <small>
                      {row.language.toUpperCase()}
                      {row.marketing ? ` · ${t('admin.earlyAccess.newsYes')}` : ''}
                    </small>
                  </td>
                  <td>{formatDate(row.createdAt)}</td>
                  <td>
                    {t(
                      row.confirmedAt
                        ? 'admin.earlyAccess.emailConfirmed'
                        : 'admin.earlyAccess.emailNotConfirmed',
                    )}
                  </td>
                  <td>
                    <StatusBadge status={row.invitation?.status} />
                  </td>
                  <td>{t(`admin.earlyAccess.registration.${row.registration}`)}</td>
                  <td>
                    <button
                      type="button"
                      className="adminBtn adminBtn--danger"
                      disabled={busy}
                      onClick={() => remove(row)}
                    >
                      {t('admin.earlyAccess.delete')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <Pages list={list} />
    </>
  );
}

function Invitations({ term, setTerm, days, onChanged }) {
  const { t, i18n } = useTranslation();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ email: '', name: '', language: '' });
  const list = useAdminList(adminApi.listBetaInvitations, { status: status || undefined });
  const items = list.data?.items ?? [];
  const language = form.language || normalizeLocale(i18n.resolvedLanguage);
  const change = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const run = async (action) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setBusy(false);
      onChanged();
      await list.load();
    }
  };
  const report = ({ outcome }) => {
    const text = t(`admin.earlyAccess.outcome.${outcome}`);
    if (outcome === 'SENT') toast.success(text);
    else toast.error(text);
    return outcome;
  };

  const create = (e) => {
    e.preventDefault();
    void run(async () => {
      const outcome = report(
        await adminApi.createBetaInvitation({
          email: form.email.trim(),
          ...(form.name.trim() ? { name: form.name.trim() } : {}),
          language,
          expiresInDays: days,
        }),
      );
      if (outcome === 'SENT') setForm({ email: '', name: '', language: '' });
    });
  };
  const resend = (row) => {
    const question = t('admin.earlyAccess.confirmResend', { email: row.email, days });
    if (!window.confirm(question)) return;
    void run(async () => report(await adminApi.resendBetaInvitation(row.id, days)));
  };
  const revoke = (row) => {
    if (!window.confirm(t('admin.earlyAccess.confirmRevoke', { email: row.email }))) return;
    void run(async () => {
      await adminApi.revokeBetaInvitation(row.id);
      toast.success(t('admin.earlyAccess.revoked'));
    });
  };

  return (
    <>
      <form className="adminEarly__form" onSubmit={create}>
        <h2>{t('admin.earlyAccess.newInvitation')}</h2>
        <label>
          {t('admin.earlyAccess.emailField')}
          <input
            type="email"
            required
            dir="ltr"
            maxLength={254}
            value={form.email}
            onChange={change('email')}
          />
        </label>
        <label>
          {t('admin.earlyAccess.nameField')}
          <input type="text" maxLength={80} value={form.name} onChange={change('name')} />
        </label>
        <label>
          {t('admin.earlyAccess.languageField')}
          <select value={language} onChange={change('language')}>
            {SUPPORTED_LOCALES.map((code) => (
              <option key={code} value={code}>
                {languageName(code)}
              </option>
            ))}
          </select>
        </label>
        <TermInput value={term} onChange={setTerm} />
        <button type="submit" className="adminBtn adminBtn--primary" disabled={busy || !days}>
          {t('admin.earlyAccess.send')}
        </button>
      </form>

      <div className="adminToolbar">
        <select
          className="adminSelect"
          aria-label={t('admin.earlyAccess.columns.invitation')}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">{t('admin.earlyAccess.allInvitations')}</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`admin.earlyAccess.status.${s}`)}
            </option>
          ))}
        </select>
        <input
          type="search"
          className="adminSearch"
          placeholder={t('admin.earlyAccess.search')}
          value={list.query}
          onChange={(e) => list.setQuery(e.target.value)}
        />
      </div>

      {list.error ? <p className="adminMusic__error">{list.error}</p> : null}
      <div className="adminTableWrap">
        {items.length === 0 ? (
          <div className="adminEmpty">
            {t(list.loading ? 'common.loading' : 'admin.earlyAccess.emptyInvitations')}
          </div>
        ) : (
          <table className="adminTable">
            <thead>
              <tr>
                {['person', 'invitation', 'sent', 'until', 'registration', 'actions'].map((c) => (
                  <th key={c}>{t(`admin.earlyAccess.columns.${c}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr key={row.id}>
                  <td className="adminEarly__person">
                    <strong>{row.name || '—'}</strong>
                    <bdi>{row.email}</bdi>
                    <small>{row.language.toUpperCase()}</small>
                  </td>
                  <td>
                    <StatusBadge status={row.status} />
                  </td>
                  <td>{row.sentAt ? formatDate(row.sentAt) : t('admin.earlyAccess.notSent')}</td>
                  <td>{formatDate(row.expiresAt)}</td>
                  <td>{t(`admin.earlyAccess.registration.${row.registration}`)}</td>
                  <td>
                    {row.active ? (
                      <div className="adminEarly__actions">
                        <button
                          type="button"
                          className="adminBtn"
                          disabled={busy || !days}
                          onClick={() => resend(row)}
                        >
                          {t('admin.earlyAccess.resend')}
                        </button>
                        <button
                          type="button"
                          className="adminBtn adminBtn--danger"
                          disabled={busy}
                          onClick={() => revoke(row)}
                        >
                          {t('admin.earlyAccess.revoke')}
                        </button>
                      </div>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <Pages list={list} />
    </>
  );
}

/** Early-access requests and personal beta invitations. Letters go out only by an explicit action of the admin. */
export default function AdminEarlyAccessPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState('requests');
  const [stats, setStats] = useState(null);
  const [term, setTerm] = useState(String(TERM.initial));
  const number = Number(term);
  /** `0` = not a valid term: sending is off. */
  const days = Number.isInteger(number) && number >= TERM.min && number <= TERM.max ? number : 0;

  const loadStats = useCallback(async () => {
    try {
      setStats(await adminApi.getEarlyAccessStats());
    } catch {
      // The list shows its own error; the numbers simply stay as they were.
    }
  }, []);
  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const Tab = tab === 'requests' ? Requests : Invitations;
  return (
    <section className="adminPage adminEarly">
      <header className="adminPage__header">
        <h1>{t('admin.nav.earlyAccess')}</h1>
        <p>{t('admin.earlyAccess.subtitle')}</p>
      </header>

      {stats ? (
        <>
          <div className="adminStatsGrid" data-testid="early-access-stats">
            {STATS.map((key) => (
              <div key={key} className="adminStatCard">
                <span>{t(`admin.earlyAccess.stats.${key}`)}</span>
                <strong>{stats[key]}</strong>
              </div>
            ))}
          </div>
          <p className="adminConflictNotice" role="note">
            {t(`admin.earlyAccess.mode.${stats.registrationMode}`)}
            {stats.telegramConfigured ? '' : ` ${t('admin.earlyAccess.telegramMissing')}`}
          </p>
        </>
      ) : null}

      <div className="adminToolbar__filters" role="tablist">
        {['requests', 'invitations'].map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`adminFilterBtn${tab === id ? ' is-active' : ''}`}
            onClick={() => setTab(id)}
          >
            {t(`admin.earlyAccess.tabs.${id}`)}
          </button>
        ))}
      </div>

      <Tab term={term} setTerm={setTerm} days={days} onChanged={loadStats} />
    </section>
  );
}
