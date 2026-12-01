/**
 * Regression (real musicApi dedupe, mocked HTTP): under React StrictMode the catalog
 * effect runs, is cleaned up (abort) and runs again. The second run must not reuse the
 * aborted shared request — the page must end up loaded, with no request loop.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';

const calls = vi.hoisted(() => []);
const routes = vi.hoisted(() => ({
  'music/integration/status': () => ({ integrationEnabled: true }),
  'music/tracks/trending': () => [
    { provider: 'audius', externalId: 't1', title: 'One', artist: 'A', duration: 100, isStreamable: true },
  ],
  'music/genres': () => ['rock'],
  'music/me/library/flags': () => [],
  'music/me/library/summary': () => ({ total: 0, favorites: 0 }),
  'music/me/library': () => ({
    items: [
      {
        provider: 'audius',
        externalTrackId: 'f1',
        isFavorite: true,
        track: { provider: 'audius', externalId: 'f1', title: 'Fav', artist: 'B', duration: 100 },
      },
    ],
    total: 1,
  }),
  'music/me/history': () => ({ items: [] }),
  'music/me/playlists': () => ({ items: [] }),
}));

vi.mock('../services/api', () => ({
  apiPath: (p) => String(p).replace(/^\//, ''),
  api: {
    get: (url, cfg = {}) => {
      calls.push(url);
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => resolve({ data: routes[url]?.() ?? {} }), 5);
        cfg.signal?.addEventListener('abort', () => {
          clearTimeout(t);
          reject(Object.assign(new Error('canceled'), { name: 'CanceledError', code: 'ERR_CANCELED' }));
        });
      });
    },
    put: vi.fn(async () => ({ data: {} })),
    post: vi.fn(async () => ({ data: {} })),
    delete: vi.fn(async () => ({ data: {} })),
  },
}));

const stableT = (k) => k;
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: stableT }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), message: vi.fn() } }));

const playerState = { playTrack: vi.fn(), playbackStatus: 'idle', enqueueTracks: vi.fn(), currentTrack: null };
vi.mock('../zustand/useMusicPlayerStore', () => ({
  useMusicPlayerStore: Object.assign((sel) => sel(playerState), {
    getState: () => playerState,
    setState: vi.fn(),
  }),
}));

const { useMusicPage } = await import('./useMusicPage');

const wait = (ms) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const count = (url) => calls.filter((u) => u === url).length;

describe('useMusicPage under StrictMode (real dedupe)', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('catalog loads (not stuck empty) and requests stay bounded', async () => {
    const { result, unmount } = renderHook(() => useMusicPage(), { wrapper: StrictMode });
    await waitFor(() => expect(result.current.catalogReady).toBe(true));
    await wait(150);
    expect(result.current.tracks.map((t) => t.externalId)).toEqual(['t1']);
    expect(result.current.loading).toBe(false);
    expect(count('music/tracks/trending')).toBeLessThanOrEqual(2);
    expect(count('music/genres')).toBeLessThanOrEqual(2);
    const snapshot = calls.length;
    await wait(200);
    expect(calls.length).toBe(snapshot);
    unmount();
  });

  it('remount (navigate away and back) loads once more, no loop', async () => {
    const first = renderHook(() => useMusicPage(), { wrapper: StrictMode });
    await waitFor(() => expect(first.result.current.catalogReady).toBe(true));
    await wait(150);
    first.unmount();
    const before = count('music/tracks/trending');
    const second = renderHook(() => useMusicPage(), { wrapper: StrictMode });
    await waitFor(() => expect(second.result.current.tracks).toHaveLength(1));
    await wait(150);
    expect(second.result.current.tracks).toHaveLength(1);
    expect(count('music/tracks/trending') - before).toBeLessThanOrEqual(2);
    const snapshot = calls.length;
    await wait(200);
    expect(calls.length).toBe(snapshot);
    second.unmount();
    await wait(20);
  });

  it('favorites preview follows like / unlike without extra requests', async () => {
    const { result, unmount } = renderHook(() => useMusicPage(), { wrapper: StrictMode });
    await waitFor(() => {
      expect(result.current.favorites.map((t) => t.externalId)).toEqual(['f1']);
    });
    await wait(50);
    const catalogTrack = result.current.tracks[0];
    const before = calls.length;
    await act(async () => {
      await result.current.toggleLike(catalogTrack);
    });
    expect(result.current.favorites.map((t) => t.externalId)).toEqual(['t1', 'f1']);
    const fav = result.current.favorites.find((t) => t.externalId === 'f1');
    await act(async () => {
      await result.current.toggleLike(fav);
    });
    expect(result.current.favorites.map((t) => t.externalId)).toEqual(['t1']);
    // only summary refreshes (GET) besides the PUTs
    // let the summary refresh settle before teardown (no work after env is torn down)
    await wait(50);
    expect(calls.slice(before).every((u) => u === 'music/me/library/summary')).toBe(true);
    unmount();
    await wait(20);
  });
});
