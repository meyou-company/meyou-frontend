import {
  isPublicPath,
  normalizePathname,
  OAUTH_CALLBACK_PATHS,
} from '../constants/publicRoutes';
import {
  ACCOUNT_DELETION_PATH,
  AGE_CONFIRMATION_PATH,
  isOpenWithoutAgeConfirmation,
  needsAgeConfirmation,
} from '../utils/ageConfirmation';
import { hasAcceptedTerms } from '../utils/authTerms';
import { setPendingAppNavigation } from '../utils/pendingAppNavigation';

/** Public auth screens stay mountable during bootstrap and when a session exists (pre–nav-guard behavior). */
export const PUBLIC_AUTH_FORM_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/forgot-password',
]);

const PROFILE_COMPLETE_PATH = '/users/profile/complete';

export function isEmailVerifiedUser(user) {
  if (!user) return false;
  return (
    user.isVerified === true ||
    user.emailVerified === true ||
    user.email_verified === true ||
    Boolean(user.emailVerifiedAt)
  );
}

/**
 * Pure guard decision for unit tests and ProfileGuard.
 * @returns {{ renderChildren: boolean, redirect: null | { to: string, replace?: boolean, state?: object }, phase: string }}
 */
export function resolveProfileGuardState({
  pathname,
  isAuthLoading,
  isAuthed,
  user,
  isSessionRecovering = false,
}) {
  const isPublicPage = isPublicPath(pathname);

  if (isAuthLoading) {
    const path = normalizePathname(pathname);
    const allowDuringBootstrap =
      isPublicPath(pathname) &&
      (path === '/' ||
        PUBLIC_AUTH_FORM_PATHS.has(path) ||
        OAUTH_CALLBACK_PATHS.has(path));
    if (allowDuringBootstrap) {
      return { phase: 'loading-public', renderChildren: true, redirect: null };
    }
    return { phase: 'loading', renderChildren: false, redirect: null };
  }

  // Session restore hit a temporary failure (offline / 5xx / 429 …): not a guest yet — wait, no login redirect.
  // Nothing protected is rendered, so this never grants access without a valid session.
  if (isSessionRecovering && (!isAuthed || !user) && !isPublicPage) {
    return { phase: 'recovering', renderChildren: false, redirect: null };
  }

  if ((!isAuthed || !user) && !isPublicPage) {
    const returnPath = pathname;
    setPendingAppNavigation(returnPath);
    return {
      phase: 'unauthorized',
      renderChildren: false,
      redirect: {
        to: '/auth/login',
        replace: true,
        state: { redirectTo: returnPath },
      },
    };
  }

  if (!user) {
    return { phase: 'public-guest', renderChildren: true, redirect: null };
  }

  if (pathname.startsWith('/admin') && user.ageConfirmedAt !== null) {
    return { phase: 'admin', renderChildren: true, redirect: null };
  }

  const isVerified = isEmailVerifiedUser(user);
  const needsTerms = !hasAcceptedTerms(user);
  const isLegalPage = pathname.startsWith('/legal/');
  const isVerifyEmailPage = pathname === '/auth/verify-email';

  if (needsTerms && !isLegalPage) {
    return {
      phase: 'terms',
      renderChildren: false,
      redirect: { to: '/legal/accept-terms', replace: true },
    };
  }

  if (!isVerified && !isVerifyEmailPage && !isPublicPage) {
    return {
      phase: 'verify-email',
      renderChildren: false,
      redirect: { to: '/auth/verify-email', replace: true },
    };
  }

  if (
    isVerified &&
    user.profileCompleted === false &&
    pathname !== PROFILE_COMPLETE_PATH &&
    normalizePathname(pathname) !== ACCOUNT_DELETION_PATH &&
    !isPublicPage
  ) {
    return {
      phase: 'complete-profile',
      renderChildren: false,
      redirect: { to: PROFILE_COMPLETE_PATH, replace: true },
    };
  }

  if (
    needsAgeConfirmation(user) &&
    !isPublicPage &&
    !isOpenWithoutAgeConfirmation(normalizePathname(pathname))
  ) {
    setPendingAppNavigation(pathname);
    return {
      phase: 'confirm-age',
      renderChildren: false,
      redirect: { to: AGE_CONFIRMATION_PATH, replace: true },
    };
  }

  return { phase: 'ready', renderChildren: true, redirect: null };
}