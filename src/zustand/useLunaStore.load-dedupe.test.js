import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const source = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'useLunaStore.js'),
  'utf8',
);

describe('useLunaStore.load', () => {
  it('ignores overlapping load while a session fetch is in flight', () => {
    assert.match(source, /if \(get\(\)\.loading\) return;/);
  });
});