import { describe, expect, it, beforeEach } from 'vitest';
import {
  clearPendingAppNavigation,
  clearPendingAppNavigationIfUserChanged,
  consumePendingAppNavigation,
  isSafeInternalAppPath,
  peekPendingAppNavigation,
  resolveDestinationAfterTermsAccepted,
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

  it('never returns to an onboarding step: saving there must lead into the app', () => {
    for (const path of ['/users/profile/complete', '/users/profile/complete/?a=1', '/users/age-confirmation']) {
      setPendingAppNavigation(path);
      expect(consumePendingAppNavigation()).toBeNull();
    }
    expect(isSafeInternalAppPath('/users/profile/edit')).toBe(true);
  });

  it('round-trips through sessionStorage', () => {
    setPendingAppNavigation('/stories/abc');
    expect(consumePendingAppNavigation()).toBe('/stories/abc');
    expect(consumePendingAppNavigation()).toBeNull();
  });

  it('clearPendingAppNavigation removes stored deep link', () => {
    setPendingAppNavigation('/stories/logout-case');
    clearPendingAppNavigation();
    expect(peekPendingAppNavigation()).toBeNull();
  });

  it('clearPendingAppNavigationIfUserChanged drops pending only for another account', () => {
    setPendingAppNavigation('/stories/switch');
    clearPendingAppNavigationIfUserChanged(null, 'user-2');
    expect(peekPendingAppNavigation()).toBe('/stories/switch');
    clearPendingAppNavigationIfUserChanged('user-1', 'user-2');
    expect(peekPendingAppNavigation()).toBeNull();
    setPendingAppNavigation('/stories/same');
    clearPendingAppNavigationIfUserChanged('user-1', 'user-1');
    expect(peekPendingAppNavigation()).toBe('/stories/same');
  });

  describe('resolveDestinationAfterTermsAccepted', () => {
    const readyUser = {
      isVerified: true,
      profileCompleted: true,
    };

    it('consumes pending story when onboarding is complete', () => {
      setPendingAppNavigation('/stories/deep-1');
      expect(resolveDestinationAfterTermsAccepted(readyUser)).toBe('/stories/deep-1');
      expect(peekPendingAppNavigation()).toBeNull();
    });

    it('keeps pending until profile completion', () => {
      setPendingAppNavigation('/stories/deep-2');
      expect(resolveDestinationAfterTermsAccepted({ isVerified: true, profileCompleted: false })).toBe(
        '/users/profile/complete',
      );
      expect(peekPendingAppNavigation()).toBe('/stories/deep-2');
    });

    it('keeps pending until email verification', () => {
      setPendingAppNavigation('/stories/deep-3');
      expect(resolveDestinationAfterTermsAccepted({ isVerified: false, profileCompleted: false })).toBe(
        '/auth/verify-email',
      );
      expect(peekPendingAppNavigation()).toBe('/stories/deep-3');
    });

    it('falls back to profile when no pending path', () => {
      expect(resolveDestinationAfterTermsAccepted(readyUser)).toBe('/profile');
    });
  });
});