import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  assertSafeMusicStreamUrl,
  fetchMusicStreamRedirectUrl,
  musicStreamApiUrl,
} from './musicStreamRedirect';

vi.mock('../services/api', () => ({
  apiPath: (p) => `music/${String(p).replace(/^\//, '').replace(/^music\//, '')}`,
  resolvedApiBaseUrl: '/api',
  getSessionAccessToken: () => 'test-jwt',
}));

vi.mock('../utils/clientDeviceId', () => ({
  getClientDeviceId: () => 'device-1',
  getStoredSessionId: () => 'sess-1',
}));

describe('assertSafeMusicStreamUrl', () => {
  it('allows https Audius CDN without secrets in query', () => {
    const url = assertSafeMusicStreamUrl(
      'https://cn1.audius.co/v1/tracks/abc/stream?signature=%7B%7D',
    );
    expect(url).toContain('audius.co');
  });

  it('rejects URLs with api keys in query', () => {
    expect(() =>
      assertSafeMusicStreamUrl('https://cn1.audius.co/stream?api_key=secret'),
    ).toThrow('MUSIC_STREAM_REDIRECT_INVALID');
  });

  it('rejects non-Audius hosts', () => {
    expect(() => assertSafeMusicStreamUrl('https://evil.example/x.mp3')).toThrow(
      'MUSIC_STREAM_REDIRECT_INVALID',
    );
  });
});

describe('fetchMusicStreamRedirectUrl', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'window',
      Object.assign(window, { location: { origin: 'https://lunmeyo.com' } }),
    );
  });

  it('reads Location from manual redirect without following CDN', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 302,
      type: 'basic',
      headers: {
        get: (name) =>
          name.toLowerCase() === 'location'
            ? 'https://cn1.audius.co/v1/tracks/t1/stream'
            : null,
      },
    });
    vi.stubGlobal('fetch', fetchMock);

    const cdn = await fetchMusicStreamRedirectUrl('t1');
    expect(cdn).toContain('audius.co');
    expect(fetchMock).toHaveBeenCalledWith(
      musicStreamApiUrl('t1'),
      expect.objectContaining({
        redirect: 'manual',
        credentials: 'include',
      }),
    );
    const headers = fetchMock.mock.calls[0][1].headers;
    expect(headers.Authorization).toBe('Bearer test-jwt');
    expect(headers['X-Lunmeyo-Device-Id']).toBe('device-1');
  });

  it('does not attach JWT to returned CDN URL', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        status: 302,
        type: 'basic',
        headers: {
          get: () => 'https://cn1.audius.co/v1/tracks/t1/stream',
        },
      }),
    );
    const cdn = await fetchMusicStreamRedirectUrl('t1');
    expect(cdn).not.toMatch(/Bearer|jwt/i);
  });
});