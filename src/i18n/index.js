import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  applyDocumentLocaleAttributes,
  normalizeLocale,
} from './config';
import { ensureLocalesLoaded, loadLocaleBundle } from './localeLoader';

let initialized = false;
let languageChangeSerial = 0;

export function applyDocumentLocale(locale) {
  return applyDocumentLocaleAttributes(locale);
}

/**
 * Loads locale chunks, applies i18n language, and updates document dir/lang classes.
 * Serial guard prevents slow prior loads from overwriting a newer user selection.
 */
export async function changeLanguage(locale) {
  const code = normalizeLocale(locale);
  const serial = ++languageChangeSerial;

  try {
    await ensureLocalesLoaded(i18n, code, { allowStaleChunkReload: false });
  } catch (error) {
    console.error('[i18n] failed to load locale', code, error);
    if (code !== DEFAULT_LOCALE) {
      await loadLocaleBundle(i18n, DEFAULT_LOCALE);
      if (serial !== languageChangeSerial) {
        return applyDocumentLocale(i18n.language);
      }
      await i18n.changeLanguage(DEFAULT_LOCALE);
      return applyDocumentLocale(DEFAULT_LOCALE);
    }
    throw error;
  }

  if (serial !== languageChangeSerial) {
    return applyDocumentLocale(i18n.language);
  }

  await i18n.changeLanguage(code);

  if (serial !== languageChangeSerial) {
    return applyDocumentLocale(i18n.language);
  }

  return applyDocumentLocale(code);
}

export async function initI18n(
  initialLocale = DEFAULT_LOCALE,
  { skipLocaleChunks = false, allowStaleChunkReload = false } = {},
) {
  const locale = normalizeLocale(initialLocale);

  if (!initialized) {
    await new Promise((resolve, reject) => {
      i18n.use(initReactI18next).init(
        {
          lng: locale,
          fallbackLng: DEFAULT_LOCALE,
          supportedLngs: [...SUPPORTED_LOCALES],
          partialBundledLanguages: true,
          resources: {},
          interpolation: { escapeValue: false },
          returnEmptyString: false,
          keySeparator: '.',
        },
        (err) => {
          if (err) reject(err);
          else resolve();
        },
      );
    });
    initialized = true;
  }

  if (!skipLocaleChunks) {
    await ensureLocalesLoaded(i18n, locale, { allowStaleChunkReload });

    if (normalizeLocale(i18n.language) !== locale) {
      await i18n.changeLanguage(locale);
    }
  }

  applyDocumentLocale(locale);
  return i18n;
}

export { i18n };