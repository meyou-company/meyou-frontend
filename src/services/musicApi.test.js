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

  describe('dedupe with per-caller AbortSignal', () => {
    /** Mock axios GET that resolves later and rejects on its own (shared) signal. */
    function deferredGet() {
      const pending = [];
      getMock.mockImplementation(
        (_url, cfg) =>
          new Promise((resolve, reject) => {
            pending.push({ resolve, signal: cfg.signal });
            cfg.signal?.addEventListener('abort', () =>
              reject(Object.assign(new Error('canceled'), { name: 'CanceledError', code: 'ERR_CANCELED' })),
            );
          }),
      );
      return pending;
    }

    it('aborted stale caller does not cancel a newer identical call (StrictMode / quick re-run)', async () => {
      const pending = deferredGet();
      const c1 = new AbortController();
      const p1 = musicApi.getTrending({ limit: 20, genre: 'rock', signal: c1.signal });
      // effect cleanup + immediate re-run, in the same tick
      c1.abort();
      const c2 = new AbortController();
      const p2 = musicApi.getTrending({ limit: 20, genre: 'rock', signal: c2.signal });
      await expect(p1).rejects.toMatchObject({ code: 'ERR_CANCELED' });
      // first request was the only subscriber -> really aborted; second starts fresh
      expect(getMock).toHaveBeenCalledTimes(2);
      pending[1].resolve({ data: [{ externalId: 'x' }] });
      await expect(p2).resolves.toEqual([{ externalId: 'x' }]);
    });

    it('concurrent identical calls share one request; one caller aborting keeps it alive for the other', async () => {
      const pending = deferredGet();
      const c1 = new AbortController();
      const c2 = new AbortController();
      const p1 = musicApi.listGenres(c1.signal);
      const p2 = musicApi.listGenres(c2.signal);
      expect(getMock).toHaveBeenCalledTimes(1);
      c1.abort();
      await expect(p1).rejects.toMatchObject({ code: 'ERR_CANCELED' });
      expect(pending[0].signal.aborted).toBe(false);
      pending[0].resolve({ data: ['rock'] });
      await expect(p2).resolves.toEqual(['rock']);
    });

    it('aborts the shared request once every caller aborted', async () => {
      const pending = deferredGet();
      const c1 = new AbortController();
      const c2 = new AbortController();
      const p1 = musicApi.searchTracks({ q: 'a', signal: c1.signal });
      const p2 = musicApi.searchTracks({ q: 'a', signal: c2.signal });
      c1.abort();
      c2.abort();
      await expect(p1).rejects.toBeTruthy();
      await expect(p2).rejects.toBeTruthy();
      expect(pending[0].signal.aborted).toBe(true);
    });
    it('caller WITHOUT signal keeps the shared request alive when a signal caller aborts', async () => {
      const pending = deferredGet();
      const c1 = new AbortController();
      const withSignal = musicApi.getTrack('t1', c1.signal);
      const noSignal = musicApi.getTrack('t1');
      expect(getMock).toHaveBeenCalledTimes(1);
      c1.abort();
      await expect(withSignal).rejects.toMatchObject({ code: 'ERR_CANCELED' });
      expect(pending[0].signal.aborted).toBe(false);
      pending[0].resolve({ data: { externalId: 't1' } });
      await expect(noSignal).resolves.toEqual({ externalId: 't1' });
    });

    it('signal caller joining a no-signal request: abort affects only that caller', async () => {
      const pending = deferredGet();
      const noSignal = musicApi.getArtist('a1');
      const c2 = new AbortController();
      const withSignal = musicApi.getArtist('a1', c2.signal);
      expect(getMock).toHaveBeenCalledTimes(1);
      c2.abort();
      await expect(withSignal).rejects.toMatchObject({ code: 'ERR_CANCELED' });
      expect(pending[0].signal.aborted).toBe(false);
      pending[0].resolve({ data: { id: 'a1' } });
      await expect(noSignal).resolves.toEqual({ id: 'a1' });
    });

    it('already-aborted signal rejects immediately without a request', async () => {
      deferredGet();
      const c = new AbortController();
      c.abort();
      await expect(musicApi.listGenres(c.signal)).rejects.toMatchObject({ code: 'ERR_CANCELED' });
      expect(getMock).not.toHaveBeenCalled();
    });

    it('clearMusicApiInFlight: next session never joins the previous session request', async () => {
      const pending = deferredGet();
      const { clearMusicApiInFlight } = await import('./musicApi');
      const first = musicApi.getTrack('t2');
      clearMusicApiInFlight();
      const second = musicApi.getTrack('t2');
      expect(getMock).toHaveBeenCalledTimes(2);
      pending[0].resolve({ data: { who: 'A' } });
      pending[1].resolve({ data: { who: 'B' } });
      await expect(first).resolves.toEqual({ who: 'A' });
      await expect(second).resolves.toEqual({ who: 'B' });
    });
  });
});
