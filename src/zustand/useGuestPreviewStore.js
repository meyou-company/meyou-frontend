import { create } from 'zustand';

export function getGuestPreviewProfilePath(pathname = '/profile') {
  const match = pathname.match(/^\/profile\/([^/]+)(?:\/(?:photos|friends))?\/?$/);
  return match && match[1] !== 'photos' ? `/profile/${match[1]}` : '/profile';
}

/** Frontend-only public preview, scoped to the selected profile; auth is unchanged. */
export const useGuestPreviewStore = create((set, get) => ({
  enabled: false,
  profilePath: null,
  setEnabled: (enabled, pathname) => set({
    enabled: Boolean(enabled),
    profilePath: enabled ? getGuestPreviewProfilePath(pathname) : null,
  }),
  toggle: (pathname) => get().setEnabled(!get().enabled, pathname),
}));
