import { mapLibraryItemToUi } from './musicLibraryModel';

export function mapPlaylistTracksToUi(detail) {
  const rows = detail?.tracks ?? [];
  return rows
    .map((row) => {
      const base = row.track
        ? mapLibraryItemToUi({
            track: row.track,
            externalTrackId: row.externalTrackId,
            isFavorite: false,
            playbackAllowed: row.playbackAllowed,
          })
        : mapLibraryItemToUi({
            externalTrackId: row.externalTrackId,
            titleSnapshot: '—',
            artistSnapshot: '—',
            playbackAllowed: row.playbackAllowed,
          });
      return base;
    })
    .filter(Boolean);
}