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
describe('musicPlaybackHistory: tick storms and errors', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('many concurrent ticks after 30 s -> one settings GET and one POST', async () => {
    const { maybeRecordMusicPlayHistory } = await import('./musicPlaybackHistory');
    const { musicLibraryApi } = await import('../services/musicLibraryApi');
    musicLibraryApi.getSettings.mockClear();
    musicLibraryApi.recordPlay.mockClear();
    // ~4 timeupdate ticks per second while the settings request is in flight
    await Promise.all(
      [31, 31.25, 31.5, 31.75, 32, 32.25].map((sec) =>
        maybeRecordMusicPlayHistory({ externalId: 't9', generation: 9, currentTimeSec: sec, isPlaying: true }),
      ),
    );
    expect(musicLibraryApi.getSettings).toHaveBeenCalledTimes(1);
    expect(musicLibraryApi.recordPlay).toHaveBeenCalledTimes(1);
  });

  it('failed POST is not retried on every following tick', async () => {
    const { maybeRecordMusicPlayHistory } = await import('./musicPlaybackHistory');
    const { musicLibraryApi } = await import('../services/musicLibraryApi');
    musicLibraryApi.recordPlay.mockClear();
    musicLibraryApi.recordPlay.mockRejectedValue(Object.assign(new Error('500'), { response: { status: 500 } }));
    for (let i = 0; i < 20; i += 1) {
      await maybeRecordMusicPlayHistory({ externalId: 't3', generation: 3, currentTimeSec: 31 + i / 4, isPlaying: true });
    }
    expect(musicLibraryApi.recordPlay).toHaveBeenCalledTimes(1);
    musicLibraryApi.recordPlay.mockResolvedValue({ recorded: true });
  });
});

describe('musicPlaybackHistory: account isolation and track switches', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('account switch while settings are loading: previous user play is not POSTed', async () => {
    const mod = await import('./musicPlaybackHistory');
    const { musicLibraryApi } = await import('../services/musicLibraryApi');
    musicLibraryApi.recordPlay.mockClear();
    let resolveSettings;
    musicLibraryApi.getSettings.mockImplementationOnce(
      () => new Promise((r) => { resolveSettings = r; }),
    );
    const p = mod.maybeRecordMusicPlayHistory({ externalId: 'a', generation: 1, currentTimeSec: 31, isPlaying: true });
    mod.resetMusicHistoryUserState();
    resolveSettings({ historyEnabled: false });
    await p;
    expect(musicLibraryApi.recordPlay).not.toHaveBeenCalled();
    // previous user's "history disabled" must not leak into the next account
    musicLibraryApi.getSettings.mockResolvedValueOnce({ historyEnabled: true });
    await mod.maybeRecordMusicPlayHistory({ externalId: 'b', generation: 2, currentTimeSec: 31, isPlaying: true });
    expect(musicLibraryApi.recordPlay).toHaveBeenCalledTimes(1);
    expect(musicLibraryApi.recordPlay).toHaveBeenCalledWith('b', 31000);
  });

  it('each track (generation) is recorded once; quick switches before 30 s record nothing', async () => {
    const mod = await import('./musicPlaybackHistory');
    const { musicLibraryApi } = await import('../services/musicLibraryApi');
    musicLibraryApi.recordPlay.mockClear();
    musicLibraryApi.recordPlay.mockResolvedValue({ recorded: true });
    for (let g = 10; g < 15; g += 1) {
      await mod.maybeRecordMusicPlayHistory({ externalId: `q${g}`, generation: g, currentTimeSec: 5, isPlaying: true });
    }
    expect(musicLibraryApi.recordPlay).not.toHaveBeenCalled();
    await mod.maybeRecordMusicPlayHistory({ externalId: 'x', generation: 20, currentTimeSec: 31, isPlaying: true });
    await mod.maybeRecordMusicPlayHistory({ externalId: 'x', generation: 20, currentTimeSec: 40, isPlaying: true });
    await mod.maybeRecordMusicPlayHistory({ externalId: 'y', generation: 21, currentTimeSec: 31, isPlaying: true });
    expect(musicLibraryApi.recordPlay.mock.calls.map((c) => c[0])).toEqual(['x', 'y']);
  });
});
