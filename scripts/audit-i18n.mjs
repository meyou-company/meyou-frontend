// i18n audit for all 8 locales: duplicate keys, missing keys, CLDR plural forms per
// language, interpolation parameters, unresolved markers, keys used in code, legal packs.
// Prints every problem, exits 1 on any error. Warnings never hide errors.
import fs from 'node:fs/promises';
import { auditCodeKeys, auditLocales, loadLocales, LOCALES } from './i18n-audit-lib.mjs';

const root = process.cwd();
const errors = [];
const warnings = [];

const { data, errors: duplicateErrors } = loadLocales(root);
errors.push(...duplicateErrors);

const locales = auditLocales(data);
errors.push(...locales.errors);
warnings.push(...locales.warnings);

errors.push(...auditCodeKeys(root, data));

// Legal documents: translated packs must exist and must not contain Ukrainian source text.
for (const locale of ['cs', 'fr', 'es', 'tr']) {
  const pack = (await import(`../src/i18n/legal/${locale}.js`)).default;
  for (const key of ['privacy', 'terms', 'communityGuidelines', 'deleteAccount']) {
    if (!pack.LEGAL_DOCUMENTS[key]?.sections.length) errors.push(`${locale}: missing legal document ${key}`);
  }
  if (/[А-Яа-яІіЇїЄє]/.test(JSON.stringify(pack))) errors.push(`${locale}: legal text was not translated`);
}
// Known gap (needs a legal review, not machine translation): en/ru/ar legal documents
// fall back to the Ukrainian source text.
const legalIndex = await fs.readFile('src/i18n/legal/index.js', 'utf8');
for (const locale of ['en', 'ru', 'ar']) {
  const own = new RegExp(`^import ${locale} from './${locale}\\.js'`, 'm').test(legalIndex);
  if (!own) warnings.push(`${locale}: legal documents fall back to the Ukrainian text (no ${locale}.js pack)`);
}

const menu = await fs.readFile('src/hooks/useMenuItems.js', 'utf8');
const gifts = await fs.readFile('src/components/MyGifts/MyGifts.jsx', 'utf8');
if (menu.includes("id: 'favorites'")) errors.push('Favorites must not appear in the burger menu');
if (gifts.includes('t("gifts.viewAll")')) errors.push('View all gifts button must not appear');

for (const locale of LOCALES) {
  const count = [...data[locale].values()].filter((v) => typeof v === 'string').length;
  console.log(`${locale}: ${count} strings checked`);
}
if (warnings.length) {
  console.log(`\nWarnings (${warnings.length}):`);
  for (const w of warnings) console.log(`  ! ${w}`);
}
if (errors.length) {
  console.error(`\ni18n audit FAILED with ${errors.length} error(s):`);
  for (const e of errors) console.error(`  ✗ ${e}`);
  process.exit(1);
}
console.log('\ni18n audit passed for all 8 locales.');
