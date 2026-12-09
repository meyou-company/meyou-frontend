import { describe, expect, it } from 'vitest';
import { SUPPORTED_LOCALES } from '../config';
import { LEGAL_LOCALES, LEGAL_VERSION, getLegalDocument, getLegalNav, getLegalUi } from './index';

const DOC_KEYS = ['privacy', 'terms', 'communityGuidelines', 'deleteAccount'];
const uk = LEGAL_LOCALES.uk;

const CYRILLIC = /[Ѐ-ӿ]/;
const ARABIC = /[؀-ۿ]/;
/** Letters used in Ukrainian but not in Russian. */
const UKRAINIAN_ONLY = /[іїєґІЇЄҐ]/;

function allTexts(pack) {
  return DOC_KEYS.flatMap((key) => {
    const doc = pack.LEGAL_DOCUMENTS[key];
    return [doc.title, doc.intro, ...doc.sections.flatMap((s) => [s.heading, ...s.paragraphs])];
  });
}

describe('legal documents — one full pack per app language', () => {
  it('covers exactly the 8 app languages', () => {
    expect(Object.keys(LEGAL_LOCALES).sort()).toEqual([...SUPPORTED_LOCALES].sort());
  });

  it.each(SUPPORTED_LOCALES)('%s: own documents, never the Ukrainian original or another language', (code) => {
    expect(getLegalNav(code)).toBe(LEGAL_LOCALES[code].LEGAL_NAV);
    for (const key of DOC_KEYS) {
      expect(getLegalDocument(code, key)).toBe(LEGAL_LOCALES[code].LEGAL_DOCUMENTS[key]);
    }
    if (code === 'uk') return;
    // Titles, intros and paragraphs must all be translated (short section headings such as «Контент 18+» may match).
    const body = (pack) =>
      DOC_KEYS.flatMap((key) => {
        const doc = pack.LEGAL_DOCUMENTS[key];
        return [doc.title, doc.intro, ...doc.sections.flatMap((s) => s.paragraphs)];
      });
    const ukBody = new Set(body(uk));
    expect(body(LEGAL_LOCALES[code]).filter((text) => ukBody.has(text))).toEqual([]);
    for (const other of SUPPORTED_LOCALES) {
      if (other === code) continue;
      expect(LEGAL_LOCALES[other].LEGAL_DOCUMENTS.privacy.title).not.toBe(
        LEGAL_LOCALES[code].LEGAL_DOCUMENTS.privacy.title,
      );
    }
  });

  it('EN, RU and AR are written in their own script', () => {
    const en = allTexts(LEGAL_LOCALES.en).concat(LEGAL_LOCALES.en.LEGAL_NAV.map((i) => i.label));
    expect(en.filter((t) => CYRILLIC.test(t) || ARABIC.test(t))).toEqual([]);

    const ru = allTexts(LEGAL_LOCALES.ru).concat(LEGAL_LOCALES.ru.LEGAL_NAV.map((i) => i.label));
    expect(ru.every((t) => CYRILLIC.test(t))).toBe(true);
    expect(ru.filter((t) => UKRAINIAN_ONLY.test(t))).toEqual([]);

    const ar = allTexts(LEGAL_LOCALES.ar).concat(LEGAL_LOCALES.ar.LEGAL_NAV.map((i) => i.label));
    expect(ar.filter((t) => !ARABIC.test(t))).toEqual([]);
    expect(ar.filter((t) => CYRILLIC.test(t))).toEqual([]);
  });

  it.each(SUPPORTED_LOCALES)('%s: same four documents and structure as the original, version 1.0', (code) => {
    const pack = LEGAL_LOCALES[code];
    expect(Object.keys(pack.LEGAL_DOCUMENTS).sort()).toEqual([...DOC_KEYS].sort());
    for (const key of DOC_KEYS) {
      const doc = pack.LEGAL_DOCUMENTS[key];
      const orig = uk.LEGAL_DOCUMENTS[key];
      expect(doc.version).toBe(LEGAL_VERSION);
      expect(doc.title && doc.intro && doc.updatedAt).toBeTruthy();
      expect(doc.sections.map((s) => s.paragraphs.length)).toEqual(orig.sections.map((s) => s.paragraphs.length));
      expect(doc.sections.every((s) => s.heading && s.paragraphs.every(Boolean))).toBe(true);
    }
    expect(pack.LEGAL_NAV.map(({ key, path }) => ({ key, path }))).toEqual(
      uk.LEGAL_NAV.map(({ key, path }) => ({ key, path })),
    );
    expect(Object.keys(pack.LEGAL_UI).sort()).toEqual(Object.keys(uk.LEGAL_UI).sort());
  });

  it('has no leftover "cannot be undone / anonymized" UI texts', () => {
    for (const code of SUPPORTED_LOCALES) {
      expect(getLegalUi(code)).not.toHaveProperty('deleteAccountConfirm');
      expect(getLegalUi(code)).not.toHaveProperty('deleteAccountSuccess');
    }
  });

  it('Ukrainian original has the typo fixes', () => {
    const texts = allTexts(uk).join('\n');
    expect(texts).not.toMatch(/мoment/);
    expect(texts).not.toMatch(/Пожаловаться/);
    expect(texts).toMatch(/у будь-який момент/);
    expect(texts).toMatch(/«Поскаржитись»/);
  });

  it('unknown languages fall back to English, not Ukrainian', () => {
    expect(getLegalDocument('de', 'privacy')).toBe(LEGAL_LOCALES.en.LEGAL_DOCUMENTS.privacy);
    expect(getLegalDocument('ar-EG', 'terms')).toBe(LEGAL_LOCALES.ar.LEGAL_DOCUMENTS.terms);
  });
});
