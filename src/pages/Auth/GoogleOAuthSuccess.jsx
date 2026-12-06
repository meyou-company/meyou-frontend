import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

import { readOAuthQueryError, restoreOAuthSession } from '../../services/authSession';
import { useAuthStore } from '../../zustand/useAuthStore';
import AuthLoadingScreen from '../../components/Auth/AuthLoadingScreen';
import { hasAcceptedTerms } from '../../utils/authTerms';
import { resolvePostAuthDestination } from '../../utils/pendingAppNavigation';
import { getApiErrorCode } from '../../utils/getApiErrorMessage';
import {
  captureReactivationFromError,
  describeAuthError,
  REACTIVATION_ROUTE,
} from '../../utils/reactivationSession';

/** Google refusals worth explaining on the login screen (no body / token is passed along, only the code). */
const OAUTH_LOGIN_NOTICE_CODES = new Set(['ACCOUNT_DELETED', 'ACCOUNT_SUSPENDED']);

function postAuthPath(user) {
  const needsTerms = !hasAcceptedTerms(user);
  if (needsTerms) return '/legal/accept-terms';

  const verified =
    user.isVerified === true ||
    user.emailVerified === true ||
    Boolean(user.emailVerifiedAt || user.email_verified);
  if (!verified) return '/auth/verify-email';
  if (user.profileCompleted !== true) return '/users/profile/complete';
  return resolvePostAuthDestination('/profile');
}

/**
 * Після Google: бекенд редіректить на
 * `/auth/google/success?oauth_code=<uuid>`; токени — через POST /auth/oauth/exchange + cookies.
 */
export default function GoogleOAuthSuccess() {
  const navigate = useNavigate();
  const setAuth = useAuthStore.setState;

  useEffect(() => {
    let cancelled = false;
    setAuth({ isAuthLoading: true });

    (async () => {
      if (readOAuthQueryError()) {
        useAuthStore.getState().clearSession();
        if (!cancelled) {
          setAuth({ isAuthLoading: false });
          navigate('/auth/login', { replace: true });
        }
        return;
      }
      try {
        const session = await restoreOAuthSession(setAuth);
        if (cancelled) return;
        if (session?.mfaRequired) {
          navigate('/auth/mfa', { replace: true });
          return;
        }
        navigate(postAuthPath(session), { replace: true });
      } catch (err) {
        console.error('[google oauth] session failed:', describeAuthError(err));
        if (cancelled) return;
        useAuthStore.getState().clearSession();
        // Account lifecycle: `kind: reactivation_required` from /auth/oauth/exchange (Google identity verified,
        // account deactivated / pending deletion / suspended). No session exists; token kept in memory only.
        if (captureReactivationFromError(err, { source: 'google' })) {
          navigate(REACTIVATION_ROUTE, { replace: true });
          return;
        }
        const code = getApiErrorCode(err);
        navigate('/auth/login', {
          replace: true,
          state: OAUTH_LOGIN_NOTICE_CODES.has(code) ? { authErrorCode: code } : undefined,
        });
      } finally {
        if (!cancelled) setAuth({ isAuthLoading: false });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [navigate, setAuth]);

  return <AuthLoadingScreen messageKey="auth.google.loading" />;
}
