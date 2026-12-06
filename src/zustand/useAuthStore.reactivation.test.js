/**
 * Account lifecycle (backend PR #73): a fully authenticated login of a deactivated / pending-deletion /
 * suspended account → no session, token kept in memory only; POST /auth/reactivate starts the session.
 * Network is a mocked axios adapter — no real requests.
 */
import { AxiosError } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../monitoring/sentry.js', () => ({ captureApiServerError: vi.fn() }));

import { api, getSessionAccessToken, persistOAuthSessionTokens, refreshBackoff } from '../services/api';
import { authApi } from '../services/auth';
import { getStoredSessionId, persistSessionId } from '../utils/clientDeviceId';
import { readReactivation } from '../utils/reactivationSession';
import { useAuthStore } from './useAuthStore';
import { isPublicPath, shouldRunAuthBootstrap } from '../constants/publicRoutes';

const TOKEN = 'R'.repeat(43);
const USER = { id: 'u1', isVerified: true, profileCompleted: true, acceptedTerms: true };

let calls;
let routes;

function fail(config, status, data) {
  const response = { status, data: { statusCode: status, ...data }, headers: {}, config };
  throw new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_RESPONSE', config, {}, response);
}

async function adapter(config) {
  const url = String(config.url);
  const headers = config.headers ?? {};
  calls.push({
    url,
    body: config.data ? JSON.parse(config.data) : null,
    authorization: headers.Authorization ?? headers.get?.('Authorization') ?? null,
  });
  const route = Object.keys(routes).find((k) => url.includes(k));
  if (!route) return fail(config, 404, { code: 'NOT_FOUND' });
  const r = routes[route];
  if (r.status >= 400) return fail(config, r.status, r.data);
  return { status: r.status, data: r.data, headers: {}, config };
}

const deactivatedRefusal = {
  status: 403,
  data: {
    code: 'ACCOUNT_DEACTIVATED',
    details: { reactivationToken: TOKEN, expiresInSec: 600, allowedOperations: ['REACTIVATE', 'REQUEST_DELETION'] },
  },
};

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  useAuthStore.getState().clearSession();
  sessionStorage.clear();
  localStorage.clear();
  refreshBackoff.reset();
  calls = [];
  routes = {};
  api.defaults.adapter = adapter;
});

afterEach(() => {
  useAuthStore.getState().clearSession();
  vi.restoreAllMocks();
});

describe('login refused for the account lifecycle', () => {
  it('creates no session, keeps the token in memory and never logs it', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    routes['/auth/login'] = deactivatedRefusal;

    const res = await useAuthStore.getState().login({ email: 'owner@example.test', password: 'x' });

    expect(res).toMatchObject({ ok: false, reactivationRequired: true });
    const state = useAuthStore.getState();
    expect(state.isAuthed).toBe(false);
    expect(state.token).toBeNull();
    expect(getSessionAccessToken()).toBeNull();
    expect(readReactivation()).toMatchObject({ token: TOKEN, code: 'ACCOUNT_DEACTIVATED' });
    // No refresh / me probe after a refusal.
    expect(calls.map((c) => c.url)).toEqual(['/auth/login']);
    // Not in web storage, not in logs, not left on the error object.
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(TOKEN);
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain(TOKEN);
    expect(JSON.stringify(res.error.response.data)).not.toContain(TOKEN);
  });

  it('keeps plain invalid credentials unchanged (no reactivation)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    routes['/auth/login'] = { status: 401, data: { code: 'INVALID_CREDENTIALS' } };
    const res = await useAuthStore.getState().login({ email: 'a@example.test', password: 'x' });
    expect(res.ok).toBe(false);
    expect(res.reactivationRequired).toBe(false);
    expect(readReactivation()).toBeNull();
  });

  it('a new login attempt drops a previous reactivation token', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    routes['/auth/login'] = deactivatedRefusal;
    await useAuthStore.getState().login({ email: 'a@example.test', password: 'x' });
    routes['/auth/login'] = { status: 401, data: { code: 'INVALID_CREDENTIALS' } };
    await useAuthStore.getState().login({ email: 'a@example.test', password: 'y' });
    expect(readReactivation()).toBeNull();
  });

  it('clearSession (logout) drops the reactivation token', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    routes['/auth/login'] = deactivatedRefusal;
    await useAuthStore.getState().login({ email: 'a@example.test', password: 'x' });
    useAuthStore.getState().clearSession();
    expect(readReactivation()).toBeNull();
  });
});

describe('reactivation endpoints', () => {
  it('send no Bearer (even with a stale access token) and never trigger a refresh on 401', async () => {
    persistOAuthSessionTokens('stale-access');
    routes['/auth/reactivate'] = { status: 401, data: { code: 'REACTIVATION_TOKEN_INVALID' } };
    await expect(authApi.reactivate(TOKEN)).rejects.toMatchObject({ response: { status: 401 } });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ url: '/auth/reactivate', body: { reactivationToken: TOKEN }, authorization: null });
  });

  it('email-code and delete use the documented bodies', async () => {
    routes['/auth/reactivation/email-code'] = { status: 202, data: { expiresInSec: 600 } };
    routes['/auth/reactivation/delete'] = {
      status: 200,
      data: { lifecycleState: 'PENDING_DELETION', scheduledDeletionAt: '2027-01-05T10:00:00.000Z' },
    };
    await authApi.requestReactivationEmailCode(TOKEN);
    await authApi.requestDeletionFromReactivation({ reactivationToken: TOKEN });
    await authApi.requestDeletionFromReactivation({ reactivationToken: TOKEN, emailCode: '123456' });
    expect(calls.map(({ url, body, authorization }) => ({ url, body, authorization }))).toEqual([
      { url: '/auth/reactivation/email-code', body: { reactivationToken: TOKEN }, authorization: null },
      { url: '/auth/reactivation/delete', body: { reactivationToken: TOKEN }, authorization: null },
      { url: '/auth/reactivation/delete', body: { reactivationToken: TOKEN, emailCode: '123456' }, authorization: null },
    ]);
  });
});

describe('completeReactivation', () => {
  it('starts the session from the reactivate response and drops stale session data', async () => {
    persistSessionId('old-revoked-session');
    persistOAuthSessionTokens('stale-access');
    const res = await useAuthStore.getState().completeReactivation({ user: USER, accessToken: 'new-access' });
    expect(res).toMatchObject({ ok: true, user: USER });
    const state = useAuthStore.getState();
    expect(state.isAuthed).toBe(true);
    expect(state.token).toBe('new-access');
    expect(getSessionAccessToken()).toBe('new-access');
    expect(getStoredSessionId()).toBeFalsy();
    expect(readReactivation()).toBeNull();
  });

  it('refuses to authenticate without an access token', async () => {
    const res = await useAuthStore.getState().completeReactivation({ user: USER });
    expect(res.ok).toBe(false);
    expect(useAuthStore.getState().isAuthed).toBe(false);
  });
});

describe('reactivation route', () => {
  it('is public and never bootstraps a session (no /users/me or refresh probe)', () => {
    localStorage.setItem('lunmeyo_session_hint', '1');
    expect(isPublicPath('/auth/reactivate')).toBe(true);
    expect(shouldRunAuthBootstrap('/auth/reactivate')).toBe(false);
  });
});
