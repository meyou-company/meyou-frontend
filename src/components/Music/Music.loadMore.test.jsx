/**
 * Regression: "Load more" must not be offered when the catalog is not available
 * (403 MUSIC_CATALOG_UNAVAILABLE / integration off / failed load) — it only produced
 * repeated 403 requests and duplicate toasts.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const listUploads = vi.hoisted(() => vi.fn());
vi.mock('../../services/musicUploadApi', () => ({
  musicUploadApi: { listUploads, getUpload: vi.fn(), deleteUpload: vi.fn(), resubmit: vi.fn() },
}));

const stableT = (k) => k;
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: stableT }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }));
vi.mock('../Navigation/Header', () => ({ default: () => null }));
vi.mock('../../constants/profileIcons', () => ({ default: {} }));
vi.mock('./Music.scss', () => ({}));
for (const m of [
  './MusicSidebar',
  './MusicPlayerBar',
  './MusicFullscreenPlayer',
  './MusicTrackContextMenu',
  './MusicMyMusicPanel',
  './MusicPlaylistsPanel',
  './MusicMyUploadsPanel',
  './MusicPlaylistDetailModal',
  './MusicAddToPlaylistModal',
  './MusicShareModal',
  './MusicUploadModal',
  './MusicSectionBlock',
  './MusicEmptyState',
]) {
  vi.doMock(m, () => ({ default: () => null }));
}

const store = vi.hoisted(() => ({ current: null }));
vi.mock('../../zustand/useMusicPlayerStore', async () => {
  const { create: createStore } = await import('zustand');
  const noop = () => {};
  store.current = createStore(() => ({
    currentTrack: { id: 't1' },
    isPlaying: true,
    currentTime: 0,
    volume: 1,
    isMuted: false,
    shuffle: false,
    repeatMode: 'off',
    musicPageFullscreen: false,
    togglePlay: noop,
    playNext: noop,
    playPrev: noop,
    toggleShuffle: noop,
    cycleRepeatMode: noop,
    setVolume: noop,
    toggleMute: noop,
    seek: noop,
    dismissPlayer: noop,
    setMusicPageFullscreen: noop,
  }));
  return { useMusicPlayerStore: store.current };
});

const pageState = vi.hoisted(() => ({ current: {} }));
const basePage = {
  activeTab: 'forYou',
  setActiveTab: () => {},
  userUploadsEnabled: false,
  showForYouSections: true,
  searched: [],
  recommended: [],
  popular: [],
  recent: [],
  favorites: [],
  genres: [],
  tracks: [],
  library: { playlists: [], loadPlaylists: () => {} },
  loadError: '',
  loading: false,
  debouncedSearch: '',
  emptyVariant: 'accessDenied',
  loadMoreTrending: () => {},
};
vi.mock('../../hooks/useMusicPage', () => ({
  useMusicPage: () => pageState.current,
}));
vi.doMock('./MusicGenreFilter', () => ({ default: () => null }));

// jsdom lacks scrollIntoView (used for the active tab chip).
Element.prototype.scrollIntoView = Element.prototype.scrollIntoView || (() => {});
const { default: Music } = await import('./Music');

describe('<Music /> load more', () => {
  afterEach(() => cleanup());

  it('hidden when catalog access is denied even if hasMoreTrending is still true', () => {
    pageState.current = { ...basePage, catalogReady: false, hasMoreTrending: true };
    render(<Music />);
    expect(screen.queryByText('musicUi.loadMore')).toBeNull();
  });

  it('shown only when the catalog is ready and more pages exist', () => {
    pageState.current = { ...basePage, catalogReady: true, hasMoreTrending: true, emptyVariant: 'default' };
    render(<Music />);
    expect(screen.queryByText('musicUi.loadMore')).not.toBeNull();
  });
});
