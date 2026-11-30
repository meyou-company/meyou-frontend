import { mapApiTrackToUi } from './musicTrackModel';

export function mapLibraryItemToUi(item) {
  const base = item.track
    ? mapApiTrackToUi(item.track)
    : mapApiTrackToUi({
        externalId: item.externalTrackId,
        title: item.titleSnapshot ?? '—',
        artist: item.artistSnapshot ?? '—',
        duration: 0,
        rightsStatus: 'unknown',
        isStreamable: null,
      });
  return {
    ...base,
    inLibrary: true,
    isLiked: Boolean(item.isFavorite),
    playbackAllowed: item.playbackAllowed !== false,
    unavailable: item.track == null,
  };
}