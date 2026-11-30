import { describe, expect, it, beforeEach, beforeAll } from 'vitest';
import {
  ensureLocalesLoaded,
  isLocaleChunkLoaded,
  localesRequiredForLanguage,
  resetLocaleLoaderState,
} from './localeLoader';
import { i18n, initI18n, changeLanguage } from './index';

describe('localeLoader', () => {
  beforeAll(async () => {
    await initI18n('en');
  });

  beforeEach(() => {
    resetLocaleLoaderState();
  });

  it('requires active locale and default fallback when they differ', () => {
    expect(localesRequiredForLanguage('uk').sort()).toEqual(['en', 'uk']);
    expect(localesRequiredForLanguage('en')).toEqual(['en']);
  });

  it('dedupes parallel loads of the same locale', async () => {
    await Promise.all([
      ensureLocalesLoaded(i18n, 'cs'),
      ensureLocalesLoaded(i18n, 'cs'),
    ]);
    expect(isLocaleChunkLoaded('cs')).toBe(true);
    expect(isLocaleChunkLoaded('en')).toBe(true);
  });

  it('loads fallback bundle for missing keys', async () => {
    await initI18n('uk');
    expect(i18n.t('common.close')).toBeTruthy();
    expect(isLocaleChunkLoaded('en')).toBe(true);
    expect(isLocaleChunkLoaded('uk')).toBe(true);
  });

  it('applies the last selected language after rapid switches', async () => {
    await initI18n('en');
    await changeLanguage('fr');
    await changeLanguage('cs');
    await changeLanguage('tr');
    expect(i18n.language).toBe('tr');
    expect(i18n.t('common.close')).toBeTruthy();
    expect(isLocaleChunkLoaded('tr')).toBe(true);
  });
});