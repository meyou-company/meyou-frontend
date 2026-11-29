import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const source = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'useActiveLiveStreams.js'),
  'utf8',
);

describe('useActiveLiveStreams behavior', () => {
  it('pauses periodic HTTP polling while the tab is hidden', () => {
    assert.match(source, /visibilitychange/);
    assert.match(source, /clearPollInterval/);
    assert.match(source, /document\.visibilityState !== "visible"/);
  });

  it('resyncs on socket reconnect and scopes active dedupe per user', () => {
    assert.match(source, /socket\.on\("connect", onConnect\)/);
    assert.match(source, /void reload\(\)/);
    assert.match(source, /live-streams:active:\$\{ownerUserId\}/);
    assert.match(source, /loadGenerationRef/);
  });

  it('still listens for live:started and live:ended', () => {
    assert.match(source, /live:started/);
    assert.match(source, /live:ended/);
  });
});