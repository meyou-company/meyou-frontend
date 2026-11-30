import { beforeEach, describe, expect, it, vi } from 'vitest';

const getMock = vi.fn();

vi.mock('./api', () => ({
  api: { get: (...args) => getMock(...args) },
  apiPath: (p) => `api/${String(p).replace(/^\//, '')}`,
  resolvedApiBaseUrl: '/api',
  getSessionAccessToken: () => null,
}));

vi.mock('../music/musicStreamRedirect', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    fetchMusicStreamRedirectUrl: vi
      .fn()
      .mockResolvedValue('https://cn1.audius.co/v1/tracks/track-1/stream'),
  };
});

const { musicApi } = await import('./musicApi');

describe('musicApi', () => {
  beforeEach(() => {
    getMock.mockReset();
  });

  it('fetches integration status', async () => {
    getMock.mockResolvedValue({ data: { integrationEnabled: true } });
    const status = await musicApi.getIntegrationStatus();
    expect(status.integrationEnabled).toBe(true);
    expect(getMock).toHaveBeenCalledTimes(1);
  });

  it('dedupes concurrent trending requests', async () => {
    getMock.mockResolvedValue({ data: [] });
    await Promise.all([
      musicApi.getTrending({ limit: 10 }),
      musicApi.getTrending({ limit: 10 }),
    ]);
    expect(getMock).toHaveBeenCalledTimes(1);
  });

  it('does not send offset on trending (backend whitelist)', async () => {
    getMock.mockResolvedValue({ data: [] });
    await musicApi.getTrending({ limit: 20, offset: 5 });
    const params = getMock.mock.calls[0][1]?.params;
    expect(params).toEqual({ limit: 20 });
    expect(params?.offset).toBeUndefined();
  });

  it('resolves stream URL without axios stream GET (CORS-safe path)', async () => {
    const { fetchMusicStreamRedirectUrl } = await import('../music/musicStreamRedirect');
    const url = await musicApi.resolveStreamRedirectUrl('track-1');
    expect(url).toContain('audius.co');
    expect(getMock).not.toHaveBeenCalled();
    expect(fetchMusicStreamRedirectUrl).toHaveBeenCalledWith('track-1', undefined);
  });
});