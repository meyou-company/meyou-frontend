import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { lazyWidget } from './lazyWidget';

describe('lazyWidget', () => {
  it('returns a React lazy component', async () => {
    const Lazy = lazyWidget(() =>
      Promise.resolve({ default: function Stub() {} }),
    );
    expect(Lazy).toBeTruthy();
    expect(String(Lazy.$$typeof)).toContain('lazy');
  });

  it('does not trigger full-page stale-chunk reload', () => {
    const source = readFileSync(join(process.cwd(), 'src/utils/lazyWidget.js'), 'utf8');
    expect(source).not.toContain('tryReloadOnceForStaleChunk');
    expect(source).not.toContain('chunkLoadRecovery');
  });
});