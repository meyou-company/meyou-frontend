import { DEFAULT_LOCALE, SUPPORTED_LOCALES, normalizeLocale } from './config';

/** @type {Record<string, () => Promise<{ default: Record<string, unknown> }>>} */
const LOCALE_IMPORTERS = {
  uk: () => import('./locales/uk.json'),
  en: () => import('./locales/en.json'),
  ru: () => import('./locales/ru.json'),
  cs: () => import('./locales/cs.json'),
  fr: () => import('./locales/fr.json'),
  es: () => import('./locales/es.json'),
  tr: () => import('./locales/tr.json'),
  ar: () => import('./locales/ar.json'),
};

const loadedLocales = new Set();
/** @type {Map<string, Promise<void>>} */
const inflightLoads = new Map();

export function localesRequiredForLanguage(locale) {
  const code = normalizeLocale(locale);
  const required = new Set([code]);
  if (code !== DEFAULT_LOCALE) {
    required.add(DEFAULT_LOCALE);
  }
  return [...required];
}

async function importLocaleBundle(locale) {
  const code = normalizeLocale(locale);
  if (!SUPPORTED_LOCALES.includes(code)) {
    throw new Error(`Unsupported locale: ${code}`);
  }
  const importer = LOCALE_IMPORTERS[code];
  if (!importer) {
    throw new Error(`Missing locale importer: ${code}`);
  }
  const mod = await importer();
  return mod?.default ?? mod;
}

/**
 * Loads a locale JSON chunk once and registers it on the i18n instance.
 * @param {import('i18next').i18n} i18nInstance
 * @param {string} locale
 */
export async function loadLocaleBundle(i18nInstance, locale) {
  const code = normalizeLocale(locale);
  if (loadedLocales.has(code)) {
    return;
  }

  let pending = inflightLoads.get(code);
  if (pending) {
    await pending;
    return;
  }

  pending = (async () => {
    const bundle = await importLocaleBundle(code);
    if (typeof i18nInstance?.addResourceBundle === 'function') {
      i18nInstance.addResourceBundle(code, 'translation', bundle, true, true);
    }
    loadedLocales.add(code);
  })().finally(() => {
    inflightLoads.delete(code);
  });

  inflightLoads.set(code, pending);
  await pending;
}

export async function ensureLocalesLoaded(i18nInstance, locale) {
  const targets = localesRequiredForLanguage(locale);
  await Promise.all(targets.map((code) => loadLocaleBundle(i18nInstance, code)));
}

/** Test-only reset between vitest cases. */
export function resetLocaleLoaderState() {
  loadedLocales.clear();
  inflightLoads.clear();
}

export function isLocaleChunkLoaded(locale) {
  return loadedLocales.has(normalizeLocale(locale));
}