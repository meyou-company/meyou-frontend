import { lazy } from 'react';

/**
 * Lazy widget import without full-page stale-chunk reload.
 * Route chunks (lazyPage) and i18n bootstrap keep their own recovery.
 *
 * @param {() => Promise<{ default: React.ComponentType }>} factory
 */
export function lazyWidget(factory) {
  return lazy(factory);
}