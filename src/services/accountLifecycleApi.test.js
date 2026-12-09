/**
 * Account lifecycle actions of the signed-in owner (backend PR #73). Real axios client with a mocked adapter —
 * no network.
 */
import { AxiosError } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../monitoring/sentry.js', () => ({ captureApiServerError: vi.fn() }));

import { api, persistOAuthSessionTokens, refreshBackoff } from './api';
import { accountLifecycleApi, ACCOUNT_OPERATIONS } from './accountLifecycleApi';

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
    method: config.method,
    url,
    body: config.data ? JSON.parse(config.data) : null,
    authorization: headers.Authorization ?? headers.get?.('Authorization') ?? null,
  });
  const route = Object.keys(routes).find((k) => url.includes(k));
  if (!route) return fail(config, 404, { code: 'NOT_FOUND' });
  const r = typeof routes[route] === 'function' ? routes[route]() : routes[route];
  if (r.status >= 400) return fail(config, r.status, r.data);
  return { status: r.status, data: r.data, headers: {}, config };
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  sessionStorage.clear();
  localStorage.clear();
  refreshBackoff.reset();
  persistOAuthSessionTokens('access-1');
  calls = [];
  routes = {};
  api.defaults.adapter = adapter;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('accountLifecycleApi', () => {
  it('uses the documented endpoints and bodies with the session Bearer', async () => {
    routes['/users/me/deactivate'] = { status: 200, data: { lifecycleState: 'DEACTIVATED' } };
    routes['/users/me/deletion'] = { status: 200, data: { lifecycleState: 'PENDING_DELETION' } };
    routes['/users/me/reauth-code'] = { status: 202, data: { expiresInSec: 600 } };

    await accountLifecycleApi.deactivate({ password: 'pw', mfaCode: '123456', mfaMethod: 'totp' });
    await accountLifecycleApi.requestDeletion({ emailCode: '654321', mfaCode: 'abcd-efgh', mfaMethod: 'backup' });
    await accountLifecycleApi.sendReauthCode(ACCOUNT_OPERATIONS.REQUEST_DELETION);
    await accountLifecycleApi.run(ACCOUNT_OPERATIONS.DEACTIVATE, {});

    expect(calls.map(({ method, url, body }) => ({ method, url, body }))).toEqual([
      {
        method: 'post',
        url: '/users/me/deactivate',
        body: { password: 'pw', mfaCode: '123456', mfaMethod: 'totp' },
      },
      {
        method: 'post',
        url: '/users/me/deletion',
        body: { emailCode: '654321', mfaCode: 'abcd-efgh', mfaMethod: 'backup' },
      },
      { method: 'post', url: '/users/me/reauth-code', body: { operation: 'REQUEST_DELETION' } },
      { method: 'post', url: '/users/me/deactivate', body: {} },
    ]);
    expect(calls.every((c) => c.authorization === 'Bearer access-1')).toBe(true);
  });

  it('never sends the old DELETE /users/me and drops empty / half MFA fields', async () => {
    routes['/users/me/deletion'] = { status: 200, data: {} };
    await accountLifecycleApi.requestDeletion({ password: '', emailCode: undefined, mfaCode: '123456' });
    expect(calls).toEqual([
      expect.objectContaining({ method: 'post', url: '/users/me/deletion', body: {} }),
    ]);
  });

  it.each([
    ['REAUTH_REQUIRED', { required: ['password', 'mfaCode'] }],
    ['INVALID_CREDENTIALS', undefined],
    ['MFA_INVALID_CODE', undefined],
    ['INVALID_VERIFICATION_CODE', undefined],
  ])('401 %s is the answer itself: no session refresh, no repeated action', async (code, details) => {
    routes['/users/me/deletion'] = { status: 401, data: { code, details } };
    routes['/auth/refresh'] = { status: 200, data: { accessToken: 'access-2' } };
    await expect(accountLifecycleApi.requestDeletion({ password: 'x' })).rejects.toMatchObject({
      response: { status: 401, data: { code } },
    });
    expect(calls.map((c) => c.url)).toEqual(['/users/me/deletion']);
  });

  it('an expired session (401 UNAUTHORIZED) is still refreshed once and the action retried', async () => {
    let n = 0;
    routes['/users/me/deactivate'] = () => {
      n += 1;
      return n === 1
        ? { status: 401, data: { code: 'UNAUTHORIZED' } }
        : { status: 200, data: { lifecycleState: 'DEACTIVATED' } };
    };
    routes['/auth/refresh'] = { status: 200, data: { accessToken: 'access-2' } };
    const out = await accountLifecycleApi.deactivate({ password: 'pw' });
    expect(out).toEqual({ lifecycleState: 'DEACTIVATED' });
    expect(calls.map((c) => c.url)).toEqual(['/users/me/deactivate', '/auth/refresh', '/users/me/deactivate']);
  });

  it('a disabled feature is a refusal (403), never a success', async () => {
    routes['/users/me/deactivate'] = { status: 403, data: { code: 'ACCOUNT_DEACTIVATION_UNAVAILABLE' } };
    await expect(accountLifecycleApi.deactivate({})).rejects.toMatchObject({
      response: { status: 403, data: { code: 'ACCOUNT_DEACTIVATION_UNAVAILABLE' } },
    });
  });
});
