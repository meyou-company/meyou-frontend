import { MUSIC_FALLBACK_GENRE_IDS } from './musicTypes';

const COVER_GRADIENTS = [
  ['#ff6cc2', '#8d75ff'],
  ['#4f6bff', '#ff4fb1'],
  ['#7c5dfa', '#c4b5fd'],
  ['#f472b6', '#a78bfa'],
  ['#60a5fa', '#e879f9'],
  ['#34d399', '#6366f1'],
];

export function coverGradientForId(id) {
  let hash = 0;
  const s = String(id ?? '');
  for (let i = 0; i < s.length; i += 1) {
    hash = (hash + s.charCodeAt(i) * (i + 1)) % 997;
  }
  const pair = COVER_GRADIENTS[hash % COVER_GRADIENTS.length];
  return `linear-gradient(135deg, ${pair[0]}, ${pair[1]})`;
}

/**
 * @param {import('./musicTypes').NormalizedTrackDto} raw
 * @param {{ tags?: string[] }} [opts]
 * @returns {import('./musicTypes').MusicUiTrack}
 */
export function mapApiTrackToUi(raw, opts = {}) {
  const externalId = String(raw?.externalId ?? raw?.id ?? '').trim();
  const title = String(raw?.title ?? '').trim() || '—';
  const artist = String(raw?.artist ?? '').trim() || '—';
  const artworkUrl = raw?.artwork?.url?.trim() || null;
  const durationSec = Math.max(0, Math.floor(Number(raw?.duration) || 0));

  const provider = String(raw?.provider ?? 'audius').trim().toLowerCase() || 'audius';

  return {
    id: externalId || String(raw?.id ?? ''),
    provider,
    externalId,
    title,
    artist,
    album: '',
    genre: raw?.genre ?? null,
    durationSec,
    artworkUrl,
    coverGradient: coverGradientForId(externalId || title),
    rightsStatus: raw?.rightsStatus ?? 'unknown',
    isStreamable: raw?.isStreamable ?? null,
    isLiked: false,
    inLibrary: false,
    isOwn: false,
    tags: opts.tags ?? [],
  };
}

/**
 * @param {import('./musicTypes').NormalizedTrackDto[]} rows
 */
export function mapApiTracksToUi(rows, opts) {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => mapApiTrackToUi(row, opts));
}

/** Playback allowed only with explicit clearance (stage 3.2 policy). */
export function canStreamUiTrack(track) {
  if (!track?.externalId) return false;
  if (track.unavailable) return false;
  if (track.playbackAllowed === false) return false;
  if (track.isStreamable === false) return false;
  return track.rightsStatus === 'cleared';
}

/**
 * @param {{ id?: string, name?: string }[]} genres
 * @returns {{ id: string, name: string }[]}
 */
export function normalizeGenreList(genres) {
  if (!Array.isArray(genres) || !genres.length) {
    return MUSIC_FALLBACK_GENRE_IDS.map((id) => ({ id, name: id }));
  }
  return genres
    .map((g) => ({
      id: String(g?.id ?? g?.name ?? '').trim(),
      name: String(g?.name ?? g?.id ?? '').trim(),
    }))
    .filter((g) => g.id);
}