/**
 * Regression: while a new track is loading the <audio> element still plays the
 * previous track — its position must not be recorded as history for the new track.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const audio = vi.hoisted(() => ({
  currentTime: 40,
  duration: 200,
  src: 'https://cdn.example/old.mp3',
  pause: vi.fn(),
  play: vi.fn(),
  load: vi.fn(),
  removeAttribute: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  dataset: {},
}));
vi.mock('../music/globalAudioElement', () => ({ getGlobalMusicAudio: () => audio }));
vi.mock('../services/musicApi', () => ({ musicApi: {}, clearMusicApiInFlight: vi.fn() }));
vi.mock('../music/musicMediaSession', () => ({
  bindMusicMediaSessionHandlers: () => () => {},
  syncMusicMediaSession: vi.fn(),
}));
vi.mock('../music/mediaSoundCoordinator', () => ({ mediaSoundForceReset: vi.fn() }));
vi.mock('./useAuthStore', () => ({ useAuthStore: { getState: () => ({ user: null }) } }));
const history = vi.hoisted(() => ({
  maybeRecordMusicPlayHistory: vi.fn(async () => {}),
  resetMusicHistoryUserState: vi.fn(),
}));
vi.mock('../music/musicPlaybackHistory', () => history);

const { useMusicPlayerStore } = await import('./useMusicPlayerStore');

describe('useMusicPlayerStore history ticks', () => {
  beforeEach(() => {
    history.maybeRecordMusicPlayHistory.mockClear();
    history.resetMusicHistoryUserState.mockClear();
  });

  it('does not record while the next track is loading (switch in progress)', () => {
    useMusicPlayerStore.setState({
      currentTrack: { id: 'n', externalId: 'new-track' },
      isPlaying: true,
      playbackStatus: 'loading',
    });
    useMusicPlayerStore.getState().tickFromAudio();
    expect(history.maybeRecordMusicPlayHistory).not.toHaveBeenCalled();
  });

  it('records while the current track is playing', () => {
    useMusicPlayerStore.setState({
      currentTrack: { id: 'n', externalId: 'new-track' },
      isPlaying: true,
      playbackStatus: 'playing',
    });
    useMusicPlayerStore.getState().tickFromAudio();
    expect(history.maybeRecordMusicPlayHistory).toHaveBeenCalledWith(
      expect.objectContaining({ externalId: 'new-track', isPlaying: true }),
    );
  });

  it('stopAndClear (logout / account switch) resets per-user history state', () => {
    useMusicPlayerStore.getState().stopAndClear();
    expect(history.resetMusicHistoryUserState).toHaveBeenCalledTimes(1);
  });
});
