import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import SettingsPageShell from '../../components/Settings/SettingsPageShell';
import { useLoad } from '../../hooks/useLoad';
import { subscriptionsApi } from '../../services/subscriptionsApi';
import { vipAccessApi } from '../../services/vipAccessApi';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import './BlockedUsersPage.scss';
import './VipSubscriptionsPage.scss';

/** My paid VIP access. Leaving works here in every state, also when the profile itself cannot be opened. */
export default function VipSubscriptionsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useLoad('vip-access', vipAccessApi.mine);

  return (
    <SettingsPageShell
      title={t('vipSubscriptions.title')}
      subtitle={t('vipSubscriptions.subtitle')}
      onBack={() => navigate(-1)}
      className="blocked-users-page"
    >
      {loading && !data ? (
        <p className="blocked-users-page__status">{t('common.loading')}</p>
      ) : null}
      {error ? (
        <div className="blocked-users-page__state" role="alert">
          <p className="blocked-users-page__stateTitle">{getApiErrorMessage(error)}</p>
          <button type="button" className="blocked-users-page__retry" onClick={reload}>
            {t('common.retry')}
          </button>
        </div>
      ) : null}
      {data && !data.items.length ? (
        <div className="blocked-users-page__state">
          <p className="blocked-users-page__stateTitle">{t('vipSubscriptions.empty')}</p>
        </div>
      ) : null}
      {data?.items.length ? (
        <ul className="vip-subscriptions settings-card">
          {data.items.map((item) => (
            <Access key={item.id} item={item} onChanged={reload} />
          ))}
        </ul>
      ) : null}
    </SettingsPageShell>
  );
}

function Access({ item, onChanged }) {
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [appealing, setAppealing] = useState(false);
  const [message, setMessage] = useState('');
  const { owner, state, decision, appeal } = item;
  const name =
    [owner?.firstName, owner?.lastName].filter(Boolean).join(' ') ||
    owner?.username ||
    t('vipSubscriptions.ownerUnavailable');
  const date = (value, style) => new Intl.DateTimeFormat(i18n.language, style).format(new Date(value));

  const run = async (request, done) => {
    setBusy(true);
    try {
      await request();
      toast.success(done);
      setAppealing(false);
    } catch (e) {
      toast.error(getApiErrorMessage(e));
    } finally {
      setBusy(false);
      // Also after a refusal: the state may have changed meanwhile.
      onChanged();
    }
  };
  const leave = () => {
    if (!window.confirm(t('vipSubscriptions.unsubscribeConfirm', { name }))) return;
    void run(() => subscriptionsApi.unsubscribe(item.ownerId), t('vipSubscriptions.unsubscribed'));
  };
  const sendAppeal = (event) => {
    event.preventDefault();
    void run(() => vipAccessApi.appeal(item.id, message.trim()), t('vipSubscriptions.appealSent'));
  };

  return (
    <li className="vip-subscriptions__item" data-testid={`vip-access-${state}`}>
      <div className="blocked-users-page__user">
        <div className="blocked-users-page__avatar" aria-hidden="true">
          {owner?.avatarUrl ? <img src={owner.avatarUrl} alt="" /> : <span>{name.charAt(0)}</span>}
        </div>
        <div className="blocked-users-page__meta">
          <span className="blocked-users-page__name">{name}</span>
          <span className="blocked-users-page__username">
            {t(`vipSubscriptions.state.${state}`)} ·{' '}
            {t('vipSubscriptions.since', { date: date(item.startedAt, { dateStyle: 'medium' }) })}
          </span>
        </div>
      </div>

      {decision ? (
        <p className="vip-subscriptions__note">
          {decision.until ? (
            <>
              {t('vipSubscriptions.until', {
                date: date(decision.until, { dateStyle: 'long', timeStyle: 'short' }),
              })}
              <br />
            </>
          ) : null}
          {decision.reason ? (
            <bdi>{t('vipSubscriptions.reason', { reason: decision.reason })}</bdi>
          ) : null}
          {decision.purchaseAllowed ? <> {t('vipSubscriptions.purchaseAllowed')}</> : null}
        </p>
      ) : null}
      {state === 'ACTIVE' && item.contactRestricted ? (
        <p className="vip-subscriptions__note">{t('vipSubscriptions.contactRestricted')}</p>
      ) : null}
      {appeal && !item.canAppeal && decision ? (
        <p className="vip-subscriptions__note">{t('vipSubscriptions.appealOpen')}</p>
      ) : null}

      <div className="vip-subscriptions__actions">
        {owner?.username && state === 'ACTIVE' ? (
          <Link
            className="blocked-users-page__unblock"
            to={`/profile/${encodeURIComponent(owner.username)}`}
          >
            {t('vipSubscriptions.open')}
          </Link>
        ) : null}
        {item.canAppeal && !appealing ? (
          <button
            type="button"
            className="blocked-users-page__unblock"
            onClick={() => setAppealing(true)}
          >
            {t('vipSubscriptions.appeal')}
          </button>
        ) : null}
        {state !== 'ENDED' ? (
          <button
            type="button"
            className="blocked-users-page__unblock"
            disabled={busy}
            onClick={leave}
          >
            {t('profile.visitor.unsubscribe')}
          </button>
        ) : null}
      </div>

      {appealing ? (
        <form className="vip-subscriptions__appeal" onSubmit={sendAppeal}>
          <label>
            <span>{t('vipSubscriptions.appealLabel')}</span>
            <textarea
              rows={4}
              maxLength={4000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </label>
          <div className="vip-subscriptions__actions">
            <button
              type="submit"
              className="blocked-users-page__unblock"
              disabled={busy || message.trim().length < 3}
            >
              {t('vipSubscriptions.appealSend')}
            </button>
            <button
              type="button"
              className="blocked-users-page__unblock"
              onClick={() => setAppealing(false)}
            >
              {t('common.cancel')}
            </button>
          </div>
        </form>
      ) : null}
    </li>
  );
}
