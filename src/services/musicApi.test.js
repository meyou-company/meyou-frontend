import { beforeEach, describe, expect, it, vi } from 'vitest';

const getMock = vi.fn();

vi.mock('./api', () => ({
  api: { get: (...args) => getMock(...args) },
  apiPath: (p) => `api/${String(p).replace(/^\//, '')}`,
  resolvedApiBaseUrl: '/api',
}));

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

  it('resolves stream redirect location without following', async () => {
    getMock.mockResolvedValue({
      headers: { location: 'https://cdn.audius.example/stream.mp3' },
    });
    const url = await musicApi.resolveStreamRedirectUrl('track-1');
    expect(url).toContain('audius.example');
    const config = getMock.mock.calls[0][1];
    expect(config.maxRedirects).toBe(0);
  });
});