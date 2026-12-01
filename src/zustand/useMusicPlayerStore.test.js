import { beforeEach, describe, expect, it, vi } from 'vitest';

const pause = vi.fn();
const play = vi.fn();

vi.mock('../music/globalAudioElement', () => ({
  getGlobalMusicAudio: () => ({
    pause,
    play,
    load: vi.fn(),
    removeAttribute: vi.fn(),
    src: 'https://cdn.example/track.mp3',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dataset: {},
  }),
}));

vi.mock('../services/musicApi', () => ({ musicApi: {}, clearMusicApiInFlight: vi.fn() }));
vi.mock('../music/musicMediaSession', () => ({
  bindMusicMediaSessionHandlers: () => () => {},
  syncMusicMediaSession: vi.fn(),
}));
vi.mock('../music/mediaSoundCoordinator', () => ({
  mediaSoundForceReset: vi.fn(),
}));
vi.mock('./useAuthStore', () => ({
  useAuthStore: { getState: () => ({ user: null }) },
}));

describe('useMusicPlayerStore suppression', () => {
  beforeEach(async () => {
    pause.mockClear();
    play.mockClear();
    const { useMusicPlayerStore } = await import('./useMusicPlayerStore');
    useMusicPlayerStore.setState({
      currentTrack: { id: '1', externalId: 'ext-1', title: 'T', artist: 'A' },
      isPlaying: true,
      userPausedManually: false,
      externalSuppressionDepth: 0,
      wasPlayingBeforeSuppression: false,
    });
  });

  it('does not auto-resume after manual pause', async () => {
    const { useMusicPlayerStore } = await import('./useMusicPlayerStore');
    useMusicPlayerStore.setState({
      isPlaying: false,
      userPausedManually: true,
    });
    useMusicPlayerStore.getState().acquireExternalSuppression();
    expect(useMusicPlayerStore.getState().wasPlayingBeforeSuppression).toBe(false);
    useMusicPlayerStore.getState().releaseExternalSuppression();
    expect(play).not.toHaveBeenCalled();
  });

  it('resumes after call ends when music was playing', async () => {
    const { useMusicPlayerStore } = await import('./useMusicPlayerStore');
    play.mockResolvedValue(undefined);
    useMusicPlayerStore.setState({ playbackStatus: 'playing', isPlaying: true });
    useMusicPlayerStore.getState().acquireExternalSuppression();
    useMusicPlayerStore.getState().releaseExternalSuppression();
    expect(play).toHaveBeenCalled();
  });

  it('clears track on dismiss without wiping volume prefs', async () => {
    const { useMusicPlayerStore } = await import('./useMusicPlayerStore');
    const persistence = await import('../music/musicPlayerPersistence');
    persistence.writeMusicPlayerPrefs({ volume: 55, isMuted: true });
    useMusicPlayerStore.getState().dismissPlayer();
    const prefs = persistence.readMusicPlayerPrefs();
    expect(prefs.volume).toBe(55);
    expect(prefs.lastTrackExternalId).toBeUndefined();
    expect(useMusicPlayerStore.getState().currentTrack).toBeNull();
  });
});