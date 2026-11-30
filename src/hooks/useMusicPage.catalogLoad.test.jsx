import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const getIntegrationStatus = vi.fn();
const getTrending = vi.fn();
const listGenres = vi.fn();

vi.mock('../services/musicApi', () => ({
  musicApi: {
    getIntegrationStatus: (...a) => getIntegrationStatus(...a),
    getTrending: (...a) => getTrending(...a),
    listGenres: (...a) => listGenres(...a),
    searchTracks: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('../services/musicLibraryApi', () => ({
  musicLibraryApi: {
    getFlags: vi.fn().mockResolvedValue([]),
    getLibrarySummary: vi.fn().mockResolvedValue({ total: 0, favorites: 0 }),
    listLibrary: vi.fn().mockResolvedValue({ items: [] }),
    listHistory: vi.fn().mockResolvedValue({ items: [] }),
    listPlaylists: vi.fn().mockResolvedValue({ items: [] }),
  },
}));

const stableT = (k) => k;
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: stableT }),
}));

vi.mock('sonner', () => ({
  toast: { error: vi.fn(), message: vi.fn() },
}));

const playerState = {
  playTrack: vi.fn(),
  playbackStatus: 'idle',
  enqueueTracks: vi.fn(),
  currentTrack: null,
};
vi.mock('../zustand/useMusicPlayerStore', () => ({
  useMusicPlayerStore: Object.assign((sel) => sel(playerState), {
    getState: () => playerState,
    setState: vi.fn(),
  }),
}));

const { useMusicPage } = await import('./useMusicPage');

describe('useMusicPage catalog load', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getIntegrationStatus.mockResolvedValue({ integrationEnabled: true });
    getTrending.mockResolvedValue([{ externalId: '1', title: 'A', provider: 'audius' }]);
    listGenres.mockResolvedValue([]);
  });

  it('loads catalog once on mount (no render loop)', async () => {
    const { rerender } = renderHook(() => useMusicPage());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    for (let i = 0; i < 8; i += 1) {
      rerender();
    }
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(getTrending).toHaveBeenCalledTimes(1);
    expect(listGenres).toHaveBeenCalledTimes(1);
  });

  it('does not refetch after 400 trending', async () => {
    const err = new Error('bad');
    err.response = { status: 400 };
    getTrending.mockRejectedValueOnce(err);
    const { rerender } = renderHook(() => useMusicPage());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 80));
    });
    rerender();
    rerender();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(getTrending).toHaveBeenCalledTimes(1);
    expect(listGenres).toHaveBeenCalledTimes(1);
  });

  it('skips catalog when integration disabled', async () => {
    getIntegrationStatus.mockResolvedValueOnce({ integrationEnabled: false });
    renderHook(() => useMusicPage());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(getTrending).not.toHaveBeenCalled();
    expect(listGenres).not.toHaveBeenCalled();
  });
});