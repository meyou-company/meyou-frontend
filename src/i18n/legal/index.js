import {
  LEGAL_DOCUMENTS,
  LEGAL_NAV,
  LEGAL_UI,
  LEGAL_VERSION,
} from './uk.js';
import cs from './cs.js';
import en from './en.js';
import ru from './ru.js';
import ar from './ar.js';
import fr from './fr.js';
import es from './es.js';
import tr from './tr.js';

/**
 * Every app language has its own full pack (documents, navigation, UI). uk.js is the original; the others are
 * translations with the same structure (checked by index.test.js). Unknown languages fall back to English.
 */
export const LEGAL_LOCALES = {
  uk: { LEGAL_DOCUMENTS, LEGAL_NAV, LEGAL_UI },
  en,
  ru,
  ar,
  cs,
  es,
  fr,
  tr,
};

/** @param {string} locale */
export function getLegalLocale(locale) {
  const code = String(locale || 'en').split('-')[0].toLowerCase();
  return LEGAL_LOCALES[code] ?? LEGAL_LOCALES.en;
}

/** @param {string} locale @param {keyof typeof LEGAL_DOCUMENTS} documentKey */
export function getLegalDocument(locale, documentKey) {
  const pack = getLegalLocale(locale);
  return pack.LEGAL_DOCUMENTS[documentKey] ?? null;
}

export function getLegalNav(locale) {
  return getLegalLocale(locale).LEGAL_NAV;
}

export function getLegalUi(locale) {
  return getLegalLocale(locale).LEGAL_UI;
}

export { LEGAL_VERSION };
