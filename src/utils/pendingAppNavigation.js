import { AGE_CONFIRMATION_PATH } from './ageConfirmation';

const STORAGE_KEY = 'lunmeyo_pending_app_nav';

/** Steps before the app, never a place to return to: after saving, the person would stay on the same form. */
const ONBOARDING_PATHS = ['/users/profile/complete', AGE_CONFIRMATION_PATH];

/**
 * @param {string} path pathname + search (must be same-origin relative)
 */
export function isSafeInternalAppPath(path) {
  if (typeof path !== 'string' || !path.startsWith('/')) return false;
  if (path.startsWith('//')) return false;
  if (path.includes('://')) return false;
  if (path.includes('\\')) return false;
  const lowered = path.toLowerCase();
  if (lowered.startsWith('/auth/')) return false;
  if (ONBOARDING_PATHS.includes(lowered.split(/[?#]/)[0].replace(/\/+$/, ''))) return false;
  return true;
}

export function setPendingAppNavigation(path) {
  if (typeof sessionStorage === 'undefined') return;
  if (!isSafeInternalAppPath(path)) return;
  sessionStorage.setItem(STORAGE_KEY, path);
}

export function peekPendingAppNavigation() {
  if (typeof sessionStorage === 'undefined') return null;
  const raw = sessionStorage.getItem(STORAGE_KEY);
  return isSafeInternalAppPath(raw) ? raw : null;
}

export function consumePendingAppNavigation() {
  if (typeof sessionStorage === 'undefined') return null;
  const raw = sessionStorage.getItem(STORAGE_KEY);
  sessionStorage.removeItem(STORAGE_KEY);
  return isSafeInternalAppPath(raw) ? raw : null;
}

export function resolvePostAuthDestination(fallback = '/profile') {
  return consumePendingAppNavigation() || fallback;
}

export function clearPendingAppNavigation() {
  if (typeof sessionStorage === 'undefined') return;
  sessionStorage.removeItem(STORAGE_KEY);
}

/** Drop stale deep links when a different account signs in without an explicit logout. */
export function clearPendingAppNavigationIfUserChanged(previousUserId, nextUserId) {
  if (previousUserId == null || nextUserId == null) return;
  if (String(previousUserId) === String(nextUserId)) return;
  clearPendingAppNavigation();
}

function isUserEmailVerified(user) {
  if (!user) return false;
  return (
    user.isVerified === true ||
    user.emailVerified === true ||
    user.email_verified === true ||
    Boolean(user.emailVerifiedAt)
  );
}

/**
 * Next route after legal terms — keeps pending nav until verify/complete are done.
 */
export function resolveDestinationAfterTermsAccepted(user, fallback = '/profile') {
  if (!isUserEmailVerified(user)) return '/auth/verify-email';
  if (user.profileCompleted !== true) return '/users/profile/complete';
  return resolvePostAuthDestination(fallback);
}