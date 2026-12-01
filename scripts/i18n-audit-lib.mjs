// Pure i18n checks shared by `npm run i18n:audit` (scripts/audit-i18n.mjs) and the
// regression test (src/i18n/i18nAudit.test.js).
import fs from 'node:fs';
import path from 'node:path';
import { parseExpression } from '@babel/parser';

export const LOCALES = ['uk', 'en', 'cs', 'ru', 'fr', 'es', 'ar', 'tr'];
export const REFERENCE = 'en';
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;
/** Forms that may name the number in words ("one gift", "مقطعان"): no {{count}} required. */
const WORD_FORMS = new Set(['zero', 'one', 'two']);

export const baseKey = (key) => key.replace(PLURAL_SUFFIX, '');
const pluralCategory = (key) => key.match(PLURAL_SUFFIX)?.[1] ?? null;
const interpolationNames = (value) =>
  [...String(value).matchAll(/{{\s*([\w.]+)[^}]*}}/g)].map((m) => m[1]).sort();

export function flatten(value, prefix = '') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [[prefix, value]];
  return Object.entries(value).flatMap(([k, v]) => flatten(v, prefix ? `${prefix}.${k}` : k));
}

function duplicateKeys(node, file, parent = '', out = []) {
  if (node?.type !== 'ObjectExpression') return out;
  const seen = new Set();
  for (const property of node.properties) {
    const key = property.key?.value ?? property.key?.name;
    if (seen.has(key)) out.push(`${file}: duplicate key ${parent}${key}`);
    seen.add(key);
    duplicateKeys(property.value, file, `${parent}${key}.`, out);
  }
  return out;
}

export function loadLocales(root) {
  const errors = [];
  const data = {};
  for (const locale of LOCALES) {
    const file = path.join(root, 'src/i18n/locales', `${locale}.json`);
    const source = fs.readFileSync(file, 'utf8');
    errors.push(...duplicateKeys(parseExpression(source), `${locale}.json`));
    data[locale] = new Map(flatten(JSON.parse(source)));
  }
  return { data, errors };
}

/** Index: base key -> { plain: value | undefined, forms: Map<category, value> } */
function index(map) {
  const out = new Map();
  for (const [key, value] of map) {
    if (typeof value !== 'string') continue;
    const base = baseKey(key);
    const entry = out.get(base) ?? { plain: undefined, forms: new Map() };
    const cat = pluralCategory(key);
    if (cat) entry.forms.set(cat, value);
    else entry.plain = value;
    out.set(base, entry);
  }
  return out;
}

/**
 * Compares every locale with English, respecting each language's CLDR plural categories
 * (Arabic needs zero/one/two/few/many/other, Turkish only one/other, …).
 * @returns {{ errors: string[], warnings: string[] }}
 */
export function auditLocales(data) {
  const errors = [];
  const warnings = [];
  const ref = index(data[REFERENCE]);
  for (const locale of LOCALES) {
    if (locale === REFERENCE) continue;
    const loc = index(data[locale]);
    const categories = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
    for (const [base, refEntry] of ref) {
      const entry = loc.get(base);
      const refIsPlural = refEntry.forms.size > 0;
      if (!entry) {
        errors.push(`${locale}: missing key ${base}`);
        continue;
      }
      const values = [entry.plain, ...entry.forms.values()].filter((v) => v !== undefined);
      for (const value of values) {
        if (!value.trim()) errors.push(`${locale}: empty translation ${base}`);
        if (/###\d+###|__P\d+__/.test(value)) errors.push(`${locale}: unresolved marker ${base}`);
      }
      if (refIsPlural) {
        if (entry.forms.size === 0 && entry.plain === undefined) errors.push(`${locale}: missing key ${base}`);
        if (entry.forms.size > 0) {
          for (const cat of categories) {
            if (!entry.forms.has(cat)) errors.push(`${locale}: plural ${base} lacks "${cat}" form`);
          }
          const refNames = interpolationNames(refEntry.forms.get('other') ?? [...refEntry.forms.values()][0]);
          for (const [cat, value] of entry.forms) {
            const names = interpolationNames(value);
            const unknown = names.filter((n) => !refNames.includes(n));
            if (unknown.length) errors.push(`${locale}: ${base}_${cat} unknown interpolation ${unknown.join(',')}`);
            if (!WORD_FORMS.has(cat) && refNames.includes('count') && !names.includes('count')) {
              errors.push(`${locale}: ${base}_${cat} must contain {{count}}`);
            }
          }
        }
      } else if (entry.plain === undefined) {
        errors.push(`${locale}: missing key ${base}`);
      } else if (interpolationNames(entry.plain).join() !== interpolationNames(refEntry.plain).join()) {
        errors.push(
          `${locale}: broken interpolation ${base} (${interpolationNames(entry.plain)} vs en ${interpolationNames(refEntry.plain)})`,
        );
      }
    }
    for (const base of loc.keys()) {
      if (!ref.has(base)) warnings.push(`${locale}: key not in en (unused?) ${base}`);
    }
  }
  return { errors, warnings };
}

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) {
      if (!/locales|node_modules/.test(p)) walk(p, out);
    } else if (/\.(jsx?|tsx?)$/.test(name) && !/\.test\./.test(name)) {
      out.push(p);
    }
  }
  return out;
}

/**
 * Static `t('a.b')` / `i18n.t("a.b")` / `translation.t(...)` keys used in src must exist in
 * every locale (plural-aware). Dynamic template keys are covered by feature tests.
 * @returns {string[]} errors
 */
export function auditCodeKeys(root, data) {
  const errors = [];
  const indexes = Object.fromEntries(LOCALES.map((l) => [l, index(data[l])]));
  const callRe = /\bt\(\s*(['"])([a-zA-Z][\w-]*(?:\.[\w-]+)+)\1/g;
  const seen = new Map();
  for (const file of walk(path.join(root, 'src'))) {
    const src = fs.readFileSync(file, 'utf8');
    let m;
    while ((m = callRe.exec(src))) {
      if (!seen.has(m[2])) seen.set(m[2], path.relative(root, file));
    }
  }
  for (const [key, file] of seen) {
    const missing = LOCALES.filter((l) => !indexes[l].has(key));
    if (missing.length) errors.push(`code key ${key} (${file}) missing in: ${missing.join(', ')}`);
  }
  return errors;
}
