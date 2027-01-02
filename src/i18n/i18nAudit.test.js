/**
 * Regression: platform-wide translation completeness (all 8 locales) and proof that
 * the audit actually catches missing keys, wrong plural forms and broken interpolation.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  auditCodeKeys,
  auditLocales,
  loadLocales,
  LOCALES,
} from '../../scripts/i18n-audit-lib.mjs';
import { changeLanguage, i18n, initI18n } from './index';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { data, errors: duplicateErrors } = loadLocales(ROOT);

const clone = () => Object.fromEntries(LOCALES.map((l) => [l, new Map(data[l])]));

describe('i18n audit on the real locales', () => {
  it('no duplicate JSON keys', () => {
    expect(duplicateErrors).toEqual([]);
  });

  it('every locale has every English key, CLDR plural forms and matching interpolation', () => {
    expect(auditLocales(data).errors).toEqual([]);
  });

  it('every static t() key used in src exists in all 8 locales', () => {
    expect(auditCodeKeys(ROOT, data)).toEqual([]);
  });

  it('known fixed keys: post creation status lives where CreatePostModal reads it', () => {
    for (const l of LOCALES) {
      expect(typeof data[l].get('posts.create.processingMedia'), l).toBe('string');
      expect(typeof data[l].get('posts.create.creatingPost'), l).toBe('string');
    }
  });
});

describe('i18n audit catches regressions', () => {
  it('missing key', () => {
    const d = clone();
    d.cs.delete('menu.logout');
    expect(auditLocales(d).errors).toContain('cs: missing key menu.logout');
  });

  it('Arabic plural without the "few" form', () => {
    const d = clone();
    d.ar.delete('gifts.giftCount_few');
    expect(auditLocales(d).errors).toContain('ar: plural gifts.giftCount lacks "few" form');
  });

  it('does not require Slavic/Arabic forms from Turkish (one/other is enough)', () => {
    const d = clone();
    expect([...d.tr.keys()].some((k) => k === 'gifts.giftCount_few')).toBe(false);
    expect(auditLocales(d).errors.filter((e) => e.startsWith('tr:'))).toEqual([]);
  });

  it('broken interpolation and plural form without {{count}}', () => {
    const d = clone();
    d.fr.set('feed.openProfile', 'Ouvrir le profil de {{user}}');
    d.uk.set('gifts.giftCount_many', 'багато подарунків');
    const { errors } = auditLocales(d);
    expect(errors.some((e) => e.startsWith('fr: broken interpolation feed.openProfile'))).toBe(true);
    expect(errors).toContain('uk: gifts.giftCount_many must contain {{count}}');
  });

  it('empty translation', () => {
    const d = clone();
    d.es.set('menu.logout', '  ');
    expect(auditLocales(d).errors).toContain('es: empty translation menu.logout');
  });
});

describe('translations load through i18next for all 8 locales', () => {
  it('lazy chunks, language switch, RTL and real translated strings', async () => {
    await initI18n('en');
    const english = {};
    for (const key of ['menu.logout', 'auth.login.submit', 'messenger.typing', 'posts.create.processingMedia']) {
      english[key] = i18n.t(key, { name: 'Ana' });
    }
    expect(english['posts.create.processingMedia']).toBe('Processing media…');
    for (const code of LOCALES) {
      const res = await changeLanguage(code);
      expect(i18n.language).toBe(code);
      expect(res.isRtl).toBe(code === 'ar');
      for (const [key, en] of Object.entries(english)) {
        const value = i18n.t(key, { name: 'Ana' });
        expect(value, `${code} ${key}`).not.toBe(key);
        if (code !== 'en') expect(value, `${code} ${key} is still English`).not.toBe(en);
      }
      expect(i18n.t('comments.repliesCount', { count: 5 })).toMatch(/5/);
    }
  });
});

/**
 * Ratchet against English leaking into translations. The remaining identical values are
 * legitimate (language names, brands, "{{type}} · {{duration}}", French "Notifications",
 * Spanish "No", …). Lower the numbers when you translate more; never raise them to make
 * a new untranslated string pass.
 */
// Reviewed list (VIP, Email, brands, language names, genres, cognates). Before this fix
// (origin/main e9d262e): cs 913, fr 960, es 915, tr 901, ru 147, uk 35, ar 23.
// Wallet: payment channels (Web, Apple, Google Play), Czech "Finance" and "Chargeback", French "Date".
const MAX_IDENTICAL_TO_ENGLISH = { uk: 32, ru: 33, ar: 25, cs: 79, fr: 137, es: 76, tr: 63 };
const NEUTRAL = /^[^a-zA-Z]*$/; // numbers, emoji, punctuation, pure {{placeholders}}

describe('no new English text in translations', () => {
  it.each(Object.keys(MAX_IDENTICAL_TO_ENGLISH))('%s', (locale) => {
    const en = data.en;
    const identical = [...data[locale]].filter(
      ([k, v]) => typeof v === 'string' && en.get(k) === v && !NEUTRAL.test(v.replace(/{{[^}]*}}/g, '')),
    );
    expect(identical.length, identical.map(([k]) => k).join(', ')).toBeLessThanOrEqual(
      MAX_IDENTICAL_TO_ENGLISH[locale],
    );
  });
});

