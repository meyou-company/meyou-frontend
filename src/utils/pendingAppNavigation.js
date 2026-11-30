const STORAGE_KEY = 'lunmeyo_pending_app_nav';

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