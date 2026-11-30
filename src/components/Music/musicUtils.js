export function formatTrackDuration(totalSec) {
  const sec = Math.max(0, Math.floor(Number(totalSec) || 0));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function filterTracksByQuery(tracks, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return tracks;
  return tracks.filter((track) => {
    const hay = [track.title, track.artist, track.album].filter(Boolean).join(' ').toLowerCase();
    return hay.includes(q);
  });
}

export function tracksForTab(tracks, tabId) {
  switch (tabId) {
    case 'myMusic':
      return tracks.filter((t) => t.inLibrary);
    case 'myUploads':
      return tracks.filter((t) => t.isOwn);
    case 'playlists':
      return tracks.filter((t) => t.inLibrary || t.isLiked);
  case 'forYou':
    default:
      return tracks;
  }
}

export function tracksWithTag(tracks, tag) {
  return tracks.filter((t) => t.tags?.includes(tag));
}

export function tracksByIds(tracks, ids) {
  const map = new Map(tracks.map((t) => [t.id, t]));
  return ids.map((id) => map.get(id)).filter(Boolean);
}

export function tracksLiked(tracks) {
  return tracks.filter((t) => t.isLiked);
}