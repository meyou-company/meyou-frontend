/**
 * Deep-merge missing keys from source locale into target locale (preserves existing target values).
 * Usage: node scripts/merge-missing-locale-keys.mjs <target> [source= en]
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const localesDir = path.join(__dirname, '../src/i18n/locales');

const targetCode = process.argv[2];
const sourceCode = process.argv[3] || 'en';

if (!targetCode) {
  console.error('Usage: node scripts/merge-missing-locale-keys.mjs <target> [source=en]');
  process.exit(1);
}

function deepMergeMissing(source, target) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return target;
  }
  const out = { ...(target && typeof target === 'object' && !Array.isArray(target) ? target : {}) };
  for (const [key, value] of Object.entries(source)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      out[key] = deepMergeMissing(value, out[key]);
    } else if (!(key in out)) {
      out[key] = value;
    }
  }
  return out;
}

const source = JSON.parse(fs.readFileSync(path.join(localesDir, `${sourceCode}.json`), 'utf8'));
const targetPath = path.join(localesDir, `${targetCode}.json`);
const target = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
const merged = deepMergeMissing(source, target);

fs.writeFileSync(targetPath, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
console.log(`Merged missing keys from ${sourceCode}.json into ${targetCode}.json`);