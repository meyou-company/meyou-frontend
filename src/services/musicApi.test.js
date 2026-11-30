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

  it('preparePlayback returns gate JSON from /playback', async () => {
    getMock.mockResolvedValue({
      data: {
        streamUrl: 'https://cn1.audius.co/v1/tracks/track-1/stream',
        streamPath: '/api/music/tracks/track-1/stream',
        track: { provider: 'audius' },
      },
    });
    const gate = await musicApi.preparePlayback('track-1');
    expect(gate.streamUrl).toContain('audius.co');
    expect(getMock).toHaveBeenCalledWith(
      expect.stringContaining('track-1/playback'),
      expect.anything(),
    );
  });
});