import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ProfileGuard from './ProfileGuard';
import { resolveProfileGuardState } from './profileGuardState';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key) => key }),
}));

vi.mock('../hooks/useForceDarkTheme', () => ({
  useForceDarkTheme: () => {},
}));

vi.mock('../components/BrandLogo/BrandLogo', () => ({
  default: () => null,
}));

const authState = {
  user: null,
  isAuthed: false,
  isAuthLoading: true,
};

vi.mock('../zustand/useAuthStore', () => ({
  useAuthStore: (selector) => {
    if (typeof selector !== 'function') return authState;
    return selector(authState);
  },
}));

vi.mock('../services/api', () => ({
  clearOAuthSessionTokens: vi.fn(),
}));

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    useNavigate: () => vi.fn(),
  };
});

import AuthLoadingScreen from '../components/Auth/AuthLoadingScreen';

/**
 * Regression: GoogleOAuthSuccess called setAuth({ isAuthLoading: true }) during oauth exchange.
 * ProfileGuard hid all children on /auth/google/success → component unmounted → no redirect (prod blank page).
 */
describe('Google OAuth callback guard regression', () => {
  afterEach(() => cleanup());

  it.each(['/auth/google/success', '/auth/callback'])(
    'keeps OAuth callback routes mounted while isAuthLoading is true (%s)',
    (pathname) => {
      const guard = resolveProfileGuardState({
        pathname,
        isAuthLoading: true,
        isAuthed: false,
        user: null,
      });
      expect(guard.renderChildren).toBe(true);
      expect(guard.phase).toBe('loading-public');

      render(
        <MemoryRouter initialEntries={[pathname]}>
          <ProfileGuard>
            <AuthLoadingScreen messageKey="auth.google.loading" />
          </ProfileGuard>
        </MemoryRouter>,
      );
      expect(screen.getByText('auth.google.loading')).toBeTruthy();
    },
  );

  it('still blocks protected routes during isAuthLoading', () => {
    const guard = resolveProfileGuardState({
      pathname: '/profile',
      isAuthLoading: true,
      isAuthed: false,
      user: null,
    });
    expect(guard.renderChildren).toBe(false);
    expect(guard.phase).toBe('loading');
  });
});