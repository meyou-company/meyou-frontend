import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { authApi } from '../../services/auth';
import { useAuthStore } from '../../zustand/useAuthStore';
import { useForceDarkTheme } from '../../hooks/useForceDarkTheme';
import {
  getApiErrorCode,
  getApiErrorMessage,
  getRetryAfterSeconds,
} from '../../utils/getApiErrorMessage';
import {
  clearReactivation,
  readReactivation,
  REACTIVATION_OPERATIONS,
} from '../../utils/reactivationSession';
import { saveMfaChallenge } from '../../utils/mfaChallengeStorage';
import { hasAcceptedTerms } from '../../utils/authTerms';
import { resolvePostAuthDestination } from '../../utils/pendingAppNavigation';
import {
  PUBLIC_GUIDELINES_PATH,
  PUBLIC_SUPPORT_PATH,
  supportMailtoHref,
} from '../../constants/supportContact';
import BrandLogo from '../../components/BrandLogo/BrandLogo';
import MfaCodeField from '../../components/Auth/MfaCodeField';
import '../../components/Auth/Login/LoginForm.scss';
import './MfaVerifyPage.scss';
import './AccountReactivationPage.scss';

const EMAIL_CODE_RESEND_COOLDOWN_SEC = 60;
const EMAIL_CODE_LENGTH = 6;

/** The one-time token is spent or no longer matches the account → sign in again. */
const TOKEN_GONE_CODES = new Set(['REACTIVATION_TOKEN_INVALID', 'ACCOUNT_STATE_CHANGED']);
/** Restore is impossible (deletion date passed / account deleted). */
const RESTORE_GONE_CODES = new Set(['ACCOUNT_RESTORE_WINDOW_EXPIRED', 'ACCOUNT_DELETED']);

/**
 * The restore request may have been applied even though no answer arrived: no HTTP response (network loss,
 * timeout) or a 5xx from a proxy / the server, or the session could not be started from a successful response.
 */
function isUncertainRestoreFailure(error) {
  const status = error?.response?.status;
  return typeof status === 'number' ? status >= 500 : true;
}

function postAuthPath(user) {
  if (!hasAcceptedTerms(user)) return '/legal/accept-terms';
  const verified =
    user?.isVerified === true ||
    user?.emailVerified === true ||
    Boolean(user?.emailVerifiedAt || user?.email_verified);
  if (!verified) return '/auth/verify-email';
  if (user?.profileCompleted !== true) return '/users/profile/complete';
  return resolvePostAuthDestination('/profile');
}

function formatDate(iso, language) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat(language || undefined, { dateStyle: 'long' }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function requiresEmailCode(error) {
  if (getApiErrorCode(error) !== 'REAUTH_REQUIRED') return false;
  const required = error?.response?.data?.details?.required;
  return Array.isArray(required) && required.includes('emailCode');
}

function suspensionMessage(context, t, language) {
  if (context?.indefinite) return t('errors.ACCOUNT_SUSPENDED_INDEFINITE');
  if (context?.suspendedUntil) {
    let until = '';
    try {
      until = new Intl.DateTimeFormat(language || undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(context.suspendedUntil));
    } catch {
      until = context.suspendedUntil;
    }
    return t('errors.ACCOUNT_SUSPENDED_TEMP', { until: until ? ` (${until})` : '' });
  }
  return t('errors.ACCOUNT_SUSPENDED');
}

function SuspensionLinks({ t }) {
  const mailto = supportMailtoHref(t('errors.ACCOUNT_SUSPENDED_MAIL_SUBJECT'));
  return (
    <p className="account-reactivation__links">
      <Link to={PUBLIC_GUIDELINES_PATH}>{t('errors.ACCOUNT_SUSPENDED_GUIDELINES')}</Link>
      {' · '}
      <Link to={PUBLIC_SUPPORT_PATH}>{t('errors.ACCOUNT_SUSPENDED_SUPPORT_PAGE')}</Link>
      {mailto ? (
        <>
          {' · '}
          <a href={mailto}>{t('errors.ACCOUNT_SUSPENDED_SUPPORT')}</a>
        </>
      ) : null}
    </p>
  );
}

/**
 * Account lifecycle (backend PR #73): shown after a FULLY authenticated sign-in (password / Google + 2FA) was
 * refused because the account is deactivated, pending deletion or suspended. No session exists here: the only
 * way to one is POST /auth/reactivate. Deleting from here never issues a session. Moderation is never lifted.
 */
export default function AccountReactivationPage() {
  useForceDarkTheme();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const completeReactivation = useAuthStore((s) => s.completeReactivation);

  const [context, setContext] = useState(() => readReactivation());
  /** overview | confirmDelete | emailCode | deletionScheduled | expired | maybeRestored | restoreGone | suspendedFinal */
  const [view, setView] = useState(() => (readReactivation() ? 'overview' : 'expired'));
  const [expiredReason, setExpiredReason] = useState('expired');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [scheduledDeletionAt, setScheduledDeletionAt] = useState(null);
  const inFlight = useRef(false);
  /** A restore attempt ended without a definite answer: the account may already be restored on the server. */
  const restoreMaybeApplied = useRef(false);

  const language = i18n?.language;
  const canRestore = Boolean(context?.allowedOperations?.includes(REACTIVATION_OPERATIONS.REACTIVATE));
  const canDelete = Boolean(
    context?.allowedOperations?.includes(REACTIVATION_OPERATIONS.REQUEST_DELETION),
  );
  const isSuspended = context?.code === 'ACCOUNT_SUSPENDED';
  const isPendingDeletion = context?.code === 'ACCOUNT_DELETION_PENDING';

  const endFlow = useCallback((nextView, reason = 'expired') => {
    clearReactivation();
    setContext(null);
    setExpiredReason(reason);
    setView(nextView);
    setError('');
  }, []);

  // The token expires on the server: leave the screen state in step with it (no request needed).
  const tokenExpiresAt = context?.expiresAt ?? null;
  useEffect(() => {
    if (!tokenExpiresAt) return undefined;
    const timer = setTimeout(() => {
      if (!readReactivation()) endFlow('expired');
    }, Math.max(0, tokenExpiresAt - Date.now()) + 50);
    return () => clearTimeout(timer);
  }, [tokenExpiresAt, endFlow]);

  // Resend cooldown for the email code (one timer, cleaned up).
  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  /** Shared error handling; returns nothing. The token is kept for retryable errors only. */
  const handleError = useCallback(
    (err) => {
      const code = getApiErrorCode(err);
      if (code === 'REACTIVATION_TOKEN_INVALID' && restoreMaybeApplied.current) {
        // The previous restore most likely consumed the token (its response was lost): suggest a normal sign-in.
        endFlow('maybeRestored');
        return;
      }
      if (TOKEN_GONE_CODES.has(code)) {
        endFlow('expired', code === 'ACCOUNT_STATE_CHANGED' ? 'stateChanged' : 'expired');
        return;
      }
      if (RESTORE_GONE_CODES.has(code)) {
        endFlow('restoreGone');
        return;
      }
      if (code === 'ACCOUNT_SUSPENDED') {
        // A suspension (possibly applied after the token was issued) wins over the lifecycle restore.
        endFlow('suspendedFinal');
        return;
      }
      if (code === 'ACCOUNT_DELETION_UNAVAILABLE') {
        setContext((prev) =>
          prev
            ? {
                ...prev,
                allowedOperations: prev.allowedOperations.filter(
                  (op) => op !== REACTIVATION_OPERATIONS.REQUEST_DELETION,
                ),
              }
            : prev,
        );
        setView('overview');
      }
      if (code === 'VERIFICATION_RESEND_COOLDOWN') {
        setCooldown(getRetryAfterSeconds(err) ?? EMAIL_CODE_RESEND_COOLDOWN_SEC);
      }
      setError(getApiErrorMessage(err, 'auth.reactivation.errors.generic'));
    },
    [endFlow],
  );

  /** Runs one request at a time with a fresh (non-expired) token. */
  const run = useCallback(
    async (action) => {
      if (inFlight.current) return;
      const current = readReactivation();
      if (!current) {
        endFlow('expired');
        return;
      }
      inFlight.current = true;
      setBusy(true);
      setError('');
      try {
        await action(current.token);
      } catch (err) {
        handleError(err);
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    },
    [endFlow, handleError],
  );

  const restore = async (token) => {
    const data = await authApi.reactivate(token);
    if (data?.mfaRequired && data.challengeToken) {
      // Defensive: the server asks for the second factor before issuing the session.
      clearReactivation();
      saveMfaChallenge({ challengeToken: data.challengeToken, expiresInSec: data.expiresInSec });
      navigate('/auth/mfa', { replace: true });
      return;
    }
    const result = await completeReactivation(data);
    if (!result?.ok) throw result?.error ?? new Error('Reactivation session failed');
    toast.success(
      t(isPendingDeletion ? 'auth.reactivation.success.deletionCancelled' : 'auth.reactivation.success.restored'),
    );
    navigate(postAuthPath(result.user), { replace: true });
  };

  const onRestore = () =>
    run(async (token) => {
      try {
        await restore(token);
      } catch (err) {
        if (isUncertainRestoreFailure(err)) restoreMaybeApplied.current = true;
        throw err;
      }
    });

  const submitDeletion = (code) =>
    run(async (token) => {
      try {
        const data = await authApi.requestDeletionFromReactivation({
          reactivationToken: token,
          emailCode: code || undefined,
        });
        clearReactivation();
        setContext(null);
        setScheduledDeletionAt(data?.scheduledDeletionAt ?? null);
        setView('deletionScheduled');
      } catch (err) {
        // Accounts without a password confirm deletion with an email code (the token is not spent).
        if (!code && requiresEmailCode(err)) {
          setView('emailCode');
          return;
        }
        throw err;
      }
    });

  const onSendCode = () =>
    run(async (token) => {
      await authApi.requestReactivationEmailCode(token);
      setCodeSent(true);
      setEmailCode('');
      setCooldown(EMAIL_CODE_RESEND_COOLDOWN_SEC);
    });

  const onSubmitEmailCode = (e) => {
    e.preventDefault();
    const trimmed = emailCode.replace(/\s+/g, '');
    if (trimmed.length !== EMAIL_CODE_LENGTH) {
      setError(t('auth.reactivation.emailCode.required'));
      return;
    }
    submitDeletion(trimmed);
  };

  const goLogin = () => {
    clearReactivation();
    navigate('/auth/login', { replace: true });
  };

  const renderOverview = () => {
    let title = 'auth.reactivation.deactivated.title';
    let lead = t('auth.reactivation.deactivated.lead');
    if (isPendingDeletion) {
      title = 'auth.reactivation.pendingDeletion.title';
      lead = t('auth.reactivation.pendingDeletion.lead', {
        date: formatDate(context?.scheduledDeletionAt, language),
      });
    } else if (isSuspended) {
      title = 'auth.reactivation.suspended.title';
      lead = suspensionMessage(context, t, language);
    }
    return (
      <>
        <h1 className="mfa-verify__title">{t(title)}</h1>
        <p className="mfa-verify__lead">{lead}</p>
        {isSuspended ? (
          <>
            <p className="account-reactivation__note">{t('auth.reactivation.suspended.deleteOnly')}</p>
            <SuspensionLinks t={t} />
          </>
        ) : null}
        <div className="mfa-verify__form">
          {canRestore ? (
            <button
              type="button"
              className="btn-gradient btn-gradient--auth-primary mfa-verify__submit"
              onClick={onRestore}
              disabled={busy}
            >
              {busy
                ? t('auth.reactivation.restoring')
                : t(isPendingDeletion ? 'auth.reactivation.cancelDeletion' : 'auth.reactivation.restore')}
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              className="account-reactivation__danger"
              onClick={() => {
                setError('');
                setView('confirmDelete');
              }}
              disabled={busy}
            >
              {t('auth.reactivation.deleteInstead')}
            </button>
          ) : null}
          <p className="mfa-verify__timer-hint mfa-verify__timer-hint--plain">
            {t('auth.reactivation.validityHint')}
          </p>
        </div>
      </>
    );
  };

  const renderConfirmDelete = () => (
    <>
      <h1 className="mfa-verify__title">{t('auth.reactivation.confirmDelete.title')}</h1>
      <p className="mfa-verify__lead">{t('auth.reactivation.confirmDelete.lead')}</p>
      <ul className="account-reactivation__list">
        <li>{t('auth.reactivation.confirmDelete.pointHidden')}</li>
        <li>{t('auth.reactivation.confirmDelete.pointGrace')}</li>
        <li>{t('auth.reactivation.confirmDelete.pointCancel')}</li>
      </ul>
      <div className="mfa-verify__form">
        <button
          type="button"
          className="account-reactivation__danger account-reactivation__danger--solid"
          onClick={() => submitDeletion()}
          disabled={busy}
        >
          {busy ? t('auth.reactivation.confirmDelete.submitting') : t('auth.reactivation.confirmDelete.submit')}
        </button>
        <button
          type="button"
          className="mfa-verify__help-link"
          onClick={() => {
            setError('');
            setView('overview');
          }}
          disabled={busy}
        >
          {t('auth.reactivation.confirmDelete.cancel')}
        </button>
      </div>
    </>
  );

  const renderEmailCode = () => (
    <>
      <h1 className="mfa-verify__title">{t('auth.reactivation.emailCode.title')}</h1>
      <p className="mfa-verify__lead">{t('auth.reactivation.emailCode.lead')}</p>
      <form className="mfa-verify__form" onSubmit={onSubmitEmailCode} noValidate>
        {codeSent ? (
          <>
            <MfaCodeField
              label={t('auth.reactivation.emailCode.label')}
              value={emailCode}
              onChange={(v) => {
                setEmailCode(v);
                setError('');
              }}
              mode="totp"
              variant="cells"
              disabled={busy}
              autoFocus
            />
            <p className="mfa-verify__timer-hint mfa-verify__timer-hint--plain">
              {t('auth.reactivation.emailCode.sent')}
            </p>
            <button
              type="submit"
              className="account-reactivation__danger account-reactivation__danger--solid"
              disabled={busy}
            >
              {busy ? t('auth.reactivation.confirmDelete.submitting') : t('auth.reactivation.emailCode.submit')}
            </button>
          </>
        ) : null}
        <button
          type="button"
          className={
            codeSent
              ? 'mfa-verify__help-link'
              : 'btn-gradient btn-gradient--auth-primary mfa-verify__submit'
          }
          onClick={onSendCode}
          disabled={busy || cooldown > 0}
        >
          {cooldown > 0
            ? t('auth.reactivation.emailCode.resendIn', { seconds: cooldown })
            : t(codeSent ? 'auth.reactivation.emailCode.resend' : 'auth.reactivation.emailCode.send')}
        </button>
        <button
          type="button"
          className="mfa-verify__help-link"
          onClick={() => {
            setError('');
            setView('overview');
          }}
          disabled={busy}
        >
          {t('auth.reactivation.confirmDelete.cancel')}
        </button>
      </form>
    </>
  );

  const renderTerminal = () => {
    if (view === 'deletionScheduled') {
      return (
        <>
          <h1 className="mfa-verify__title">{t('auth.reactivation.scheduled.title')}</h1>
          <p className="mfa-verify__lead">
            {scheduledDeletionAt
              ? t('auth.reactivation.scheduled.lead', { date: formatDate(scheduledDeletionAt, language) })
              : t('auth.reactivation.scheduled.leadNoDate')}
          </p>
          <button
            type="button"
            className="btn-gradient btn-gradient--auth-primary mfa-verify__submit"
            onClick={() => navigate('/', { replace: true })}
          >
            {t('auth.reactivation.scheduled.home')}
          </button>
        </>
      );
    }
    let title = 'auth.reactivation.expired.title';
    let lead = t(
      expiredReason === 'stateChanged' ? 'auth.reactivation.expired.stateChanged' : 'auth.reactivation.expired.lead',
    );
    if (view === 'maybeRestored') {
      title = 'auth.reactivation.maybeRestored.title';
      lead = t('auth.reactivation.maybeRestored.lead');
    } else if (view === 'restoreGone') {
      title = 'auth.reactivation.restoreGone.title';
      lead = t('auth.reactivation.restoreGone.lead');
    } else if (view === 'suspendedFinal') {
      title = 'auth.reactivation.suspended.title';
      lead = t('errors.ACCOUNT_SUSPENDED');
    }
    return (
      <>
        <h1 className="mfa-verify__title">{t(title)}</h1>
        <p className="mfa-verify__lead">{lead}</p>
        {view === 'suspendedFinal' ? <SuspensionLinks t={t} /> : null}
        <button
          type="button"
          className="btn-gradient btn-gradient--auth-primary mfa-verify__submit"
          onClick={goLogin}
        >
          {t('auth.reactivation.backToLogin')}
        </button>
      </>
    );
  };

  let body;
  if (view === 'overview' && context) body = renderOverview();
  else if (view === 'confirmDelete' && context) body = renderConfirmDelete();
  else if (view === 'emailCode' && context) body = renderEmailCode();
  else body = renderTerminal();

  const showBack = Boolean(context) && view === 'overview';

  return (
    <section className="auth auth--login auth--mfa account-reactivation">
      {showBack ? (
        <button type="button" className="back-arrow" onClick={goLogin} aria-label={t('common.back')}>
          <img src="/icon1/Vector.png" alt="" aria-hidden className="back-arrow__icon" />
        </button>
      ) : null}

      <div className="mfa-verify__shell">
        <div className="auth__logoCard mfa-verify__logo" aria-hidden="true">
          <BrandLogo className="auth__logoImg" decorative />
        </div>

        <div className="mfa-verify__card" aria-live="polite">
          {body}
          {error ? (
            <div className="auth__error account-reactivation__error" role="alert">
              <p>{error}</p>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
