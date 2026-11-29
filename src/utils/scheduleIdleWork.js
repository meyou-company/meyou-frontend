/**
 * Run work after the browser is idle (or after timeout), off the critical render path.
 * @returns {() => void} cancel scheduled work
 */
export function scheduleIdleWork(callback, { timeout = 3000 } = {}) {
  if (typeof window === 'undefined') {
    const id = setTimeout(callback, 0);
    return () => clearTimeout(id);
  }

  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(callback, { timeout });
    return () => {
      if (typeof cancelIdleCallback === 'function') cancelIdleCallback(id);
    };
  }

  const id = window.setTimeout(callback, 1);
  return () => window.clearTimeout(id);
}