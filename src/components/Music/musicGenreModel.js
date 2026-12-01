/**
 * Genre chips display model (UI only).
 *
 * The list itself always comes from `GET /music/genres`; this module only decides the
 * display order. Genre `id` values are sent to the API unchanged.
 */

/** Display priority of the collapsed row (normalized keys, not API values). */
export const MUSIC_PRIMARY_GENRE_KEYS = ['pop', 'electronic', 'rock', 'hiphoprap', 'jazz', 'classical'];

/** Number of genres shown next to "All" while collapsed. */
export const MUSIC_PRIMARY_GENRE_COUNT = MUSIC_PRIMARY_GENRE_KEYS.length;

/** Legacy fallback ids that map onto a primary key. */
const GENRE_KEY_ALIASES = { hiphop: 'hiphoprap' };

/**
 * Stable i18n key for an API genre id: `Hip-Hop/Rap` → `hiphoprap`, `R&B/Soul` → `rbsoul`.
 * @param {string} id
 */
export function musicGenreKey(id) {
  return String(id ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function priorityOf(genre) {
  const key = musicGenreKey(genre.id);
  const ix = MUSIC_PRIMARY_GENRE_KEYS.indexOf(GENRE_KEY_ALIASES[key] ?? key);
  return ix < 0 ? Number.POSITIVE_INFINITY : ix;
}

/**
 * Splits API genres into the always-visible primary row and the expandable rest.
 * Primary = known priority genres present in the API list (priority order), topped up
 * with the next API genres when some are missing. The rest keeps API order.
 *
 * @param {{ id: string, name: string }[]} genres
 * @returns {{ primary: { id: string, name: string }[], extra: { id: string, name: string }[] }}
 */
export function splitMusicGenres(genres) {
  const list = Array.isArray(genres) ? genres.filter((g) => g?.id) : [];
  const prioritized = list
    .map((genre, index) => ({ genre, index, priority: priorityOf(genre) }))
    .filter((row) => Number.isFinite(row.priority))
    .sort((a, b) => a.priority - b.priority || a.index - b.index)
    .map((row) => row.genre);

  const primary = prioritized.slice(0, MUSIC_PRIMARY_GENRE_COUNT);
  for (const genre of list) {
    if (primary.length >= MUSIC_PRIMARY_GENRE_COUNT) break;
    if (!primary.includes(genre)) primary.push(genre);
  }
  const extra = list.filter((genre) => !primary.includes(genre));
  return { primary, extra };
}
