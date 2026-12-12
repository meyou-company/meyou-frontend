import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const navigate = vi.hoisted(() => vi.fn());
const completeReactivation = vi.hoisted(() => vi.fn());
const authApiMock = vi.hoisted(() => ({
  reactivate: vi.fn(),
  requestReactivationEmailCode: vi.fn(),
  requestDeletionFromReactivation: vi.fn(),
}));
const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key, opts) => (opts ? `${key} ${JSON.stringify(opts)}` : key),
    i18n: { language: 'en' },
  }),
}));
vi.mock('../../hooks/useForceDarkTheme', () => ({ useForceDarkTheme: () => {} }));
vi.mock('../../components/BrandLogo/BrandLogo', () => ({ default: () => null }));
vi.mock('../../components/Auth/MfaCodeField', () => ({
  default: ({ label, value, onChange, disabled }) => (
    <input aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock('sonner', () => ({ toast: toastMock }));
vi.mock('../../services/auth', () => ({ authApi: authApiMock }));
vi.mock('../../zustand/useAuthStore', () => ({
  useAuthStore: (selector) => selector({ completeReactivation }),
}));
vi.mock('../../utils/getApiErrorMessage', () => ({
  getApiErrorCode: (err) => err?.response?.data?.code ?? (err?.response ? '' : 'NETWORK_ERROR'),
  getApiErrorMessage: (err, fallback) => `msg:${err?.response?.data?.code ?? fallback}`,
  getRetryAfterSeconds: (err) => err?.response?.data?.details?.retryAfterSeconds ?? null,
}));
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigate,
}));

import AccountReactivationPage from './AccountReactivationPage';
import {
  clearReactivation,
  readReactivation,
  saveReactivation,
} from '../../utils/reactivationSession';

const TOKEN = 'T'.repeat(43);
const USER = { id: 'u1', isVerified: true, profileCompleted: true, acceptedTerms: true, acceptedTermsAt: '2025-01-01' };

function apiError(status, code, details) {
  return { response: { status, data: { statusCode: status, code, details } } };
}

function withContext(overrides = {}) {
  saveReactivation({
    token: TOKEN,
    code: 'ACCOUNT_DEACTIVATED',
    allowedOperations: ['REACTIVATE', 'REQUEST_DELETION'],
    scheduledDeletionAt: null,
    suspendedUntil: null,
    indefinite: false,
    source: 'password',
    expiresAt: Date.now() + 9 * 60 * 1000,
    ...overrides,
  });
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/auth/reactivate']}>
      <AccountReactivationPage />
    </MemoryRouter>,
  );
}

const button = (name) => screen.getByRole('button', { name });

beforeEach(() => {
  vi.clearAllMocks();
  clearReactivation();
});

afterEach(() => {
  clearReactivation();
  vi.useRealTimers();
});

describe('AccountReactivationPage — entry states', () => {
  it('without a token shows the expired state and goes back to login', () => {
    renderPage();
    expect(screen.getByText('auth.reactivation.expired.title')).toBeTruthy();
    fireEvent.click(button('auth.reactivation.backToLogin'));
    expect(navigate).toHaveBeenCalledWith('/auth/login', { replace: true });
  });

  it('deactivated: offers restore and deletion', () => {
    withContext();
    renderPage();
    expect(screen.getByText('auth.reactivation.deactivated.title')).toBeTruthy();
    expect(button('auth.reactivation.restore')).toBeTruthy();
    expect(button('auth.reactivation.deleteInstead')).toBeTruthy();
  });

  it('pending deletion: shows the date and "cancel deletion", no delete option', () => {
    withContext({
      code: 'ACCOUNT_DELETION_PENDING',
      allowedOperations: ['REACTIVATE'],
      scheduledDeletionAt: '2027-01-05T10:00:00.000Z',
    });
    renderPage();
    expect(screen.getByText('auth.reactivation.pendingDeletion.title')).toBeTruthy();
    expect(screen.getByText(/auth\.reactivation\.pendingDeletion\.lead .*2027/)).toBeTruthy();
    expect(button('auth.reactivation.cancelDeletion')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'auth.reactivation.deleteInstead' })).toBeNull();
  });

  it('suspended: never offers restore (moderation is not lifted), only deletion', () => {
    withContext({ code: 'ACCOUNT_SUSPENDED', allowedOperations: ['REQUEST_DELETION'], indefinite: true });
    renderPage();
    expect(screen.getByText('auth.reactivation.suspended.title')).toBeTruthy();
    expect(screen.getByText('errors.ACCOUNT_SUSPENDED_INDEFINITE')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'auth.reactivation.restore' })).toBeNull();
    expect(button('auth.reactivation.deleteInstead')).toBeTruthy();
  });

  it('switches to the expired state when the token runs out', () => {
    vi.useFakeTimers();
    withContext({ expiresAt: Date.now() + 1000 });
    renderPage();
    expect(screen.getByText('auth.reactivation.deactivated.title')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(screen.getByText('auth.reactivation.expired.title')).toBeTruthy();
    expect(readReactivation()).toBeNull();
  });
});

describe('AccountReactivationPage — restore', () => {
  it('restores, starts the session only via completeReactivation and navigates', async () => {
    withContext();
    const data = { user: USER, accessToken: 'new-access', needsVerification: false };
    authApiMock.reactivate.mockResolvedValue(data);
    completeReactivation.mockResolvedValue({ ok: true, user: USER });
    renderPage();
    fireEvent.click(button('auth.reactivation.restore'));
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(authApiMock.reactivate).toHaveBeenCalledWith(TOKEN);
    expect(completeReactivation).toHaveBeenCalledWith(data);
    expect(toastMock.success).toHaveBeenCalledWith('auth.reactivation.success.restored');
  });

  it('pending deletion restore says the deletion was cancelled', async () => {
    withContext({ code: 'ACCOUNT_DELETION_PENDING', allowedOperations: ['REACTIVATE'] });
    authApiMock.reactivate.mockResolvedValue({ user: USER, accessToken: 'a' });
    completeReactivation.mockResolvedValue({ ok: true, user: USER });
    renderPage();
    fireEvent.click(button('auth.reactivation.cancelDeletion'));
    await waitFor(() =>
      expect(toastMock.success).toHaveBeenCalledWith('auth.reactivation.success.deletionCancelled'),
    );
  });

  it('ignores a double click (one request)', async () => {
    withContext();
    let resolve;
    authApiMock.reactivate.mockReturnValue(new Promise((r) => (resolve = r)));
    completeReactivation.mockResolvedValue({ ok: true, user: USER });
    renderPage();
    const btn = button('auth.reactivation.restore');
    fireEvent.click(btn);
    fireEvent.click(btn);
    await act(async () => resolve({ user: USER, accessToken: 'a' }));
    expect(authApiMock.reactivate).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['REACTIVATION_TOKEN_INVALID', 401, 'auth.reactivation.expired.title', 'auth.reactivation.expired.lead'],
    ['ACCOUNT_STATE_CHANGED', 409, 'auth.reactivation.expired.title', 'auth.reactivation.expired.stateChanged'],
    ['ACCOUNT_RESTORE_WINDOW_EXPIRED', 410, 'auth.reactivation.restoreGone.title', 'auth.reactivation.restoreGone.lead'],
    ['ACCOUNT_DELETED', 401, 'auth.reactivation.restoreGone.title', 'auth.reactivation.restoreGone.lead'],
    ['ACCOUNT_SUSPENDED', 401, 'auth.reactivation.suspended.title', 'errors.ACCOUNT_SUSPENDED'],
  ])('%s ends the flow without a session', async (code, status, title, lead) => {
    withContext();
    authApiMock.reactivate.mockRejectedValue(apiError(status, code));
    renderPage();
    fireEvent.click(button('auth.reactivation.restore'));
    await screen.findByText(title);
    expect(screen.getByText(lead)).toBeTruthy();
    expect(completeReactivation).not.toHaveBeenCalled();
    expect(readReactivation()).toBeNull();
  });

  it.each([
    ['503 lifecycle unavailable', apiError(503, 'ACCOUNT_LIFECYCLE_UNAVAILABLE')],
    ['429 rate limited', apiError(429, 'REAUTH_RATE_LIMITED', { retryAfterSeconds: 30 })],
    ['network error', { message: 'Network Error', code: 'ERR_NETWORK' }],
  ])('%s keeps the token and allows a retry', async (_label, err) => {
    withContext();
    authApiMock.reactivate.mockRejectedValueOnce(err).mockResolvedValueOnce({ user: USER, accessToken: 'a' });
    completeReactivation.mockResolvedValue({ ok: true, user: USER });
    renderPage();
    fireEvent.click(button('auth.reactivation.restore'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(readReactivation()?.token).toBe(TOKEN);
    expect(completeReactivation).not.toHaveBeenCalled();
    fireEvent.click(button('auth.reactivation.restore'));
    await waitFor(() => expect(completeReactivation).toHaveBeenCalledTimes(1));
    expect(authApiMock.reactivate).toHaveBeenCalledTimes(2);
  });
});

describe('AccountReactivationPage — lost restore response', () => {
  it.each([
    ['network error', { message: 'Network Error', code: 'ERR_NETWORK' }],
    ['502 from a proxy', apiError(502, '')],
  ])(
    '%s, then REACTIVATION_TOKEN_INVALID on retry → "account may already be restored", sign in normally',
    async (_label, err) => {
      withContext();
      authApiMock.reactivate
        .mockRejectedValueOnce(err)
        .mockRejectedValueOnce(apiError(401, 'REACTIVATION_TOKEN_INVALID'));
      renderPage();
      fireEvent.click(button('auth.reactivation.restore'));
      expect(await screen.findByRole('alert')).toBeTruthy();
      expect(readReactivation()?.token).toBe(TOKEN);

      fireEvent.click(button('auth.reactivation.restore'));
      await screen.findByText('auth.reactivation.maybeRestored.title');
      expect(screen.getByText('auth.reactivation.maybeRestored.lead')).toBeTruthy();
      expect(screen.queryByText('auth.reactivation.expired.title')).toBeNull();
      expect(completeReactivation).not.toHaveBeenCalled();
      expect(readReactivation()).toBeNull();

      fireEvent.click(button('auth.reactivation.backToLogin'));
      expect(navigate).toHaveBeenCalledWith('/auth/login', { replace: true });
    },
  );

  it('session could not be started from a successful response, retry gets REACTIVATION_TOKEN_INVALID → may be restored', async () => {
    withContext();
    authApiMock.reactivate
      .mockResolvedValueOnce({ user: USER, accessToken: 'a' })
      .mockRejectedValueOnce(apiError(401, 'REACTIVATION_TOKEN_INVALID'));
    completeReactivation.mockResolvedValueOnce({ ok: false, error: new Error('no session') });
    renderPage();
    fireEvent.click(button('auth.reactivation.restore'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    fireEvent.click(button('auth.reactivation.restore'));
    await screen.findByText('auth.reactivation.maybeRestored.title');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('a definite refusal before (429) keeps the usual "step expired" message for REACTIVATION_TOKEN_INVALID', async () => {
    withContext();
    authApiMock.reactivate
      .mockRejectedValueOnce(apiError(429, 'REAUTH_RATE_LIMITED', { retryAfterSeconds: 30 }))
      .mockRejectedValueOnce(apiError(401, 'REACTIVATION_TOKEN_INVALID'));
    renderPage();
    fireEvent.click(button('auth.reactivation.restore'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    fireEvent.click(button('auth.reactivation.restore'));
    await screen.findByText('auth.reactivation.expired.title');
    expect(screen.getByText('auth.reactivation.expired.lead')).toBeTruthy();
    expect(screen.queryByText('auth.reactivation.maybeRestored.title')).toBeNull();
  });
});

describe('AccountReactivationPage — deletion', () => {
  it('account with a password: confirm → deletion scheduled, no session', async () => {
    withContext();
    authApiMock.requestDeletionFromReactivation.mockResolvedValue({
      lifecycleState: 'PENDING_DELETION',
      scheduledDeletionAt: '2027-01-05T10:00:00.000Z',
    });
    renderPage();
    fireEvent.click(button('auth.reactivation.deleteInstead'));
    expect(screen.getByText('auth.reactivation.confirmDelete.title')).toBeTruthy();
    fireEvent.click(button('auth.reactivation.confirmDelete.submit'));
    await screen.findByText('auth.reactivation.scheduled.title');
    expect(authApiMock.requestDeletionFromReactivation).toHaveBeenCalledWith({
      reactivationToken: TOKEN,
      emailCode: undefined,
    });
    expect(screen.getByText(/auth\.reactivation\.scheduled\.lead .*2027/)).toBeTruthy();
    expect(completeReactivation).not.toHaveBeenCalled();
    expect(readReactivation()).toBeNull();
  });

  it('cancel on the confirmation returns to the overview without a request', () => {
    withContext();
    renderPage();
    fireEvent.click(button('auth.reactivation.deleteInstead'));
    fireEvent.click(button('auth.reactivation.confirmDelete.cancel'));
    expect(screen.getByText('auth.reactivation.deactivated.title')).toBeTruthy();
    expect(authApiMock.requestDeletionFromReactivation).not.toHaveBeenCalled();
  });

  it('account without a password (Google): email code step, resend cooldown, then deletion', async () => {
    withContext({ source: 'google' });
    authApiMock.requestDeletionFromReactivation
      .mockRejectedValueOnce(apiError(401, 'REAUTH_REQUIRED', { required: ['emailCode'] }))
      .mockRejectedValueOnce(apiError(401, 'INVALID_VERIFICATION_CODE'))
      .mockResolvedValueOnce({ lifecycleState: 'PENDING_DELETION', scheduledDeletionAt: '2027-01-05T10:00:00.000Z' });
    authApiMock.requestReactivationEmailCode.mockResolvedValue({ expiresInSec: 600 });
    renderPage();

    fireEvent.click(button('auth.reactivation.deleteInstead'));
    fireEvent.click(button('auth.reactivation.confirmDelete.submit'));
    await screen.findByText('auth.reactivation.emailCode.title');
    expect(authApiMock.requestReactivationEmailCode).not.toHaveBeenCalled();

    fireEvent.click(button('auth.reactivation.emailCode.send'));
    const input = await screen.findByLabelText('auth.reactivation.emailCode.label');
    expect(authApiMock.requestReactivationEmailCode).toHaveBeenCalledWith(TOKEN);
    expect(screen.getByRole('button', { name: /auth\.reactivation\.emailCode\.resendIn/ }).disabled).toBe(true);

    // Too short → local validation, no request.
    fireEvent.change(input, { target: { value: '12' } });
    fireEvent.click(button('auth.reactivation.emailCode.submit'));
    expect(screen.getByRole('alert').textContent).toContain('auth.reactivation.emailCode.required');
    expect(authApiMock.requestDeletionFromReactivation).toHaveBeenCalledTimes(1);

    // Wrong code → error, token kept, stays on the step.
    fireEvent.change(input, { target: { value: '000000' } });
    fireEvent.click(button('auth.reactivation.emailCode.submit'));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('INVALID_VERIFICATION_CODE'),
    );
    expect(readReactivation()?.token).toBe(TOKEN);

    fireEvent.change(input, { target: { value: '123456' } });
    fireEvent.click(button('auth.reactivation.emailCode.submit'));
    await screen.findByText('auth.reactivation.scheduled.title');
    expect(authApiMock.requestDeletionFromReactivation).toHaveBeenLastCalledWith({
      reactivationToken: TOKEN,
      emailCode: '123456',
    });
    expect(completeReactivation).not.toHaveBeenCalled();
  });

  it('expired email code (VERIFICATION_CODE_EXPIRED): error shown, token kept, stays on the step, no session', async () => {
    withContext({ source: 'google' });
    authApiMock.requestDeletionFromReactivation
      .mockRejectedValueOnce(apiError(401, 'REAUTH_REQUIRED', { required: ['emailCode'] }))
      .mockRejectedValueOnce(apiError(401, 'VERIFICATION_CODE_EXPIRED'));
    authApiMock.requestReactivationEmailCode.mockResolvedValueOnce({ expiresInSec: 600 });
    renderPage();

    fireEvent.click(button('auth.reactivation.deleteInstead'));
    fireEvent.click(button('auth.reactivation.confirmDelete.submit'));
    await screen.findByText('auth.reactivation.emailCode.title');
    fireEvent.click(button('auth.reactivation.emailCode.send'));
    const input = await screen.findByLabelText('auth.reactivation.emailCode.label');

    fireEvent.change(input, { target: { value: '111111' } });
    fireEvent.click(button('auth.reactivation.emailCode.submit'));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('VERIFICATION_CODE_EXPIRED'),
    );
    expect(authApiMock.requestDeletionFromReactivation).toHaveBeenLastCalledWith({
      reactivationToken: TOKEN,
      emailCode: '111111',
    });
    // Not a terminal error: same step, same one-time token, a new code can be requested; nothing scheduled.
    expect(screen.getByText('auth.reactivation.emailCode.title')).toBeTruthy();
    expect(screen.getByLabelText('auth.reactivation.emailCode.label')).toBeTruthy();
    expect(screen.getByRole('button', { name: /auth\.reactivation\.emailCode\.resend/ })).toBeTruthy();
    expect(readReactivation()?.token).toBe(TOKEN);
    expect(screen.queryByText('auth.reactivation.scheduled.title')).toBeNull();
    expect(screen.queryByText('auth.reactivation.expired.title')).toBeNull();
    expect(completeReactivation).not.toHaveBeenCalled();
  });

  it('resend cooldown from the server (429 VERIFICATION_RESEND_COOLDOWN)', async () => {
    withContext({ source: 'google' });
    authApiMock.requestDeletionFromReactivation.mockRejectedValueOnce(
      apiError(401, 'REAUTH_REQUIRED', { required: ['emailCode'] }),
    );
    authApiMock.requestReactivationEmailCode.mockRejectedValueOnce(
      apiError(429, 'VERIFICATION_RESEND_COOLDOWN', { retryAfterSeconds: 42 }),
    );
    renderPage();
    fireEvent.click(button('auth.reactivation.deleteInstead'));
    fireEvent.click(button('auth.reactivation.confirmDelete.submit'));
    await screen.findByText('auth.reactivation.emailCode.title');
    fireEvent.click(button('auth.reactivation.emailCode.send'));
    const cooldownBtn = await screen.findByRole('button', { name: /resendIn .*42/ });
    expect(cooldownBtn.disabled).toBe(true);
    expect(readReactivation()?.token).toBe(TOKEN);
  });

  it('deletion unavailable hides the delete option', async () => {
    withContext();
    authApiMock.requestDeletionFromReactivation.mockRejectedValue(apiError(403, 'ACCOUNT_DELETION_UNAVAILABLE'));
    renderPage();
    fireEvent.click(button('auth.reactivation.deleteInstead'));
    fireEvent.click(button('auth.reactivation.confirmDelete.submit'));
    await screen.findByText('auth.reactivation.deactivated.title');
    expect(screen.queryByRole('button', { name: 'auth.reactivation.deleteInstead' })).toBeNull();
    expect(button('auth.reactivation.restore')).toBeTruthy();
  });
});
