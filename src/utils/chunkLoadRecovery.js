export const CHUNK_RELOAD_PREFIX = 'lunmeyo-chunk-reload:';

/** Single session key for all i18n locale JSON chunks (parallel en+active must not double-reload). */
export const LOCALE_CHUNK_RELOAD_MODULE_ID = 'locale-i18n';

export function isStaleChunkLoadError(error) {
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes('Failed to fetch dynamically imported module') ||
    message.includes('Importing a module script failed') ||
    (error instanceof Error && error.name === 'ChunkLoadError')
  );
}

/**
 * One hard reload per `moduleId` per tab session (stale hashed chunk after deploy).
 * Skipped when the browser reports offline — avoids reload loops on ordinary connectivity loss.
 *
 * @returns {boolean} `true` if `location.reload()` was invoked
 */
export function tryReloadOnceForStaleChunk(moduleId) {
  if (!moduleId || typeof sessionStorage === 'undefined' || typeof window === 'undefined') {
    return false;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }

  const key = `${CHUNK_RELOAD_PREFIX}${moduleId}`;
  if (sessionStorage.getItem(key)) {
    return false;
  }

  sessionStorage.setItem(key, '1');
  window.location.reload();
  return true;
}