import { beforeEach, describe, expect, it, vi } from 'vitest';

const acquire = vi.fn();
const release = vi.fn();

vi.mock('../zustand/useMusicPlayerStore', () => ({
  useMusicPlayerStore: {
    getState: () => ({
      acquireExternalSuppression: acquire,
      releaseExternalSuppression: release,
    }),
  },
}));

describe('mediaSoundCoordinator', () => {
  beforeEach(async () => {
    acquire.mockClear();
    release.mockClear();
    const mod = await import('./mediaSoundCoordinator');
    mod.mediaSoundForceReset();
  });

  it('acquires suppression once for multiple holders', async () => {
    const { mediaSoundAcquire, mediaSoundRelease, MEDIA_SOUND_PRIORITY } = await import(
      './mediaSoundCoordinator'
    );
    mediaSoundAcquire('a', MEDIA_SOUND_PRIORITY.voice, { kind: 'voice' });
    mediaSoundAcquire('b', MEDIA_SOUND_PRIORITY.video, { kind: 'video' });
    expect(acquire).toHaveBeenCalledTimes(1);

    mediaSoundRelease('a');
    expect(release).not.toHaveBeenCalled();
    mediaSoundRelease('b');
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('does not acquire when hasAudio is false', async () => {
    const { mediaSoundAcquire } = await import('./mediaSoundCoordinator');
    mediaSoundAcquire('muted', 10, { hasAudio: false });
    expect(acquire).not.toHaveBeenCalled();
  });
});