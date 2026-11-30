import { describe, expect, it, beforeEach } from 'vitest';
import {
  consumePendingAppNavigation,
  isSafeInternalAppPath,
  setPendingAppNavigation,
} from './pendingAppNavigation';

describe('pendingAppNavigation', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('accepts internal story deep links', () => {
    expect(isSafeInternalAppPath('/stories/abc-123')).toBe(true);
  });

  it('rejects open redirects', () => {
    expect(isSafeInternalAppPath('https://evil.test')).toBe(false);
    expect(isSafeInternalAppPath('//evil.test/path')).toBe(false);
    expect(isSafeInternalAppPath('/auth/login')).toBe(false);
  });

  it('round-trips through sessionStorage', () => {
    setPendingAppNavigation('/stories/abc');
    expect(consumePendingAppNavigation()).toBe('/stories/abc');
    expect(consumePendingAppNavigation()).toBeNull();
  });
});