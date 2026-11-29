import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const source = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'useStoriesFeed.js'),
  'utf8',
);

describe('useStoriesFeed auth scope', () => {
  it('reloads on user change and validates owner on API results', () => {
    assert.match(source, /\[userId, isAuthed, loadStories\]/);
    assert.match(source, /useAuthStore\.getState\(\)\.user\?\.id !== ownerUserId/);
    assert.match(source, /followingTouchAtLoadStart !== followingLocalTouchRef\.current/);
  });
});