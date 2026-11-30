/**
 * @param {import('../components/Music/musicTypes').MusicUiTrack | null} track
 * @param {boolean} isPlaying
 */
export function syncMusicMediaSession(track, isPlaying) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession;
  if (!track) {
    ms.metadata = null;
    return;
  }
  const artwork = track.artworkUrl
    ? [{ src: track.artworkUrl, sizes: '512x512', type: 'image/jpeg' }]
    : [];
  ms.metadata = new MediaMetadata({
    title: track.title,
    artist: track.artist,
    album: track.album || '',
    artwork,
  });
  ms.playbackState = isPlaying ? 'playing' : 'paused';
}

/**
 * @param {{
 *   onPlay: () => void;
 *   onPause: () => void;
 *   onNext: () => void;
 *   onPrev: () => void;
 *   onSeek?: (sec: number) => void;
 * }} handlers
 */
export function bindMusicMediaSessionHandlers(handlers) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return () => {};
  const ms = navigator.mediaSession;
  ms.setActionHandler('play', () => handlers.onPlay());
  ms.setActionHandler('pause', () => handlers.onPause());
  ms.setActionHandler('previoustrack', () => handlers.onPrev());
  ms.setActionHandler('nexttrack', () => handlers.onNext());
  if (handlers.onSeek) {
    ms.setActionHandler('seekto', (details) => {
      if (details.seekTime != null) handlers.onSeek?.(details.seekTime);
    });
  }
  return () => {
    ms.setActionHandler('play', null);
    ms.setActionHandler('pause', null);
    ms.setActionHandler('previoustrack', null);
    ms.setActionHandler('nexttrack', null);
    ms.setActionHandler('seekto', null);
  };
}