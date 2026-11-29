/**
 * Translate leaf strings in target locale that still match source locale (English placeholders).
 * Uses MyMemory free API — run only when backfilling locales, not in CI.
 *
 * Usage: node scripts/translate-locale-leaves.mjs ar en
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const localesDir = path.join(__dirname, '../src/i18n/locales');

const targetCode = process.argv[2] || 'ar';
const sourceCode = process.argv[3] || 'en';
const limit = Number(process.argv[4] || 0);

const PLACEHOLDER_RE = /\{\{[^}]+\}\}/g;

function walkLeaves(obj, prefix, visitor) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
  for (const [key, value] of Object.entries(obj)) {
    const pathKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      walkLeaves(value, pathKey, visitor);
    } else if (typeof value === 'string') {
      visitor(pathKey, value);
    }
  }
}

function getAtPath(obj, dotted) {
  return dotted.split('.').reduce((acc, part) => (acc && typeof acc === 'object' ? acc[part] : undefined), obj);
}

function setAtPath(obj, dotted, value) {
  const parts = dotted.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    if (!cur[p] || typeof cur[p] !== 'object') cur[p] = {};
    cur = cur[p];
  }
  cur[parts[parts.length - 1]] = value;
}

function protectPlaceholders(text) {
  const tokens = [];
  const safe = text.replace(PLACEHOLDER_RE, (match) => {
    const id = `__PH_${tokens.length}__`;
    tokens.push({ id, match });
    return id;
  });
  return { safe, tokens };
}

function restorePlaceholders(text, tokens) {
  let out = text;
  for (const { id, match } of tokens) {
    out = out.replace(new RegExp(id, 'g'), match);
  }
  return out;
}

async function translateBatch(pairs) {
  const q = pairs.map((p) => p.safe).join('\n|||SPLIT|||\n');
  const url = new URL('https://api.mymemory.translated.net/get');
  url.searchParams.set('q', q.slice(0, 4500));
  url.searchParams.set('langpair', `${sourceCode}|${targetCode}`);

  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const translated = data?.responseData?.translatedText;
  if (!translated) throw new Error(data?.responseDetails || 'no translation');
  return translated.split(/\s*\|\|\|SPLIT\|\|\|\s*/);
}

const targetPath = path.join(localesDir, `${targetCode}.json`);
const sourcePath = path.join(localesDir, `${sourceCode}.json`);
const target = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
const source = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));

const candidates = [];
walkLeaves(source, '', (pathKey, sourceText) => {
  const targetText = getAtPath(target, pathKey);
  if (typeof targetText !== 'string') return;
  if (targetText === sourceText && sourceText.trim()) {
    candidates.push({ pathKey, sourceText });
  }
});

const slice = limit > 0 ? candidates.slice(0, limit) : candidates;
console.log(`Translating ${slice.length} of ${candidates.length} identical leaves (${sourceCode}→${targetCode})`);

const BATCH = 8;
for (let i = 0; i < slice.length; i += BATCH) {
  const batch = slice.slice(i, i + BATCH);
  const prepared = batch.map(({ pathKey, sourceText }) => {
    const { safe, tokens } = protectPlaceholders(sourceText);
    return { pathKey, sourceText, safe, tokens };
  });

  try {
    const parts = await translateBatch(prepared);
    prepared.forEach((item, idx) => {
      const raw = parts[idx] ?? parts[0];
      const restored = restorePlaceholders(raw, item.tokens);
      setAtPath(target, item.pathKey, restored);
    });
    process.stdout.write(`\r${Math.min(i + BATCH, slice.length)}/${slice.length}`);
    await new Promise((r) => setTimeout(r, 350));
  } catch (err) {
    console.error(`\nBatch ${i} failed:`, err.message);
    throw err;
  }
}

fs.writeFileSync(targetPath, `${JSON.stringify(target, null, 2)}\n`, 'utf8');
console.log('\nDone.');