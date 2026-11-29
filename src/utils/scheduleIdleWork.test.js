import { afterEach, describe, expect, it, vi } from 'vitest';
import { scheduleIdleWork } from './scheduleIdleWork';

describe('scheduleIdleWork', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('falls back to setTimeout when requestIdleCallback is missing', () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const cancel = scheduleIdleWork(fn);
    expect(fn).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(fn).toHaveBeenCalledTimes(1);
    cancel();
  });
});