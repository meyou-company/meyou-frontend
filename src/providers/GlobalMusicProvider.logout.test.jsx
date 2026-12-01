/**
 * Regression: the global music player must stop and disappear on logout, forced
 * de-authorization, account switch and logout in another tab — and late responses
 * must not bring it back. Uses the real auth + player stores.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';

const logoutApi = vi.hoisted(() => ({ resolve: null, fn: null }));
vi.mock('../services/auth', async (orig) => {
  const mod = await orig();
  logoutApi.fn = vi.fn(
    () =>
      new Promise((resolve) => {
        logoutApi.resolve = resolve;
      }),
  );
  return { ...mod, authApi: { ...mod.authApi, logout: (...a) => logoutApi.fn(...a) } };
});

const getTrack = vi.hoisted(() => ({ pending: [] }));
vi.mock('../services/musicApi', async (orig) => {
  const mod = await orig();
  return {
    ...mod,
    musicApi: {
      ...mod.musicApi,
      getTrack: vi.fn(
        () =>
          new Promise((resolve) => {
            getTrack.pending.push(resolve);
          }),
      ),
    },
  };
});

const serverWrites = vi.hoisted(() => ({
  clearHistory: vi.fn(),
  removeFromLibrary: vi.fn(),
  deletePlaylist: vi.fn(),
  setFavorite: vi.fn(),
}));
vi.mock('../services/musicLibraryApi', async (orig) => {
  const mod = await orig();
  return { ...mod, musicLibraryApi: { ...mod.musicLibraryApi, ...serverWrites } };
});

vi.mock('../components/Music/GlobalMusicMiniPlayer', () => ({
  default: () => <div data-testid="mini-player" />,
}));

const { useAuthStore } = await import('../zustand/useAuthStore');
const { useMusicPlayerStore } = await import('../zustand/useMusicPlayerStore');
const { default: GlobalMusicProvider } = await import('./GlobalMusicProvider');
const { writeMusicPlayerPrefs, readMusicPlayerPrefs } = await import('../music/musicPlayerPersistence');
const { AUTH_SESSION_CLEARED_EVENT } = await import('../services/api');

const TRACK = { id: 't1', externalId: 't1', title: 'Song', artist: 'Artist', provider: 'audius' };
const flush = (ms = 10) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });

let navigateTo;
function Nav() {
  navigateTo = useNavigate();
  return null;
}

function mount() {
  return render(
    <MemoryRouter initialEntries={['/feed']}>
      <Nav />
      <GlobalMusicProvider />
    </MemoryRouter>,
  );
}

function signIn(id) {
  act(() => {
    useAuthStore.setState({ user: { id }, token: 'tok', isAuthed: true, isAuthLoading: false });
  });
}

function startPlaying() {
  act(() => {
    useMusicPlayerStore.setState({
      currentTrack: TRACK,
      queue: [TRACK],
      currentIndex: 0,
      isPlaying: true,
      playbackStatus: 'playing',
    });
  });
}

beforeAll(() => {
  // jsdom has no media playback
  window.HTMLMediaElement.prototype.pause = vi.fn();
  window.HTMLMediaElement.prototype.load = vi.fn();
  window.HTMLMediaElement.prototype.play = vi.fn(async () => {});
});

beforeEach(() => {
  getTrack.pending.length = 0;
  Object.values(serverWrites).forEach((fn) => fn.mockClear());
  useMusicPlayerStore.getState().stopAndClear({ broadcast: false });
  useAuthStore.setState({ user: null, token: null, isAuthed: false, isAuthLoading: false });
});

afterEach(() => {
  logoutApi.resolve?.({});
  cleanup();
});

describe('global music player and the auth session', () => {
  it('logout stops music immediately (before the logout request returns) and removes the player', async () => {
    mount();
    signIn('u1');
    startPlaying();
    await flush();
    expect(screen.queryByTestId('mini-player')).not.toBeNull();

    let done;
    act(() => {
      done = useAuthStore.getState().logout();
    });
    // API logout still pending — music must already be stopped
    expect(logoutApi.fn).toHaveBeenCalled();
    const state = useMusicPlayerStore.getState();
    expect(state.currentTrack).toBeNull();
    expect(state.queue).toEqual([]);
    expect(state.isPlaying).toBe(false);
    expect(window.HTMLMediaElement.prototype.pause).toHaveBeenCalled();

    await act(async () => {
      logoutApi.resolve({});
      await done;
    });
    await flush();
    expect(useAuthStore.getState().isAuthed).toBe(false);
    expect(screen.queryByTestId('mini-player')).toBeNull();
    expect(readMusicPlayerPrefs().lastTrackExternalId ?? null).toBeNull();
  });

  it('late "last track" response after logout does not restore the player', async () => {
    writeMusicPlayerPrefs({ lastTrackExternalId: 'late', lastPositionSec: 3, lastOwnerUserId: 'u1' });
    mount();
    signIn('u1');
    await flush();
    expect(getTrack.pending).toHaveLength(1); // hydrate in flight

    await act(async () => {
      const p = useAuthStore.getState().logout();
      logoutApi.resolve({});
      await p;
    });
    await act(async () => {
      getTrack.pending[0]({ externalId: 'late', title: 'Late', artist: 'A', duration: 100 });
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(useMusicPlayerStore.getState().currentTrack).toBeNull();
    expect(screen.queryByTestId('mini-player')).toBeNull();
  });

  it('account switch clears the previous user player; their late response is dropped', async () => {
    writeMusicPlayerPrefs({ lastTrackExternalId: 'a-track', lastPositionSec: 1, lastOwnerUserId: 'u1' });
    mount();
    signIn('u1');
    await flush();
    startPlaying();
    signIn('u2');
    await flush();
    expect(useMusicPlayerStore.getState().currentTrack).toBeNull();
    await act(async () => {
      getTrack.pending[0]?.({ externalId: 'a-track', title: 'Old user', artist: 'A', duration: 100 });
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(useMusicPlayerStore.getState().currentTrack).toBeNull();
  });

  it('forced de-authorization (session cleared) stops and removes the player', async () => {
    mount();
    signIn('u1');
    startPlaying();
    await flush();
    act(() => {
      window.dispatchEvent(new CustomEvent(AUTH_SESSION_CLEARED_EVENT));
    });
    await flush();
    expect(useMusicPlayerStore.getState().currentTrack).toBeNull();
    expect(useAuthStore.getState().isAuthed).toBe(false);
    expect(screen.queryByTestId('mini-player')).toBeNull();
  });

  it('logout in another tab stops music in this tab', async () => {
    mount();
    signIn('u1');
    startPlaying();
    await flush();
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'meyou:music-session-reset', newValue: String(Date.now()) }),
      );
    });
    await flush();
    expect(useMusicPlayerStore.getState().currentTrack).toBeNull();
    expect(useMusicPlayerStore.getState().isPlaying).toBe(false);
  });

  it('signed-out users never get a player, even with leftover state', async () => {
    mount();
    await flush();
    act(() => {
      useMusicPlayerStore.setState({ currentTrack: TRACK, isPlaying: false });
    });
    await flush();
    expect(screen.queryByTestId('mini-player')).toBeNull();
    expect(useMusicPlayerStore.getState().currentTrack).toBeNull();
    await act(async () => {
      await useMusicPlayerStore.getState().playTrack(TRACK, [TRACK]);
    });
    expect(useMusicPlayerStore.getState().currentTrack).toBeNull();
  });

  it('signed-in navigation keeps music playing', async () => {
    mount();
    signIn('u1');
    startPlaying();
    await flush();
    for (const path of ['/profile', '/messages', '/feed']) {
      act(() => navigateTo(path));
      await flush();
    }
    expect(useMusicPlayerStore.getState().currentTrack?.id).toBe('t1');
    expect(useMusicPlayerStore.getState().isPlaying).toBe(true);
    expect(screen.queryByTestId('mini-player')).not.toBeNull();
  });

  it('logout never deletes server-side library, favorites, playlists or history', async () => {
    mount();
    signIn('u1');
    startPlaying();
    await act(async () => {
      const p = useAuthStore.getState().logout();
      logoutApi.resolve({});
      await p;
    });
    for (const fn of Object.values(serverWrites)) expect(fn).not.toHaveBeenCalled();
  });

  it('restore before auth bootstrap: no guest request, and still restores after sign-in', async () => {
    writeMusicPlayerPrefs({ lastTrackExternalId: 'saved', lastPositionSec: 7, lastOwnerUserId: 'u1' });
    useAuthStore.setState({ isAuthLoading: true });
    mount();
    // engine-style early call while auth is still loading
    await act(async () => {
      await useMusicPlayerStore.getState().hydrateLastTrack();
    });
    expect(getTrack.pending).toHaveLength(0);
    expect(useMusicPlayerStore.getState().hydrated).toBe(false);

    signIn('u1');
    await flush();
    expect(getTrack.pending).toHaveLength(1);
    await act(async () => {
      getTrack.pending[0]({ externalId: 'saved', title: 'Saved', artist: 'A', duration: 120 });
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(useMusicPlayerStore.getState().currentTrack?.externalId).toBe('saved');
    expect(useMusicPlayerStore.getState().isPlaying).toBe(false);
    expect(screen.queryByTestId('mini-player')).not.toBeNull();
  });

  it('logout, then sign-in as another account: previous user track is not restored', async () => {
    mount();
    signIn('u1');
    startPlaying();
    writeMusicPlayerPrefs({ lastTrackExternalId: 't1', lastPositionSec: 30, lastOwnerUserId: 'u1' });
    await act(async () => {
      const p = useAuthStore.getState().logout();
      logoutApi.resolve({});
      await p;
    });
    expect(readMusicPlayerPrefs().lastTrackExternalId ?? null).toBeNull();

    signIn('u2');
    await flush();
    expect(getTrack.pending).toHaveLength(0);
    expect(useMusicPlayerStore.getState().currentTrack).toBeNull();
    expect(screen.queryByTestId('mini-player')).toBeNull();
  });

  it('stale saved track of another user (e.g. left after a crash) is ignored on sign-in', async () => {
    writeMusicPlayerPrefs({ lastTrackExternalId: 'u1-track', lastPositionSec: 9, lastOwnerUserId: 'u1' });
    mount();
    signIn('u2');
    await flush();
    expect(getTrack.pending).toHaveLength(0);
    expect(useMusicPlayerStore.getState().currentTrack).toBeNull();
  });
});

