/** Real axios client with a mocked adapter — no network. */
import { AxiosError } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../monitoring/sentry.js', () => ({ captureApiServerError: vi.fn() }));

import { api, persistOAuthSessionTokens, refreshBackoff } from './api';
import { authApi } from './auth';

let calls;
let code;

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  refreshBackoff.reset();
  persistOAuthSessionTokens('access-1');
  calls = [];
  api.defaults.adapter = async (config) => {
    calls.push(String(config.url));
    if (String(config.url).includes('refresh')) return { status: 200, data: { accessToken: 'access-2' }, headers: {}, config };
    const response = { status: 401, data: { statusCode: 401, code }, headers: {}, config };
    throw new AxiosError('401', 'ERR_BAD_REQUEST', config, {}, response);
  };
});

describe('2FA settings: a wrong confirmation is sent once', () => {
  it.each([
    ['confirm', () => authApi.confirmTotpSetup('000000'), 'MFA_INVALID_CODE'],
    ['disable', () => authApi.disableTotp({ code: '000000', method: 'totp', password: 'x' }), 'INVALID_CREDENTIALS'],
    ['new backup codes', () => authApi.regenerateTotpBackup({ code: '000000', method: 'totp' }), 'MFA_INVALID_CODE'],
  ])('%s', async (_name, send, errorCode) => {
    code = errorCode;
    await expect(send()).rejects.toMatchObject({ response: { status: 401 } });
    expect(calls).toHaveLength(1);
  });

  it('an expired access token is still refreshed', async () => {
    code = 'UNAUTHORIZED';
    await expect(authApi.regenerateTotpBackup({ code: '000000', method: 'totp' })).rejects.toBeTruthy();
    expect(calls.some((url) => url.includes('refresh'))).toBe(true);
  });
});
