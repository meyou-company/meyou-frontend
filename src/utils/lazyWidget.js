import { lazy } from 'react';
import {
  isStaleChunkLoadError,
  tryReloadOnceForStaleChunk,
} from './chunkLoadRecovery';

/**
 * Lazy component with one-shot stale-chunk reload (see lazyPage).
 * @param {() => Promise<{ default: React.ComponentType }>} factory
 * @param {{ moduleId?: string }} [options]
 */
export function lazyWidget(factory, options = {}) {
  const { moduleId } = options;
  return lazy(async () => {
    try {
      return await factory();
    } catch (error) {
      if (isStaleChunkLoadError(error) && moduleId) {
        if (tryReloadOnceForStaleChunk(moduleId)) {
          return new Promise(() => {});
        }
      }
      throw error;
    }
  });
}