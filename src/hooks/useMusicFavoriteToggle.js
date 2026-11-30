import { useCallback } from 'react';
import { useMusicLibrary } from './useMusicLibrary';
import { useMusicPlayerStore } from '../zustand/useMusicPlayerStore';
import { useAuthStore } from '../zustand/useAuthStore';

/** Shared favorite toggle for global mini-player (stage 6). */
export function useMusicFavoriteToggle() {
  const authed = useAuthStore((s) => s.isAuthed);
  const library = useMusicLibrary({ enabled: authed });
  const patchCurrentTrack = useMusicPlayerStore((s) => s.patchCurrentTrack);

  return useCallback(
    async (track) => {
      if (!track?.externalId) return;
      const result = await library.toggleFavorite(track);
      if (!result) return;
      const current = useMusicPlayerStore.getState().currentTrack;
      if (current?.externalId === track.externalId) {
        patchCurrentTrack({ isLiked: result.isLiked, inLibrary: result.inLibrary ?? current.inLibrary });
      }
    },
    [library, patchCurrentTrack],
  );
}