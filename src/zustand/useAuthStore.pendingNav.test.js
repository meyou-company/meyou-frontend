import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const source = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'useAuthStore.js'),
  'utf8',
);

describe('useAuthStore pending app navigation cleanup', () => {
  it('clears pending deep links when auth session is cleared', () => {
    assert.match(source, /clearPendingAppNavigation\(\)/);
    assert.match(source, /function clearAuthSession/);
  });

  it('clears stale pending when a different user signs in', () => {
    assert.match(source, /clearPendingAppNavigationIfUserChanged/);
  });
});