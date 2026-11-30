import { describe, expect, it } from 'vitest';
import { lazyWidget } from './lazyWidget';

describe('lazyWidget', () => {
  it('returns a React lazy component', async () => {
    const Lazy = lazyWidget(
      () => Promise.resolve({ default: function Stub() {} }),
      { moduleId: 'widget-stub' },
    );
    expect(Lazy).toBeTruthy();
    expect(String(Lazy.$$typeof)).toContain('lazy');
  });
});