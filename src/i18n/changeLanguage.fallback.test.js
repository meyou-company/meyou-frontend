import { describe, expect, it, vi, beforeAll } from 'vitest';
import { DEFAULT_LOCALE } from './config';
import { i18n, initI18n, changeLanguage } from './index';
import * as localeLoader from './localeLoader';

describe('changeLanguage — load failure fallback', () => {
  beforeAll(async () => {
    await initI18n('en');
  });

  it('falls back to default locale when the target chunk fails to load', async () => {
    const spy = vi
      .spyOn(localeLoader, 'ensureLocalesLoaded')
      .mockRejectedValueOnce(new Error('chunk load failed'));

    await changeLanguage('fr');

    expect(i18n.language).toBe(DEFAULT_LOCALE);
    spy.mockRestore();
  });
});