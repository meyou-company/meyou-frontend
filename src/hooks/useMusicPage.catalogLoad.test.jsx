import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';

// Vitest runs without `globals`, so Testing Library's auto-cleanup is not registered:
// unmount after every test, otherwise mounted components keep debounce timers alive and
// they can fire after the jsdom environment is torn down ("window is not defined").
afterEach(() => {
  cleanup();
});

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

  it('genre change refetches trending only (genres list loaded once)', async () => {
    const { result } = renderHook(() => useMusicPage());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    await act(async () => {
      result.current.setSelectedGenre('rock');
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(getTrending).toHaveBeenCalledTimes(2);
    expect(getTrending).toHaveBeenLastCalledWith(expect.objectContaining({ genre: 'rock' }));
    expect(listGenres).toHaveBeenCalledTimes(1);
  });

  it('clearing search restores loaded catalog without refetching trending', async () => {
    const { result } = renderHook(() => useMusicPage());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(getTrending).toHaveBeenCalledTimes(1);
    await act(async () => {
      result.current.setSearch('abc');
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 600));
    });
    await act(async () => {
      result.current.setSearch('');
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 600));
    });
    expect(getTrending).toHaveBeenCalledTimes(1);
    expect(result.current.tracks.map((tr) => tr.externalId)).toEqual(['1']);
  });

  it('player state changes (progress / play-pause) do not trigger catalog or library requests', async () => {
    const { musicLibraryApi } = await import('../services/musicLibraryApi');
    const { rerender } = renderHook(() => useMusicPage());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    const before = {
      trending: getTrending.mock.calls.length,
      history: musicLibraryApi.listHistory.mock.calls.length,
      playlists: musicLibraryApi.listPlaylists.mock.calls.length,
      library: musicLibraryApi.listLibrary.mock.calls.length,
    };
    for (let i = 0; i < 12; i += 1) {
      playerState.playbackStatus = i % 2 ? 'playing' : 'paused';
      rerender();
    }
    playerState.playbackStatus = 'idle';
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(getTrending.mock.calls.length).toBe(before.trending);
    expect(musicLibraryApi.listHistory.mock.calls.length).toBe(before.history);
    expect(musicLibraryApi.listPlaylists.mock.calls.length).toBe(before.playlists);
    expect(musicLibraryApi.listLibrary.mock.calls.length).toBe(before.library);
  });

  describe('catalog access denied (403 MUSIC_CATALOG_UNAVAILABLE)', () => {
    const denied = () =>
      Object.assign(new Error('forbidden'), {
        response: { status: 403, data: { code: 'MUSIC_CATALOG_UNAVAILABLE', message: 'restricted' } },
      });

    it('no "load more" state and no further catalog requests or toasts', async () => {
      const { toast } = await import('sonner');
      getTrending.mockRejectedValue(denied());
      const { result } = renderHook(() => useMusicPage());
      await act(async () => {
        await new Promise((r) => setTimeout(r, 50));
      });
      expect(result.current.emptyVariant).toBe('accessDenied');
      expect(result.current.catalogReady).toBe(false);
      expect(result.current.hasMoreTrending).toBe(false);
      await act(async () => {
        await Promise.all([result.current.loadMoreTrending(), result.current.loadMoreTrending()]);
        await result.current.loadMoreTrending();
      });
      expect(getTrending).toHaveBeenCalledTimes(1);
      expect(toast.error).not.toHaveBeenCalled();
    });

    it('successful catalog: no extra pages to request; music error toasts carry a stable id', async () => {
      const { toast } = await import('sonner');
      const { musicApi } = await import('../services/musicApi');
      const { result } = renderHook(() => useMusicPage());
      await act(async () => {
        await new Promise((r) => setTimeout(r, 50));
      });
      expect(result.current.catalogReady).toBe(true);
      expect(result.current.hasMoreTrending).toBe(false);
      await act(async () => {
        await result.current.loadMoreTrending();
      });
      expect(getTrending).toHaveBeenCalledTimes(1);

      musicApi.searchTracks.mockRejectedValue(denied());
      await act(async () => {
        result.current.setSearch('rock');
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 600));
      });
      expect(toast.error).toHaveBeenCalledWith('errors.MUSIC_CATALOG_UNAVAILABLE', {
        id: 'music-error:MUSIC_CATALOG_UNAVAILABLE',
      });
      musicApi.searchTracks.mockResolvedValue([]);
    });
  });
});
