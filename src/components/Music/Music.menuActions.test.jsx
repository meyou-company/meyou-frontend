/**
 * Regression: track menu actions show the message that matches the real reason
 * (feature flag off vs. not implemented yet) instead of the old pre-Audius placeholder
 * "available after connecting music services".
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

const listUploads = vi.hoisted(() => vi.fn());
vi.mock('../../services/musicUploadApi', () => ({
  musicUploadApi: { listUploads, getUpload: vi.fn(), deleteUpload: vi.fn(), resubmit: vi.fn() },
}));

const stableT = (k) => k;
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: stableT }) }));
const toastMock = vi.hoisted(() => ({ error: vi.fn(), message: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast: toastMock }));
vi.mock('../Navigation/Header', () => ({ default: () => null }));
vi.mock('../../constants/profileIcons', () => ({ default: {} }));
vi.mock('./Music.scss', () => ({}));
for (const m of [
  './MusicSidebar',
  './MusicPlayerBar',
  './MusicFullscreenPlayer',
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

const menuProps = vi.hoisted(() => ({ current: null }));
vi.mock('./MusicTrackContextMenu', () => ({
  default: (props) => {
    menuProps.current = props;
    return null;
  },
}));
const pageState = vi.hoisted(() => ({ current: {} }));
vi.mock('../../hooks/useMusicPage', () => ({ useMusicPage: () => pageState.current }));
vi.doMock('./MusicGenreFilter', () => ({ default: () => null }));

Element.prototype.scrollIntoView = Element.prototype.scrollIntoView || (() => {});
const { default: Music } = await import('./Music');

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
  emptyVariant: 'default',
  catalogReady: true,
  hasMoreTrending: false,
  loadMoreTrending: () => {},
};
const track = { id: 't1', externalId: 'ext-1', title: 'T', artist: 'A' };

describe('<Music /> track menu actions', () => {
  afterEach(() => cleanup());

  it.each(['artist', 'stories', 'report'])('%s: "coming soon", not the old placeholder', (action) => {
    pageState.current = { ...basePage, sharingEnabled: true };
    render(<Music />);
    act(() => menuProps.current.onAction(action, track));
    expect(toastMock.message).toHaveBeenLastCalledWith('musicUi.actionComingSoon', { id: 'music-coming-soon' });
    expect(toastMock.message).not.toHaveBeenCalledWith('musicUi.actionNotAvailable');
  });

  it('share with sharing disabled by flag: specific localized reason', () => {
    pageState.current = { ...basePage, sharingEnabled: false };
    render(<Music />);
    act(() => menuProps.current.onAction('share', track));
    expect(toastMock.message).toHaveBeenLastCalledWith('errors.MUSIC_SHARING_DISABLED', {
      id: 'music-sharing-disabled',
    });
  });

  it('add to playlist opens the picker (no "unavailable" toast)', () => {
    toastMock.message.mockClear();
    pageState.current = { ...basePage, sharingEnabled: true };
    render(<Music />);
    act(() => menuProps.current.onAction('playlist', track));
    expect(toastMock.message).not.toHaveBeenCalled();
  });
});
