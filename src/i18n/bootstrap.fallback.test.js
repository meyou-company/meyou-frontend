import { describe, expect, it, vi, beforeEach } from 'vitest';
import * as localeLoader from './localeLoader';
import { initI18n, i18n } from './index';
import { resetLocaleLoaderState } from './localeLoader';

describe('initI18n bootstrap shell', () => {
  beforeEach(() => {
    resetLocaleLoaderState();
  });

  it('mounts i18n shell when locale chunks cannot load', async () => {
    vi.spyOn(localeLoader, 'ensureLocalesLoaded').mockRejectedValue(
      new Error('chunk load failed'),
    );

    await expect(initI18n('uk')).rejects.toThrow();
    await initI18n('uk', { skipLocaleChunks: true });

    expect(i18n.isInitialized).toBe(true);
    expect(i18n.language).toBe('uk');
  });
});