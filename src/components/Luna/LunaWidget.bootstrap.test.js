import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const source = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'LunaWidget.jsx'),
  'utf8',
);

describe('LunaWidget bootstrap', () => {
  it('does not prefetch Luna session when only the FAB is shown', () => {
    assert.doesNotMatch(
      source,
      /if \(showFab\)\s+void load\(\)/,
      'load() must not run on showFab mount',
    );
    assert.match(source, /open\(\)/, 'panel open still uses store.open()');
  });
});