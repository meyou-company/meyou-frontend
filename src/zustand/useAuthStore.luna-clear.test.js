import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const source = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'useAuthStore.js'),
  'utf8',
);

describe('useAuthStore Luna cleanup', () => {
  it('resets Luna session when auth session is cleared', () => {
    assert.match(source, /useLunaStore\.getState\(\)\.resetSession\(\)/);
  });
});