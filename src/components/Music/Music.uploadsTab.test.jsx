/**
 * Regression: "My uploads" tab must not refetch uploads on every <Music /> re-render
 * (player `currentTime` ticks re-render the page ~4×/s while playing).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

// Vitest runs without `globals`, so Testing Library's auto-cleanup is not registered:
// unmount after every test, otherwise mounted components keep debounce timers alive and
// they can fire after the jsdom environment is torn down ("window is not defined").
afterEach(() => {
  cleanup();
});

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

const musicPageValue = {
  activeTab: 'myUploads',
  setActiveTab: vi.fn(),
  userUploadsEnabled: true,
  catalogReady: true,
  showForYouSections: false,
  searched: [],
  recommended: [],
  popular: [],
  recent: [],
  favorites: [],
  genres: [],
  tracks: [],
  library: { playlists: [], loadPlaylists: vi.fn() },
  loadError: '',
  loading: false,
};
vi.mock('../../hooks/useMusicPage', () => ({
  useMusicPage: () => ({ ...musicPageValue }),
}));

// jsdom lacks scrollIntoView (used for the active tab chip).
Element.prototype.scrollIntoView = Element.prototype.scrollIntoView || (() => {});
const { default: Music } = await import('./Music');

describe('<Music /> My uploads tab', () => {
  beforeEach(() => {
    listUploads.mockReset();
    listUploads.mockResolvedValue({ items: [] });
  });

  it('loads uploads once; playback progress ticks do not refetch', async () => {
    render(<Music />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    for (let i = 1; i <= 12; i += 1) {
      await act(async () => {
        store.current.setState({ currentTime: i * 0.25 });
      });
    }
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(listUploads).toHaveBeenCalledTimes(1);
  });
});
