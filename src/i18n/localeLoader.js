import { DEFAULT_LOCALE, SUPPORTED_LOCALES, normalizeLocale } from './config';
import {
  LOCALE_CHUNK_RELOAD_MODULE_ID,
  isStaleChunkLoadError,
  tryReloadOnceForStaleChunk,
} from '../utils/chunkLoadRecovery';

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

async function importLocaleBundle(locale, { allowStaleChunkReload = false } = {}) {
  const code = normalizeLocale(locale);
  if (!SUPPORTED_LOCALES.includes(code)) {
    throw new Error(`Unsupported locale: ${code}`);
  }
  const importer = LOCALE_IMPORTERS[code];
  if (!importer) {
    throw new Error(`Missing locale importer: ${code}`);
  }
  try {
    const mod = await importer();
    return mod?.default ?? mod;
  } catch (error) {
    if (allowStaleChunkReload && isStaleChunkLoadError(error)) {
      if (tryReloadOnceForStaleChunk(LOCALE_CHUNK_RELOAD_MODULE_ID)) {
        return new Promise(() => {});
      }
    }
    throw error;
  }
}

/**
 * Loads a locale JSON chunk once and registers it on the i18n instance.
 * @param {import('i18next').i18n} i18nInstance
 * @param {string} locale
 */
export async function loadLocaleBundle(
  i18nInstance,
  locale,
  { allowStaleChunkReload = false } = {},
) {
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
    const bundle = await importLocaleBundle(code, { allowStaleChunkReload });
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

export async function ensureLocalesLoaded(
  i18nInstance,
  locale,
  { allowStaleChunkReload = false } = {},
) {
  const targets = localesRequiredForLanguage(locale);
  await Promise.all(
    targets.map((code) =>
      loadLocaleBundle(i18nInstance, code, { allowStaleChunkReload }),
    ),
  );
}

/** Test-only reset between vitest cases. */
export function resetLocaleLoaderState() {
  loadedLocales.clear();
  inflightLoads.clear();
}

export function isLocaleChunkLoaded(locale) {
  return loadedLocales.has(normalizeLocale(locale));
}