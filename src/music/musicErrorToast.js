/**
 * Stable sonner toast options for music API errors.
 *
 * Repeated failures with the same `MUSIC_*` code (e.g. 403 MUSIC_CATALOG_UNAVAILABLE on
 * every play / load attempt) replace the visible toast instead of stacking duplicates.
 * Other errors keep default behaviour (new toast each time).
 *
 * @param {string | null | undefined} code API error code
 * @returns {{ id: string } | undefined}
 */
export function musicErrorToastOptions(code) {
  return typeof code === 'string' && code.startsWith('MUSIC_') ? { id: `music-error:${code}` } : undefined;
}
