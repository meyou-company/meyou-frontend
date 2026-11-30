import { useCallback, useEffect, useId, useState } from 'react';
import { MEDIA_SOUND_PRIORITY, mediaSoundAcquire, mediaSoundRelease } from './mediaSoundCoordinator';

/**
 * Pause global music while this media element plays audible audio (unmuted).
 * Returns a callback ref to attach to the media element.
 * @param {{ kind?: keyof typeof MEDIA_SOUND_PRIORITY, priority?: number, active?: boolean }} [opts]
 */
export function useMediaSoundElement(opts = {}) {
  const reactId = useId();
  const kind = opts.kind || 'other';
  const priority = opts.priority ?? MEDIA_SOUND_PRIORITY[kind] ?? MEDIA_SOUND_PRIORITY.other;
  const active = opts.active !== false;
  const holderId = `media-sound-${kind}-${reactId}`;
  const [element, setElement] = useState(null);

  const ref = useCallback((node) => {
    setElement(node);
  }, []);

  useEffect(() => {
    if (!active || !element) return undefined;

    const isAudible = () => {
      if (element.paused || element.ended) return false;
      if (element.muted) return false;
      if (typeof element.volume === 'number' && element.volume <= 0) return false;
      return true;
    };

    const syncAcquire = () => {
      if (isAudible()) {
        mediaSoundAcquire(holderId, priority, { kind });
      } else {
        mediaSoundRelease(holderId);
      }
    };

    const onPause = () => mediaSoundRelease(holderId);
    const onEnded = () => mediaSoundRelease(holderId);

    element.addEventListener('play', syncAcquire);
    element.addEventListener('playing', syncAcquire);
    element.addEventListener('pause', onPause);
    element.addEventListener('ended', onEnded);
    element.addEventListener('volumechange', syncAcquire);

    return () => {
      element.removeEventListener('play', syncAcquire);
      element.removeEventListener('playing', syncAcquire);
      element.removeEventListener('pause', onPause);
      element.removeEventListener('ended', onEnded);
      element.removeEventListener('volumechange', syncAcquire);
      mediaSoundRelease(holderId);
    };
  }, [active, element, holderId, kind, priority]);

  return ref;
}