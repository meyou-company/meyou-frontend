import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { authApi } from '../../services/auth';
import { useAuthStore } from '../../zustand/useAuthStore';

/** `privilegedAccess` of `GET /auth/totp/status` → what the admin has to do. */
const BLOCKED = {
  MFA_SETUP_REQUIRED: {
    text: 'errors.PRIVILEGED_MFA_SETUP_REQUIRED',
    button: 'admin.mfa.setup',
  },
  MFA_SIGN_IN_REQUIRED: {
    text: 'errors.PRIVILEGED_MFA_SIGN_IN_REQUIRED',
    button: 'admin.mfa.signIn',
  },
};

/**
 * Explains what is missing when the server withholds admin functions (mandatory 2FA). This is only guidance: every
 * admin request is checked by the server. If the status cannot be read, or the API does not know it yet, the pages
 * open as before and the server decides.
 */
export default function AdminMfaGate({ children }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const logout = useAuthStore((s) => s.logout);
  const [access, setAccess] = useState(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    authApi.getTotpStatus().then(
      (status) => !cancelled && setAccess(status?.privilegedAccess ?? 'UNKNOWN'),
      () => !cancelled && setAccess('UNKNOWN'),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  if (access === null) {
    return <p className="adminEmpty">{t('common.loading')}</p>;
  }
  const blocked = BLOCKED[access];
  if (!blocked) return children;

  const act = async () => {
    if (access === 'MFA_SETUP_REQUIRED') {
      navigate('/settings/security/two-factor');
      return;
    }
    setLeaving(true);
    try {
      await logout();
    } catch {
      // the local session is cleared in any case
    }
    navigate('/auth/login', { replace: true, state: { redirectTo: '/admin' } });
  };

  return (
    <section className="adminCard adminMfaGate" role="alert">
      <h1>{t('admin.mfa.title')}</h1>
      <p>{t(blocked.text)}</p>
      <button
        type="button"
        className="adminBtn adminBtn--primary"
        onClick={act}
        disabled={leaving}
      >
        {t(blocked.button)}
      </button>
    </section>
  );
}
