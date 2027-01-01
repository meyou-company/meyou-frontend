import { describe, expect, it } from 'vitest';
import { resolveProfileGuardState, isEmailVerifiedUser } from './profileGuardState';

describe('resolveProfileGuardState', () => {
  it('blocks children while auth is loading on protected routes', () => {
    const result = resolveProfileGuardState({
      pathname: '/profile',
      isAuthLoading: true,
      isAuthed: false,
      user: null,
    });
    expect(result.renderChildren).toBe(false);
    expect(result.phase).toBe('loading');
  });

  it('still mounts public landing and auth forms while auth is loading', () => {
    for (const pathname of ['/', '/auth/login', '/auth/register']) {
      const result = resolveProfileGuardState({
        pathname,
        isAuthLoading: true,
        isAuthed: false,
        user: null,
      });
      expect(result.renderChildren).toBe(true);
      expect(result.phase).toBe('loading-public');
    }
  });

  it('keeps OAuth callback routes mounted while auth is loading', () => {
    for (const pathname of ['/auth/google/success', '/auth/callback']) {
      const result = resolveProfileGuardState({
        pathname,
        isAuthLoading: true,
        isAuthed: false,
        user: null,
      });
      expect(result.renderChildren).toBe(true);
      expect(result.phase).toBe('loading-public');
    }
  });

  it('blocks protected routes for guests and redirects to login with deep link', () => {
    const result = resolveProfileGuardState({
      pathname: '/messages',
      isAuthLoading: false,
      isAuthed: false,
      user: null,
    });
    expect(result.renderChildren).toBe(false);
    expect(result.redirect?.to).toBe('/auth/login');
    expect(result.redirect?.state?.redirectTo).toBe('/messages');
  });

  it('allows public routes for guests without redirect', () => {
    const result = resolveProfileGuardState({
      pathname: '/auth/login',
      isAuthLoading: false,
      isAuthed: false,
      user: null,
    });
    expect(result.renderChildren).toBe(true);
    expect(result.redirect).toBeNull();
  });

  it('allows verified users on protected routes', () => {
    const result = resolveProfileGuardState({
      pathname: '/first-page',
      isAuthLoading: false,
      isAuthed: true,
      user: {
        id: '1',
        isVerified: true,
        profileCompleted: true,
        acceptedTerms: true,
      },
    });
    expect(result.renderChildren).toBe(true);
    expect(result.phase).toBe('ready');
  });

  it('blocks children until email verification completes', () => {
    const result = resolveProfileGuardState({
      pathname: '/profile',
      isAuthLoading: false,
      isAuthed: true,
      user: {
        id: '1',
        isVerified: false,
        profileCompleted: true,
        acceptedTerms: true,
      },
    });
    expect(result.renderChildren).toBe(false);
    expect(result.redirect?.to).toBe('/auth/verify-email');
  });

  it('keeps login and register forms available for guests with active session state', () => {
    const authedUser = {
      id: '1',
      isVerified: true,
      profileCompleted: true,
      acceptedTerms: true,
    };
    const login = resolveProfileGuardState({
      pathname: '/auth/login',
      isAuthLoading: false,
      isAuthed: true,
      user: authedUser,
    });
    expect(login.renderChildren).toBe(true);
    expect(login.redirect).toBeNull();

    const register = resolveProfileGuardState({
      pathname: '/auth/register',
      isAuthLoading: false,
      isAuthed: true,
      user: authedUser,
    });
    expect(register.renderChildren).toBe(true);
    expect(register.redirect).toBeNull();
  });

  it('lets an unfinished account reach the page where it can be deleted, nothing else', () => {
    const at = (pathname) =>
      resolveProfileGuardState({
        pathname,
        isAuthLoading: false,
        isAuthed: true,
        user: { id: '1', isVerified: true, acceptedTermsAt: '2026-01-01', profileCompleted: false, ageConfirmedAt: null },
      });
    expect(at('/settings/security').renderChildren).toBe(true);
    expect(at('/messages').redirect?.to).toBe('/users/profile/complete');
  });

  it('asks an admin without the confirmation too', () => {
    const result = resolveProfileGuardState({
      pathname: '/admin/users',
      isAuthLoading: false,
      isAuthed: true,
      user: { id: '1', role: 'ADMIN', isVerified: true, acceptedTermsAt: '2026-01-01', acceptedPrivacyAt: '2026-01-01', profileCompleted: true, ageConfirmedAt: null },
    });
    expect(result.redirect?.to).toBe('/users/age-confirmation');
  });

  it('keeps admin paths on profile checks without blocking', () => {
    const result = resolveProfileGuardState({
      pathname: '/admin/users',
      isAuthLoading: false,
      isAuthed: true,
      user: {
        id: '1',
        role: 'ADMIN',
        isVerified: false,
        profileCompleted: false,
      },
    });
    expect(result.renderChildren).toBe(true);
    expect(result.phase).toBe('admin');
  });
});

describe('isEmailVerifiedUser', () => {
  it('reads verification flags', () => {
    expect(isEmailVerifiedUser({ isVerified: true })).toBe(true);
    expect(isEmailVerifiedUser({ emailVerifiedAt: '2026-01-01' })).toBe(true);
    expect(isEmailVerifiedUser({})).toBe(false);
  });

  describe('18+ confirmation', () => {
    const guard = (pathname, user) =>
      resolveProfileGuardState({
        pathname,
        isAuthLoading: false,
        isAuthed: true,
        user: { id: '1', isVerified: true, acceptedTerms: true, profileCompleted: true, ...user },
      });

    it('sends only a finished profile with an explicit null to the one-time screen', () => {
      expect(guard('/messages', { ageConfirmedAt: null }).redirect?.to).toBe('/users/age-confirmation');
      expect(guard('/messages', { ageConfirmedAt: '2026-01-01T00:00:00.000Z' }).phase).toBe('ready');
      // An API that does not send the field blocks nobody.
      expect(guard('/messages', {}).phase).toBe('ready');
      // The completion form asks by itself.
      expect(guard('/messages', { ageConfirmedAt: null, profileCompleted: false }).redirect?.to).toBe(
        '/users/profile/complete',
      );
    });

    it('keeps the screen, account deletion and legal pages open', () => {
      for (const path of ['/users/age-confirmation', '/settings/security', '/settings/security/', '/legal/privacy']) {
        expect(guard(path, { ageConfirmedAt: null }).phase).toBe('ready');
      }
    });
  });
});
