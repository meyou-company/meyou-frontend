import { beforeEach, describe, expect, it, vi } from 'vitest';

const preparePlayback = vi.fn();

vi.mock('../services/musicApi', () => ({
  musicApi: {
    preparePlayback: (...a) => preparePlayback(...a),
  },
}));

const { clearMusicStreamCache } = await import('./musicStreamCache');
const { resolveMusicStreamUrl, refreshMusicStreamUrlAfterError } = await import('./resolveMusicStreamUrl');

describe('resolveMusicStreamUrl', () => {
  beforeEach(() => {
    clearMusicStreamCache();
    preparePlayback.mockReset();
    preparePlayback.mockResolvedValue({
      streamUrl: 'https://cn1.audius.co/v1/tracks/t1/stream',
      track: { provider: 'audius', externalId: 't1' },
    });
  });

  it('uses preparePlayback JSON streamUrl (not /stream redirect)', async () => {
    const url = await resolveMusicStreamUrl('t1');
    expect(url).toContain('audius.co');
    expect(preparePlayback).toHaveBeenCalledTimes(1);
    expect(preparePlayback).toHaveBeenCalledWith('t1', undefined);
  });

  it('dedupes via cache on second call without extra playback', async () => {
    await resolveMusicStreamUrl('t1');
    await resolveMusicStreamUrl('t1');
    expect(preparePlayback).toHaveBeenCalledTimes(1);
  });

  it('forceRefresh re-fetches playback gate', async () => {
    await resolveMusicStreamUrl('t1');
    await resolveMusicStreamUrl('t1', { forceRefresh: true });
    expect(preparePlayback).toHaveBeenCalledTimes(2);
  });

  it('refresh after error uses preparePlayback (not redirect fetch)', async () => {
    const refreshed = await refreshMusicStreamUrlAfterError('t1');
    expect(refreshed).toContain('audius.co');
    expect(preparePlayback).toHaveBeenCalledTimes(1);
  });
});