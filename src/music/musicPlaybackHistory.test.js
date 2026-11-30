import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/musicLibraryApi', () => ({
  musicLibraryApi: {
    getSettings: vi.fn().mockResolvedValue({ historyEnabled: true }),
    recordPlay: vi.fn().mockResolvedValue({ recorded: true }),
  },
}));

describe('musicPlaybackHistory', () => {
  beforeEach(async () => {
    vi.resetModules();
  });

  it('records only after minimum play duration', async () => {
    const { maybeRecordMusicPlayHistory } = await import('./musicPlaybackHistory');
    const { musicLibraryApi } = await import('../services/musicLibraryApi');
    await maybeRecordMusicPlayHistory({
      externalId: 't1',
      generation: 1,
      currentTimeSec: 10,
      isPlaying: true,
    });
    expect(musicLibraryApi.recordPlay).not.toHaveBeenCalled();
    await maybeRecordMusicPlayHistory({
      externalId: 't1',
      generation: 1,
      currentTimeSec: 35,
      isPlaying: true,
    });
    expect(musicLibraryApi.recordPlay).toHaveBeenCalledTimes(1);
  });
});