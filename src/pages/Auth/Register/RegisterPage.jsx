import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import RegisterForm from '../../../components/Auth/Register/RegisterForm';
import PrelaunchScreen from '../../../components/Prelaunch/PrelaunchScreen';
import PrelaunchShell from '../../../components/Prelaunch/PrelaunchShell';
import { useHashToken } from '../../../hooks/useHashToken';
import { prelaunchApi } from '../../../services/prelaunchApi';
import { rememberReferral } from '../../../utils/referral';
import { getApiErrorCode } from '../../../utils/getApiErrorMessage';

/** The link stays valid while the person reads the terms and comes back; gone with the tab. Never stored. */
let rememberedInvitation = '';

async function loadStatus() {
  try {
    return await prelaunchApi.status();
  } catch (error) {
    // An API without this route has open registration.
    if (error?.response?.status === 404) return { mode: 'PUBLIC', telegramUrl: null };
    return prelaunchApi.status();
  }
}

/** Which page this visitor gets. The server decides again when the form is sent: this choice is only for the eye. */
async function resolveView(token) {
  let status;
  try {
    status = await loadStatus();
  } catch {
    // The status is unreachable: the usual form, whose request the server checks anyway.
    return { name: 'form' };
  }
  const { mode, telegramUrl } = status ?? {};
  if (mode !== 'CLOSED' && mode !== 'INVITE_ONLY') return { name: 'form' };
  if (!token) return { name: 'prelaunch', telegramUrl };
  if (mode === 'CLOSED') {
    return { name: 'prelaunch', telegramUrl, notice: 'prelaunch.invitation.closed' };
  }
  try {
    const invitation = await prelaunchApi.checkInvitation(token);
    return { name: 'form', invitation: { ...invitation, token } };
  } catch (error) {
    const known = ['INVITATION_INVALID', 'REGISTRATION_CLOSED', 'VALIDATION_ERROR'].includes(
      getApiErrorCode(error),
    );
    return known
      ? { name: 'prelaunch', telegramUrl, notice: 'prelaunch.invitation.invalid' }
      : { name: 'prelaunch', telegramUrl, notice: 'prelaunch.invitation.checkFailed', retry: true };
  }
}

export default function RegisterPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { search } = useLocation();
  const hashToken = useHashToken('invite');
  const [view, setView] = useState({ name: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => rememberReferral(search), [search]);

  useEffect(() => {
    if (hashToken) rememberedInvitation = hashToken;
    let current = true;
    resolveView(rememberedInvitation).then((next) => current && setView(next));
    return () => {
      current = false;
    };
  }, [hashToken, attempt]);

  const reload = useCallback(() => {
    setView({ name: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  if (view.name === 'loading') {
    return (
      <PrelaunchShell>
        <p className="prelaunch__loading" role="status">
          {t('common.loading')}
        </p>
      </PrelaunchShell>
    );
  }
  if (view.name === 'prelaunch') {
    return (
      <PrelaunchScreen
        telegramUrl={view.telegramUrl}
        notice={view.notice}
        onRetry={view.retry ? reload : null}
        onRegistrationOpen={reload}
      />
    );
  }
  return (
    <RegisterForm
      invitation={view.invitation}
      onRegistrationRefused={reload}
      onBack={() => navigate(-1)}
      onGoLogin={() => navigate('/auth/login')}
      onSuccess={(email) => {
        rememberedInvitation = '';
        navigate('/auth/verify-email', {
          replace: true,
          state: { email, verificationCodeSent: true },
        });
      }}
    />
  );
}
