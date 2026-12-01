/**
 * Fired synchronously when the user starts logging out (before the API call), so
 * per-user media (music) stops immediately instead of after the network round-trip.
 */
export const AUTH_LOGOUT_STARTED_EVENT = 'meyou:auth-logout-started';

export function dispatchAuthLogoutStarted() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(AUTH_LOGOUT_STARTED_EVENT));
}
