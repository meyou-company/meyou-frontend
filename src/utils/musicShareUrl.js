const ORIGIN = typeof window !== 'undefined' ? window.location.origin : '';

export function buildMusicTrackSharePath(provider, externalTrackId) {
  const p = encodeURIComponent(String(provider || 'audius').trim().toLowerCase());
  const id = encodeURIComponent(String(externalTrackId || '').trim());
  return `/music/track/${p}/${id}`;
}

export function buildMusicPlaylistSharePath(playlistId) {
  return `/music/playlist/${encodeURIComponent(String(playlistId))}`;
}

export function buildMusicTrackShareUrl(provider, externalTrackId) {
  return `${ORIGIN}${buildMusicTrackSharePath(provider, externalTrackId)}`;
}

export function buildMusicPlaylistShareUrl(playlistId) {
  return `${ORIGIN}${buildMusicPlaylistSharePath(playlistId)}`;
}