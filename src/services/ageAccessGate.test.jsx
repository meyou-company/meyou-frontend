/**
 * Server gate (`403 AGE_CONFIRMATION_REQUIRED`): the account is read again once, the session stays, and no socket is
 * opened while the confirmation is missing. Network is a mocked axios adapter.
 */
import { act, render } from '@testing-library/react';
import { AxiosError } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const connectSocket = vi.hoisted(() => vi.fn(() => null));
vi.mock('../monitoring/sentry.js', () => ({ captureApiServerError: vi.fn() }));
vi.mock('./socket', () => ({
  connectSocket,
  getSocket: () => null,
  disconnectSocket: vi.fn(),
  setSocketReauthHandler: vi.fn(),
}));

const { api, persistOAuthSessionTokens } = await import('./api');
const { useAuthStore } = await import('../zustand/useAuthStore');
const { StoriesSocketProvider } = await import('../providers/StoriesSocketProvider');

let calls;
let me;
const store = () => useAuthStore.getState();
const settle = () => act(() => new Promise((r) => setTimeout(r, 20)));

beforeEach(() => {
  calls = [];
  me = { id: 'u1', profileCompleted: true, ageConfirmedAt: null };
  connectSocket.mockClear();
  persistOAuthSessionTokens('access');
  api.defaults.adapter = async (config) => {
    calls.push(String(config.url));
    if (String(config.url).includes('/users/me')) {
      return { status: 200, data: me, headers: {}, config };
    }
    const response = {
      status: 403,
      data: { code: 'AGE_CONFIRMATION_REQUIRED' },
      headers: {},
      config,
    };
    throw new AxiosError('403', 'ERR_BAD_REQUEST', config, {}, response);
  };
  useAuthStore.setState({
    user: { id: 'u1', profileCompleted: true },
    token: 'access',
    isAuthed: true,
    isAuthLoading: false,
  });
});

describe('age access gate', () => {
  it('parallel refusals read the account once; the session is kept and nothing is refreshed', async () => {
    const results = await Promise.allSettled([api.get('/posts/feed'), api.get('/conversations')]);
    await settle();
    expect(results.map((r) => r.reason?.response?.status)).toEqual([403, 403]);
    expect(calls.filter((u) => u.includes('/users/me'))).toHaveLength(1);
    expect(calls.some((u) => u.includes('/auth/refresh'))).toBe(false);
    expect(store().isAuthed).toBe(true);
    expect(store().user.ageConfirmedAt).toBe(null);

    // already known: no more questions to the server
    await api.get('/posts/feed').catch(() => {});
    await settle();
    expect(calls.filter((u) => u.includes('/users/me'))).toHaveLength(1);
  });

  it('a late refusal never asks a confirmed person again', async () => {
    me = { ...me, ageConfirmedAt: '2027-01-01T00:00:00.000Z' };
    useAuthStore.setState({ user: me });
    await api.get('/posts/feed').catch(() => {});
    await settle();
    expect(store().user.ageConfirmedAt).toBe('2027-01-01T00:00:00.000Z');
  });

  it('no socket until confirmed, then it connects by itself', async () => {
    useAuthStore.setState({ user: me });
    render(
      <MemoryRouter initialEntries={['/profile']}>
        <StoriesSocketProvider />
      </MemoryRouter>,
    );
    expect(connectSocket).not.toHaveBeenCalled();
    await act(async () => {
      useAuthStore.setState({ user: { ...me, ageConfirmedAt: '2027-01-01T00:00:00.000Z' } });
    });
    expect(connectSocket).toHaveBeenCalledTimes(1);
  });
});
