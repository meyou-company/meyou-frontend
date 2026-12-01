/**
 * Regression: music tabs must not refetch library/playlists/uploads on every
 * parent re-render (e.g. player `currentTime` ticks re-render <Music />).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

// Vitest runs without `globals`, so Testing Library's auto-cleanup is not registered:
// unmount after every test, otherwise mounted components keep debounce timers alive and
// they can fire after the jsdom environment is torn down ("window is not defined").
afterEach(() => {
  cleanup();
});
import { StrictMode, useState } from 'react';
import { renderHook } from '@testing-library/react';

const libApi = vi.hoisted(() => ({
  getLibrarySummary: vi.fn(),
  listLibrary: vi.fn(),
  listHistory: vi.fn(),
  listPlaylists: vi.fn(),
  getFlags: vi.fn(),
  setFavorite: vi.fn(),
  addToLibrary: vi.fn(),
  removeFromLibrary: vi.fn(),
}));
vi.mock('../../services/musicLibraryApi', () => ({ musicLibraryApi: libApi }));

const stableT = (k) => k;
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: stableT }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }));
vi.mock('./MusicPlaylistEditorModal', () => ({ default: () => null }));

const { useMusicLibrary } = await import('../../hooks/useMusicLibrary');
const { default: MusicMyMusicPanel } = await import('./MusicMyMusicPanel');
const { default: MusicPlaylistsPanel } = await import('./MusicPlaylistsPanel');

const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });

let tickExternal;
function Harness({ Panel }) {
  const [tick, setTick] = useState(0);
  tickExternal = () => setTick((n) => n + 1);
  const library = useMusicLibrary({ enabled: true });
  return (
    <div data-tick={tick}>
      <Panel library={library} sectionProps={{}} onPlayAll={() => {}} />
    </div>
  );
}

/** Simulates ~2.5 s of `timeupdate` ticks re-rendering the parent. */
async function simulatePlaybackTicks(n = 10) {
  for (let i = 0; i < n; i += 1) {
    await act(async () => {
      tickExternal();
    });
  }
  await flush();
}

describe('music tabs: no request loop on re-render', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    libApi.getLibrarySummary.mockResolvedValue({ total: 0, favorites: 0 });
    libApi.listLibrary.mockImplementation(async () => ({
      items: [{ id: 'l1', provider: 'audius', externalTrackId: 'x1', title: 'T' }],
      total: 1,
    }));
    libApi.listHistory.mockImplementation(async () => ({ items: [] }));
    libApi.listPlaylists.mockImplementation(async () => ({ items: [{ id: 'p1', title: 'P' }] }));
  });

  it('My Music: one library + one history request, stable across player ticks', async () => {
    render(<Harness Panel={MusicMyMusicPanel} />);
    await flush();
    await simulatePlaybackTicks(10);
    expect(libApi.listLibrary).toHaveBeenCalledTimes(1);
    expect(libApi.listHistory).toHaveBeenCalledTimes(1);
    expect(libApi.getLibrarySummary).toHaveBeenCalledTimes(1);
  });

  it('My Music: changing sort refetches exactly once', async () => {
    let libRef;
    function SortHarness() {
      const library = useMusicLibrary({ enabled: true });
      libRef = library;
      return <MusicMyMusicPanel library={library} sectionProps={{}} />;
    }
    render(<SortHarness />);
    await flush();
    expect(libApi.listLibrary).toHaveBeenCalledTimes(1);
    await act(async () => {
      libRef.setSort('title');
    });
    await flush();
    expect(libApi.listLibrary).toHaveBeenCalledTimes(2);
    expect(libApi.listLibrary).toHaveBeenLastCalledWith(
      expect.objectContaining({ sort: 'title', offset: 0 }),
      expect.any(AbortSignal),
    );
  });

  it('My Music: library search is debounced (one request for typed query)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let libRef;
      function QHarness() {
        const library = useMusicLibrary({ enabled: true });
        libRef = library;
        return <MusicMyMusicPanel library={library} sectionProps={{}} />;
      }
      render(<QHarness />);
      await flush();
      expect(libApi.listLibrary).toHaveBeenCalledTimes(1);
      for (const q of ['r', 'ro', 'roc', 'rock']) {
        await act(async () => {
          libRef.setLibraryQuery(q);
        });
      }
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      await flush();
      expect(libApi.listLibrary).toHaveBeenCalledTimes(2);
      expect(libApi.listLibrary).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: 'rock' }),
        expect.any(AbortSignal),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('Playlists: one request, stable across player ticks', async () => {
    render(<Harness Panel={MusicPlaylistsPanel} />);
    await flush();
    await simulatePlaybackTicks(10);
    expect(libApi.listPlaylists).toHaveBeenCalledTimes(1);
  });

  it('API error on My Music does not create a retry loop', async () => {
    const err = Object.assign(new Error('boom'), { response: { status: 500 } });
    libApi.listLibrary.mockRejectedValue(err);
    libApi.listHistory.mockRejectedValue(err);
    render(<Harness Panel={MusicMyMusicPanel} />);
    await flush();
    await simulatePlaybackTicks(10);
    expect(libApi.listLibrary).toHaveBeenCalledTimes(1);
    expect(libApi.listHistory).toHaveBeenCalledTimes(1);
  });

  it('summary can be skipped (global mini-player favorite toggle)', async () => {
    function NoSummary() {
      useMusicLibrary({ enabled: true, trackSummary: false });
      return null;
    }
    render(<NoSummary />);
    await flush();
    expect(libApi.getLibrarySummary).not.toHaveBeenCalled();
  });

  it('StrictMode + remount (tab switch away and back): bounded requests, list loaded', async () => {
    let libRef;
    function Page({ show }) {
      const library = useMusicLibrary({ enabled: true });
      libRef = library;
      return show ? <MusicMyMusicPanel library={library} sectionProps={{}} /> : null;
    }
    const { rerender } = render(
      <StrictMode>
        <Page show />
      </StrictMode>,
    );
    await flush();
    // dev StrictMode double-invokes effects: at most 2, never a loop
    expect(libApi.listLibrary.mock.calls.length).toBeLessThanOrEqual(2);
    expect(libRef.libraryItems).toHaveLength(1);
    expect(libRef.loading).toBe(false);
    const afterMount = libApi.listLibrary.mock.calls.length;
    rerender(<StrictMode><Page show={false} /></StrictMode>);
    rerender(<StrictMode><Page show /></StrictMode>);
    await flush();
    // returning to the tab = one fresh load (x2 in StrictMode dev)
    expect(libApi.listLibrary.mock.calls.length - afterMount).toBeLessThanOrEqual(2);
    expect(libRef.libraryItems).toHaveLength(1);
  });
});

describe('useMusicLibrary: library / favorites / summary updates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    libApi.getLibrarySummary.mockResolvedValue({ total: 1, favorites: 0 });
    libApi.listLibrary.mockResolvedValue({
      items: [{ id: 'l1', provider: 'audius', externalTrackId: 'x1', titleSnapshot: 'T' }],
      total: 1,
    });
    libApi.getFlags.mockResolvedValue([
      { provider: 'audius', externalTrackId: 'x1', inLibrary: true, isFavorite: false },
    ]);
    libApi.setFavorite.mockResolvedValue({});
    libApi.addToLibrary.mockResolvedValue({});
    libApi.removeFromLibrary.mockResolvedValue({});
  });

  const track = { id: 'audius:x1', externalId: 'x1', provider: 'audius', inLibrary: true, isLiked: false };

  it('favorite toggle updates cached flags (re-applied flags keep the new heart)', async () => {
    const { result } = renderHook(() => useMusicLibrary({ enabled: true }));
    await act(async () => {
      await result.current.applyFlags([track]);
    });
    await act(async () => {
      await result.current.toggleFavorite(track);
    });
    let reapplied;
    await act(async () => {
      reapplied = await result.current.applyFlags([track]);
    });
    expect(reapplied[0].isLiked).toBe(true);
    expect(libApi.getFlags).toHaveBeenCalledTimes(1);
    // summary: mount + after toggle
    expect(libApi.getLibrarySummary).toHaveBeenCalledTimes(2);
  });

  it('remove from library drops the row, decrements total and refreshes summary', async () => {
    const { result } = renderHook(() => useMusicLibrary({ enabled: true }));
    await act(async () => {
      await result.current.loadLibrary({ offset: 0 });
    });
    expect(result.current.libraryItems).toHaveLength(1);
    expect(result.current.libraryTotal).toBe(1);
    const row = result.current.libraryItems[0];
    let patch;
    await act(async () => {
      patch = await result.current.toggleLibrary(row);
    });
    expect(patch).toEqual({ inLibrary: false, isLiked: false });
    expect(result.current.libraryItems).toHaveLength(0);
    expect(result.current.libraryTotal).toBe(0);
    expect(libApi.getLibrarySummary).toHaveBeenCalledTimes(2);
    let reapplied;
    await act(async () => {
      reapplied = await result.current.applyFlags([track]);
    });
    expect(reapplied[0].inLibrary).toBe(false);
  });

  it('API error on remove keeps the list unchanged', async () => {
    libApi.removeFromLibrary.mockRejectedValue(Object.assign(new Error('x'), { response: { status: 500 } }));
    const { result } = renderHook(() => useMusicLibrary({ enabled: true }));
    await act(async () => {
      await result.current.loadLibrary({ offset: 0 });
    });
    await act(async () => {
      await result.current.toggleLibrary(result.current.libraryItems[0]);
    });
    expect(result.current.libraryItems).toHaveLength(1);
    expect(result.current.libraryTotal).toBe(1);
  });

  it('flags cache is dropped when disabled (logout) — next account refetches flags', async () => {
    const { result, rerender } = renderHook(({ enabled }) => useMusicLibrary({ enabled }), {
      initialProps: { enabled: true },
    });
    await act(async () => {
      await result.current.applyFlags([track]);
    });
    expect(libApi.getFlags).toHaveBeenCalledTimes(1);
    rerender({ enabled: false });
    rerender({ enabled: true });
    await act(async () => {
      await result.current.applyFlags([track]);
    });
    expect(libApi.getFlags).toHaveBeenCalledTimes(2);
  });
});

