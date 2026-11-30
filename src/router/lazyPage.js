import { lazy } from 'react';
import {
  isStaleChunkLoadError,
  tryReloadOnceForStaleChunk,
} from '../utils/chunkLoadRecovery';

/**
 * @param {() => Promise<{ default: React.ComponentType }>} factory
 * @param {{ moduleId?: string }} [options]
 */
export function lazyPage(factory, options = {}) {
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