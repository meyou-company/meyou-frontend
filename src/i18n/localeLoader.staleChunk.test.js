import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage, initI18n, i18n } from './index';
import * as localeLoader from './localeLoader';
import { LOCALE_CHUNK_RELOAD_MODULE_ID, tryReloadOnceForStaleChunk } from '../utils/chunkLoadRecovery';

describe('localeLoader stale chunk recovery', () => {
  beforeEach(() => {
    localeLoader.resetLocaleLoaderState();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('enables reload only during initI18n bootstrap', async () => {
    const spy = vi.spyOn(localeLoader, 'ensureLocalesLoaded').mockResolvedValue();
    await initI18n('uk', { allowStaleChunkReload: true });
    expect(spy).toHaveBeenCalledWith(i18n, 'uk', { allowStaleChunkReload: true });
  });

  it('does not enable reload during changeLanguage', async () => {
    const spy = vi.spyOn(localeLoader, 'ensureLocalesLoaded').mockResolvedValue();
    await changeLanguage('fr');
    expect(spy).toHaveBeenCalledWith(i18n, 'fr', { allowStaleChunkReload: false });
  });

  it('dedupes reload when two locale chunk loads fail at bootstrap', () => {
    const reload = vi.fn();
    vi.stubGlobal('window', { location: { reload } });

    const results = [
      tryReloadOnceForStaleChunk(LOCALE_CHUNK_RELOAD_MODULE_ID),
      tryReloadOnceForStaleChunk(LOCALE_CHUNK_RELOAD_MODULE_ID),
    ];
    expect(results).toEqual([true, false]);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});