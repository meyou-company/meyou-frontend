import { mapApiTrackToUi } from './musicTrackModel';

export function mapLibraryItemToUi(item) {
  const provider = item.provider ?? item.track?.provider ?? 'audius';
  const base = item.track
    ? mapApiTrackToUi(item.track)
    : mapApiTrackToUi({
        provider,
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