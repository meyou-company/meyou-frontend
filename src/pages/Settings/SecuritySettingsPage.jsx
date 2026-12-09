import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import profileIcons from '../../constants/profileIcons';
import AccountLifecycleModal from '../../components/Settings/AccountLifecycleModal';
import { authApi } from '../../services/auth';
import { ACCOUNT_OPERATIONS } from '../../services/accountLifecycleApi';
import { useAuthStore } from '../../zustand/useAuthStore';
import { useNotificationsStore } from '../../zustand/useNotificationsStore';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import ActiveSessionsPanel from '../../components/Settings/ActiveSessionsPanel';
import SecurityEventLogPanel from '../../components/Settings/SecurityEventLogPanel';
import SettingsPageShell from '../../components/Settings/SettingsPageShell';
import '../../components/Settings/SettingsPageShell.scss';
import '../../components/Settings/AccountLifecycleModal.scss';

const ACCOUNT_MANAGEMENT = 'settings.security.accountManagement';

/** `?manage=` deep link (e.g. from the public "delete account" page) → which dialog to open. */
const MANAGE_PARAM_OPERATIONS = {
  deactivate: ACCOUNT_OPERATIONS.DEACTIVATE,
  delete: ACCOUNT_OPERATIONS.REQUEST_DELETION,
};

function formatDate(iso, language) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat(language || undefined, { dateStyle: 'long' }).format(new Date(iso));
  } catch {
    return '';
  }
}

function SettingsNavRow({ label, desc, badge, onClick, disabled = false, className = '' }) {
  return (
    <button
      type="button"
      className={`settings-card__row${className ? ` ${className}` : ''}`}
      onClick={onClick}
      disabled={disabled}
    >
      <div className="settings-card__meta">
        <span className="settings-card__label">{label}</span>
        {desc ? <span className="settings-card__desc">{desc}</span> : null}
      </div>
      {badge ? <span className="settings-card__badge">{badge}</span> : null}
      {!disabled ? (
        <img
          src={profileIcons.arrowRightFilledBlack}
          alt=""
          className="settings-card__chevron"
          aria-hidden="true"
        />
      ) : null}
    </button>
  );
}

export default function SecuritySettingsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const clearSession = useAuthStore((s) => s.clearSession);
  const resetNotifications = useNotificationsStore.getState().reset;
  /** DEACTIVATE | REQUEST_DELETION | null */
  const [lifecycleOperation, setLifecycleOperation] = useState(null);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [securityLogOpen, setSecurityLogOpen] = useState(false);

  const handleBack = () => {
    if ((window.history.state?.idx ?? 0) > 0) {
      navigate(-1);
      return;
    }

    navigate('/profile');
  };

  const handleLogoutAll = async () => {
    if (!window.confirm(t('settings.security.logoutAllConfirmAll'))) return;
    try {
      await authApi.logoutAll();
      clearSession();
      resetNotifications();
      toast.success(t('settings.security.logoutAllSuccess'));
      navigate('/auth/login', { replace: true });
    } catch (err) {
      console.error('Logout all error:', err);
      toast.error(getApiErrorMessage(err));
    }
  };

  // Deep link from the public account deletion page: open the matching dialog once, then drop the param.
  const manageParam = searchParams.get('manage');
  useEffect(() => {
    if (!manageParam) return;
    const operation = MANAGE_PARAM_OPERATIONS[manageParam];
    if (operation) setLifecycleOperation(operation);
    const next = new URLSearchParams(searchParams);
    next.delete('manage');
    setSearchParams(next, { replace: true });
  }, [manageParam, searchParams, setSearchParams]);

  /**
   * Called only after a 2xx answer. The server has already ended every session of the account and cleared the
   * auth cookies, so only local data is dropped here (no logout request: it would be refused anyway).
   */
  const handleLifecycleCompleted = (operation, result) => {
    setLifecycleOperation(null);
    clearSession();
    resetNotifications();
    if (operation === ACCOUNT_OPERATIONS.DEACTIVATE) {
      toast.success(t(`${ACCOUNT_MANAGEMENT}.deactivate.success`), { duration: 10000 });
    } else {
      const date = formatDate(result?.scheduledDeletionAt, i18n?.language);
      toast.success(
        date
          ? t(`${ACCOUNT_MANAGEMENT}.deletion.success`, { date })
          : t(`${ACCOUNT_MANAGEMENT}.deletion.successNoDate`),
        { duration: 10000 },
      );
    }
    navigate('/auth/login', { replace: true });
  };

  return (
    <SettingsPageShell
      title={t('settings.security.title')}
      subtitle={t('settings.security.subtitle')}
      onBack={handleBack}
    >
      <div className="settings-card">
        <SettingsNavRow
          label={t('settings.security.items.changePassword.title')}
          desc={t('settings.security.items.changePassword.desc')}
          onClick={() => navigate('/settings/change-password')}
        />
        <SettingsNavRow
          label={t('settings.security.items.twoFactor.title')}
          desc={t('settings.security.items.twoFactor.desc')}
          onClick={() => navigate('/settings/security/two-factor')}
        />
        <SettingsNavRow
          label={t('settings.security.items.sessions.title')}
          desc={t('settings.security.items.sessions.desc')}
          onClick={() => setSessionsOpen((v) => !v)}
        />
        {sessionsOpen ? (
          <div className="settings-card__expanded">
            <ActiveSessionsPanel />
          </div>
        ) : null}
        <SettingsNavRow
          label={t('settings.security.items.securityLog.title')}
          desc={t('settings.security.items.securityLog.desc')}
          onClick={() => setSecurityLogOpen((v) => !v)}
        />
        {securityLogOpen ? (
          <div className="settings-card__expanded">
            <SecurityEventLogPanel />
          </div>
        ) : null}
      </div>

      <div className="settings-card">
        <button type="button" className="settings-card__row" onClick={handleLogoutAll}>
          <div className="settings-card__meta">
            <span className="settings-card__label">{t('settings.security.logoutAll')}</span>
          </div>
        </button>
      </div>

      <section className="settings-card settings-account-management" aria-labelledby="settings-account-management-title">
        <h2 id="settings-account-management-title" className="settings-account-management__title">
          {t(`${ACCOUNT_MANAGEMENT}.title`)}
        </h2>
        <p className="settings-account-management__desc">{t(`${ACCOUNT_MANAGEMENT}.desc`)}</p>
        <SettingsNavRow
          label={t(`${ACCOUNT_MANAGEMENT}.deactivate.title`)}
          desc={t(`${ACCOUNT_MANAGEMENT}.deactivate.desc`)}
          onClick={() => setLifecycleOperation(ACCOUNT_OPERATIONS.DEACTIVATE)}
        />
        <SettingsNavRow
          className="settings-account-management__row--danger"
          label={t(`${ACCOUNT_MANAGEMENT}.deletion.title`)}
          desc={t(`${ACCOUNT_MANAGEMENT}.deletion.desc`)}
          onClick={() => setLifecycleOperation(ACCOUNT_OPERATIONS.REQUEST_DELETION)}
        />
      </section>

      <AccountLifecycleModal
        key={lifecycleOperation ?? 'closed'}
        operation={lifecycleOperation}
        isOpen={Boolean(lifecycleOperation)}
        onClose={() => setLifecycleOperation(null)}
        onCompleted={handleLifecycleCompleted}
      />
    </SettingsPageShell>
  );
}
