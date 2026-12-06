/**
 * Entry points into the reactivation screen (backend PR #73): password login, MFA verify, Google exchange.
 * The refusal arrives only after full authentication; no session is created on any of these paths.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const navigate = vi.hoisted(() => vi.fn());
const storeState = vi.hoisted(() => ({
  login: vi.fn(),
  completeMfaLogin: vi.fn(),
  clearSession: vi.fn(),
}));
const verifyMfa = vi.hoisted(() => vi.fn());
const restoreOAuthSession = vi.hoisted(() => vi.fn());
const readOAuthQueryError = vi.hoisted(() => vi.fn(() => null));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key) => key, i18n: { language: 'en' } }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../hooks/useForceDarkTheme', () => ({ useForceDarkTheme: () => {} }));
vi.mock('../../components/BrandLogo/BrandLogo', () => ({ default: () => null }));
vi.mock('../../components/Auth/AuthLoadingScreen', () => ({ default: () => <p>loading</p> }));
vi.mock('../../components/Auth/MfaCodeField', () => ({
  default: ({ value, onChange }) => (
    <input aria-label="mfa-code" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock('../../services/auth', () => ({ authApi: { verifyMfa } }));
vi.mock('../../services/api', () => ({ resolvedApiBaseUrl: '/api' }));
vi.mock('../../services/authSession', () => ({ restoreOAuthSession, readOAuthQueryError }));
vi.mock('../../utils/getApiErrorMessage', () => ({
  getApiErrorCode: (err) => err?.response?.data?.code ?? '',
  getApiErrorMessage: (err) => `msg:${err?.response?.data?.code ?? ''}`,
}));
vi.mock('../../zustand/useAuthStore', () => {
  const useAuthStore = (selector) => (typeof selector === 'function' ? selector(storeState) : storeState);
  useAuthStore.getState = () => storeState;
  useAuthStore.setState = vi.fn();
  return { useAuthStore };
});
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigate,
}));

import LoginForm from '../../components/Auth/Login/LoginForm';
import MfaVerifyPage from './MfaVerifyPage';
import GoogleOAuthSuccess from './GoogleOAuthSuccess';
import { clearReactivation, readReactivation } from '../../utils/reactivationSession';
import { readMfaChallenge, saveMfaChallenge } from '../../utils/mfaChallengeStorage';

const TOKEN = 'G'.repeat(43);

function refusal(code, status, extra = {}) {
  return {
    message: `Request failed with status code ${status}`,
    response: {
      status,
      data: {
        statusCode: status,
        code,
        details: { reactivationToken: TOKEN, expiresInSec: 600, allowedOperations: ['REACTIVATE'], ...extra },
      },
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  clearReactivation();
  sessionStorage.clear();
});

afterEach(() => {
  clearReactivation();
  vi.restoreAllMocks();
});

describe('LoginForm', () => {
  function fillAndSubmit() {
    fireEvent.change(screen.getByPlaceholderText('auth.login.emailPlaceholder'), {
      target: { value: 'owner@example.test' },
    });
    fireEvent.change(screen.getByPlaceholderText('auth.login.passwordPlaceholder'), {
      target: { value: 'secret' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'auth.login.submit' }));
  }

  it('routes a lifecycle refusal to the reactivation screen', async () => {
    storeState.login.mockResolvedValue({ ok: false, reactivationRequired: true, error: {} });
    render(
      <MemoryRouter>
        <LoginForm />
      </MemoryRouter>,
    );
    fillAndSubmit();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/auth/reactivate', { replace: true }));
  });

  it('explains ACCOUNT_DELETED instead of "invalid credentials"', async () => {
    storeState.login.mockResolvedValue({
      ok: false,
      error: { response: { status: 401, data: { code: 'ACCOUNT_DELETED' } } },
    });
    render(
      <MemoryRouter>
        <LoginForm />
      </MemoryRouter>,
    );
    fillAndSubmit();
    expect(await screen.findByText('msg:ACCOUNT_DELETED')).toBeTruthy();
  });

  it('keeps "invalid credentials" for a wrong password', async () => {
    storeState.login.mockResolvedValue({
      ok: false,
      error: { response: { status: 401, data: { code: 'INVALID_CREDENTIALS' } } },
    });
    render(
      <MemoryRouter>
        <LoginForm />
      </MemoryRouter>,
    );
    fillAndSubmit();
    expect(await screen.findByText('errors.INVALID_CREDENTIALS')).toBeTruthy();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows a Google refusal code passed from the OAuth callback', () => {
    render(
      <MemoryRouter initialEntries={[{ pathname: '/auth/login', state: { authErrorCode: 'ACCOUNT_DELETED' } }]}>
        <LoginForm />
      </MemoryRouter>,
    );
    expect(screen.getByText('errors.ACCOUNT_DELETED')).toBeTruthy();
  });
});

describe('MfaVerifyPage', () => {
  function submitCode() {
    fireEvent.change(screen.getByLabelText('mfa-code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'auth.mfa.verify' }));
  }

  it('after the second factor: lifecycle refusal → reactivation screen, no session', async () => {
    saveMfaChallenge({ challengeToken: 'challenge', expiresInSec: 300 });
    verifyMfa.mockRejectedValue(refusal('ACCOUNT_DELETION_PENDING', 403, { scheduledDeletionAt: '2027-01-05T10:00:00Z' }));
    render(
      <MemoryRouter>
        <MfaVerifyPage />
      </MemoryRouter>,
    );
    submitCode();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/auth/reactivate', { replace: true }));
    expect(storeState.completeMfaLogin).not.toHaveBeenCalled();
    expect(readMfaChallenge()).toBeNull();
    expect(readReactivation()).toMatchObject({ token: TOKEN, code: 'ACCOUNT_DELETION_PENDING', source: 'mfa' });
  });

  it('a wrong MFA code stays on the MFA screen (no bypass, no reactivation)', async () => {
    saveMfaChallenge({ challengeToken: 'challenge', expiresInSec: 300 });
    verifyMfa.mockRejectedValue({ response: { status: 401, data: { code: 'MFA_INVALID_CODE' } } });
    render(
      <MemoryRouter>
        <MfaVerifyPage />
      </MemoryRouter>,
    );
    submitCode();
    await waitFor(() => expect(verifyMfa).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'auth.mfa.verify' }).disabled).toBe(false),
    );
    expect(navigate).not.toHaveBeenCalledWith('/auth/reactivate', expect.anything());
    expect(readReactivation()).toBeNull();
    expect(readMfaChallenge()).not.toBeNull();
  });
});

describe('GoogleOAuthSuccess', () => {
  function renderCallback() {
    return render(
      <MemoryRouter initialEntries={['/auth/google/success']}>
        <GoogleOAuthSuccess />
      </MemoryRouter>,
    );
  }

  it('reactivation_required exchange → reactivation screen; token never logged', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    restoreOAuthSession.mockRejectedValue(refusal('ACCOUNT_DEACTIVATED', 403));
    renderCallback();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/auth/reactivate', { replace: true }));
    expect(readReactivation()).toMatchObject({ token: TOKEN, source: 'google' });
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain(TOKEN);
    expect(storeState.clearSession).toHaveBeenCalled();
  });

  it('suspended Google owner with a deletion-only token → reactivation screen without restore', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    restoreOAuthSession.mockRejectedValue(
      refusal('ACCOUNT_SUSPENDED', 401, { allowedOperations: ['REQUEST_DELETION'] }),
    );
    renderCallback();
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/auth/reactivate', { replace: true }));
    expect(readReactivation().allowedOperations).toEqual(['REQUEST_DELETION']);
  });

  it('ACCOUNT_DELETED → login with an explanation code only', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    restoreOAuthSession.mockRejectedValue({ response: { status: 401, data: { code: 'ACCOUNT_DELETED' } } });
    renderCallback();
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith('/auth/login', {
        replace: true,
        state: { authErrorCode: 'ACCOUNT_DELETED' },
      }),
    );
    expect(readReactivation()).toBeNull();
  });

  it('normal Google sign-in is unchanged', async () => {
    restoreOAuthSession.mockResolvedValue({
      id: 'u1',
      isVerified: true,
      profileCompleted: true,
      acceptedTermsAt: '2025-01-01',
      acceptedTerms: true,
    });
    renderCallback();
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(navigate).not.toHaveBeenCalledWith('/auth/reactivate', expect.anything());
  });
});
