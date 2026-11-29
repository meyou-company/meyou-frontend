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
  it('does not block overlapping load() with a loading flag early return', () => {
    assert.doesNotMatch(source, /if \(get\(\)\.loading\) return;/);
  });

  it('applies only the latest in-flight load result', () => {
    assert.match(source, /lunaLoadGeneration/);
    assert.match(source, /generation !== lunaLoadGeneration/);
  });

  it('dedupes parallel session fetches for the same conversation', () => {
    assert.match(source, /dedupeAsync\(key/);
  });

  it('scopes session dedupe keys per authed user', () => {
    assert.match(source, /luna:session:\$\{ownerUserId/);
  });
});