import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CHUNK_RELOAD_PREFIX,
  LOCALE_CHUNK_RELOAD_MODULE_ID,
  isStaleChunkLoadError,
  tryReloadOnceForStaleChunk,
} from './chunkLoadRecovery';

describe('chunkLoadRecovery', () => {
  afterEach(() => {
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  it('detects stale dynamic import failures', () => {
    expect(
      isStaleChunkLoadError(
        new TypeError('Failed to fetch dynamically imported module'),
      ),
    ).toBe(true);
    expect(isStaleChunkLoadError(new Error('network down'))).toBe(false);
  });

  it('reloads once per module id and never twice', () => {
    const reload = vi.fn();
    vi.stubGlobal('window', { location: { reload } });

    expect(tryReloadOnceForStaleChunk('test-module')).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(
      sessionStorage.getItem(`${CHUNK_RELOAD_PREFIX}test-module`),
    ).toBe('1');

    expect(tryReloadOnceForStaleChunk('test-module')).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload while offline', () => {
    const reload = vi.fn();
    vi.stubGlobal('window', { location: { reload } });
    vi.stubGlobal('navigator', { onLine: false });

    expect(tryReloadOnceForStaleChunk(LOCALE_CHUNK_RELOAD_MODULE_ID)).toBe(
      false,
    );
    expect(reload).not.toHaveBeenCalled();
  });
});