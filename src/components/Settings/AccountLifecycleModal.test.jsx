import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiMock = vi.hoisted(() => ({
  run: vi.fn(),
  sendReauthCode: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key, opts) => (opts ? `${key} ${JSON.stringify(opts)}` : key),
    i18n: { language: 'en' },
  }),
}));
vi.mock('../Auth/MfaCodeField', () => ({
  default: ({ label, value, onChange, disabled }) => (
    <input aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock('../../services/accountLifecycleApi', () => ({
  accountLifecycleApi: apiMock,
  ACCOUNT_OPERATIONS: { DEACTIVATE: 'DEACTIVATE', REQUEST_DELETION: 'REQUEST_DELETION' },
}));
vi.mock('../../utils/getApiErrorMessage', () => ({
  getApiErrorCode: (err) => err?.response?.data?.code ?? (err?.response ? '' : 'NETWORK_ERROR'),
  getApiErrorMessage: (err, fallback) => `msg:${err?.response?.data?.code ?? fallback}`,
  getRetryAfterSeconds: (err) => err?.response?.data?.details?.retryAfterSeconds ?? null,
}));

import AccountLifecycleModal from './AccountLifecycleModal';

const P = 'settings.security.accountManagement';

function apiError(status, code, details) {
  return { response: { status, data: { statusCode: status, code, details } } };
}

const reauth = (required) => apiError(401, 'REAUTH_REQUIRED', { required });

function renderModal(operation = 'DEACTIVATE', props = {}) {
  const onClose = vi.fn();
  const onCompleted = vi.fn();
  render(
    <AccountLifecycleModal
      operation={operation}
      isOpen
      onClose={onClose}
      onCompleted={onCompleted}
      {...props}
    />,
  );
  return { onClose, onCompleted };
}

const button = (name) => screen.getByRole('button', { name });

beforeEach(() => {
  vi.clearAllMocks();
  apiMock.run.mockReset();
  apiMock.sendReauthCode.mockReset();
});

describe('AccountLifecycleModal — explanation', () => {
  it('deactivation: explains that it is temporary and restorable, nothing is sent before "Continue"', () => {
    renderModal('DEACTIVATE');
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(screen.getByText(`${P}.deactivate.modalTitle`)).toBeTruthy();
    expect(screen.getByText(`${P}.deactivate.pointRestore`)).toBeTruthy();
    expect(apiMock.run).not.toHaveBeenCalled();
  });

  it('deletion: explains the 30-day grace period and the final step', () => {
    renderModal('REQUEST_DELETION');
    expect(screen.getByText(`${P}.deletion.modalTitle`)).toBeTruthy();
    expect(screen.getByText(`${P}.deletion.pointGrace`)).toBeTruthy();
    expect(screen.getByText(`${P}.deletion.pointCancel`)).toBeTruthy();
    expect(screen.getByText(`${P}.deletion.pointFinal`)).toBeTruthy();
  });

  it('Cancel and Escape close the dialog without a request', () => {
    const { onClose } = renderModal();
    fireEvent.click(button(`${P}.cancel`));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(apiMock.run).not.toHaveBeenCalled();
  });

  it.each([
    ['DEACTIVATE', 'ACCOUNT_DEACTIVATION_UNAVAILABLE'],
    ['REQUEST_DELETION', 'ACCOUNT_DELETION_UNAVAILABLE'],
  ])('%s with the feature switched off: error, never a success', async (operation, code) => {
    apiMock.run.mockRejectedValue(apiError(403, code));
    const { onCompleted } = renderModal(operation);
    fireEvent.click(button(`${P}.continue`));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain(code));
    expect(onCompleted).not.toHaveBeenCalled();
    expect(apiMock.run).toHaveBeenCalledWith(operation, {});
  });
});

describe('AccountLifecycleModal — identity confirmation', () => {
  it('password account: asks exactly for the password, then completes', async () => {
    apiMock.run
      .mockRejectedValueOnce(reauth(['password']))
      .mockResolvedValueOnce({ lifecycleState: 'DEACTIVATED', deactivatedAt: '2026-12-06T10:00:00Z' });
    const { onCompleted } = renderModal('DEACTIVATE');
    fireEvent.click(button(`${P}.continue`));
    const pw = await screen.findByLabelText(`${P}.identity.passwordLabel`);
    expect(screen.queryByText(`${P}.identity.emailCodeLead`)).toBeNull();
    expect(screen.queryByText(`${P}.identity.mfaLead`)).toBeNull();

    // Empty password → local validation, no request.
    fireEvent.click(button(`${P}.deactivate.submit`));
    expect(screen.getByRole('alert').textContent).toContain(`${P}.identity.fillAll`);
    expect(apiMock.run).toHaveBeenCalledTimes(1);

    fireEvent.change(pw, { target: { value: 'secret-pw' } });
    fireEvent.click(button(`${P}.deactivate.submit`));
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
    expect(apiMock.run).toHaveBeenLastCalledWith('DEACTIVATE', {
      password: 'secret-pw',
      emailCode: undefined,
      mfaCode: undefined,
      mfaMethod: undefined,
    });
    expect(onCompleted).toHaveBeenCalledWith('DEACTIVATE', {
      lifecycleState: 'DEACTIVATED',
      deactivatedAt: '2026-12-06T10:00:00Z',
    });
  });

  it('wrong password: a clear error, no success, can retry', async () => {
    apiMock.run
      .mockRejectedValueOnce(reauth(['password']))
      .mockRejectedValueOnce(apiError(401, 'INVALID_CREDENTIALS'))
      .mockResolvedValueOnce({ lifecycleState: 'PENDING_DELETION', scheduledDeletionAt: '2027-01-05T10:00:00Z' });
    const { onCompleted } = renderModal('REQUEST_DELETION');
    fireEvent.click(button(`${P}.continue`));
    const pw = await screen.findByLabelText(`${P}.identity.passwordLabel`);
    fireEvent.change(pw, { target: { value: 'wrong' } });
    fireEvent.click(button(`${P}.deletion.submit`));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe(`${P}.errors.wrongPassword`),
    );
    expect(onCompleted).not.toHaveBeenCalled();
    fireEvent.change(pw, { target: { value: 'right' } });
    fireEvent.click(button(`${P}.deletion.submit`));
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
  });

  it('2FA account: password + TOTP; a wrong TOTP clears the code; backup code method is sent as "backup"', async () => {
    apiMock.run
      .mockRejectedValueOnce(reauth(['password', 'mfaCode']))
      .mockRejectedValueOnce(apiError(401, 'MFA_INVALID_CODE'))
      .mockResolvedValueOnce({ lifecycleState: 'DEACTIVATED' });
    const { onCompleted } = renderModal('DEACTIVATE');
    fireEvent.click(button(`${P}.continue`));
    fireEvent.change(await screen.findByLabelText(`${P}.identity.passwordLabel`), {
      target: { value: 'pw' },
    });
    const totp = screen.getByLabelText(`${P}.identity.mfaCodeLabel`);

    // Without the second factor nothing is sent (no MFA bypass from the client either).
    fireEvent.click(button(`${P}.deactivate.submit`));
    expect(screen.getByRole('alert').textContent).toContain(`${P}.identity.fillAll`);
    expect(apiMock.run).toHaveBeenCalledTimes(1);

    fireEvent.change(totp, { target: { value: '111111' } });
    fireEvent.click(button(`${P}.deactivate.submit`));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe(`${P}.errors.wrongMfaCode`),
    );
    expect(screen.getByLabelText(`${P}.identity.mfaCodeLabel`).value).toBe('');

    fireEvent.click(button(`${P}.identity.mfaMethodBackup`));
    fireEvent.change(screen.getByLabelText(`${P}.identity.backupCodeLabel`), {
      target: { value: 'abcd-efgh' },
    });
    fireEvent.click(button(`${P}.deactivate.submit`));
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
    expect(apiMock.run).toHaveBeenLastCalledWith('DEACTIVATE', {
      password: 'pw',
      emailCode: undefined,
      mfaCode: 'abcd-efgh',
      mfaMethod: 'backup',
    });
  });

  it('account without a password: email code (send, cooldown, wrong / expired code), then completes', async () => {
    apiMock.run
      .mockRejectedValueOnce(reauth(['emailCode']))
      .mockRejectedValueOnce(apiError(401, 'INVALID_VERIFICATION_CODE'))
      .mockRejectedValueOnce(apiError(401, 'VERIFICATION_CODE_EXPIRED'))
      .mockResolvedValueOnce({ lifecycleState: 'PENDING_DELETION', scheduledDeletionAt: '2027-01-05T10:00:00Z' });
    apiMock.sendReauthCode.mockResolvedValue({ expiresInSec: 600 });
    const { onCompleted } = renderModal('REQUEST_DELETION');
    fireEvent.click(button(`${P}.continue`));
    await screen.findByText(`${P}.identity.emailCodeLead`);
    expect(screen.queryByLabelText(`${P}.identity.passwordLabel`)).toBeNull();

    fireEvent.click(button(`${P}.identity.sendCode`));
    const input = await screen.findByLabelText(`${P}.identity.emailCodeLabel`);
    expect(apiMock.sendReauthCode).toHaveBeenCalledWith('REQUEST_DELETION');
    expect(screen.getByRole('button', { name: /identity\.resendIn/ }).disabled).toBe(true);

    fireEvent.change(input, { target: { value: '000000' } });
    fireEvent.click(button(`${P}.deletion.submit`));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('INVALID_VERIFICATION_CODE'),
    );
    expect(input.value).toBe('');

    fireEvent.change(input, { target: { value: '111111' } });
    fireEvent.click(button(`${P}.deletion.submit`));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('VERIFICATION_CODE_EXPIRED'),
    );
    expect(onCompleted).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '123456' } });
    fireEvent.click(button(`${P}.deletion.submit`));
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
    expect(apiMock.run).toHaveBeenLastCalledWith('REQUEST_DELETION', {
      password: undefined,
      emailCode: '123456',
      mfaCode: undefined,
      mfaMethod: undefined,
    });
  });

  it('server resend cooldown (429) is shown and respected', async () => {
    apiMock.run.mockRejectedValueOnce(reauth(['emailCode']));
    apiMock.sendReauthCode.mockRejectedValueOnce(
      apiError(429, 'VERIFICATION_RESEND_COOLDOWN', { retryAfterSeconds: 42 }),
    );
    renderModal('DEACTIVATE');
    fireEvent.click(button(`${P}.continue`));
    fireEvent.click(await screen.findByRole('button', { name: `${P}.identity.sendCode` }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /"seconds":42/ }).disabled).toBe(true),
    );
  });

  it('server asks for more (2FA switched on meanwhile): the missing field appears, no success', async () => {
    apiMock.run
      .mockRejectedValueOnce(reauth(['password']))
      .mockRejectedValueOnce(reauth(['password', 'mfaCode']));
    const { onCompleted } = renderModal('DEACTIVATE');
    fireEvent.click(button(`${P}.continue`));
    fireEvent.change(await screen.findByLabelText(`${P}.identity.passwordLabel`), {
      target: { value: 'pw' },
    });
    fireEvent.click(button(`${P}.deactivate.submit`));
    await screen.findByLabelText(`${P}.identity.mfaCodeLabel`);
    expect(screen.getByRole('alert').textContent).toContain(`${P}.identity.fillAll`);
    expect(onCompleted).not.toHaveBeenCalled();
  });

  it.each([
    ['429 rate limited', apiError(429, 'REAUTH_RATE_LIMITED', { retryAfterSeconds: 60 })],
    ['409 state changed', apiError(409, 'ACCOUNT_STATE_CHANGED')],
    ['503 unavailable', apiError(503, 'ACCOUNT_LIFECYCLE_UNAVAILABLE')],
    ['network error', { message: 'Network Error', code: 'ERR_NETWORK' }],
  ])('%s: error shown, dialog stays open, no success', async (_label, err) => {
    apiMock.run.mockRejectedValueOnce(reauth(['password'])).mockRejectedValueOnce(err);
    const { onCompleted, onClose } = renderModal('REQUEST_DELETION');
    fireEvent.click(button(`${P}.continue`));
    fireEvent.change(await screen.findByLabelText(`${P}.identity.passwordLabel`), {
      target: { value: 'pw' },
    });
    fireEvent.click(button(`${P}.deletion.submit`));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(onCompleted).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('a double click sends one request; the dialog cannot be closed while it runs', async () => {
    let resolve;
    apiMock.run
      .mockRejectedValueOnce(reauth(['password']))
      .mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const { onCompleted, onClose } = renderModal('DEACTIVATE');
    fireEvent.click(button(`${P}.continue`));
    fireEvent.change(await screen.findByLabelText(`${P}.identity.passwordLabel`), {
      target: { value: 'pw' },
    });
    const form = screen.getByLabelText(`${P}.identity.passwordLabel`).closest('form');
    fireEvent.submit(form);
    fireEvent.submit(form);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => resolve({ lifecycleState: 'DEACTIVATED' }));
    expect(apiMock.run).toHaveBeenCalledTimes(2);
    expect(onCompleted).toHaveBeenCalledTimes(1);
  });
});

describe('AccountLifecycleModal — password visibility', () => {
  async function toPasswordStep(operation) {
    apiMock.run.mockRejectedValueOnce(reauth(['password']));
    const utils = renderModal(operation);
    fireEvent.click(button(`${P}.continue`));
    const input = await screen.findByLabelText(`${P}.identity.passwordLabel`);
    return { ...utils, input };
  }

  it.each(['DEACTIVATE', 'REQUEST_DELETION'])(
    '%s: hidden by default; the eye shows and hides it without clearing or submitting',
    async (operation) => {
      const { input } = await toPasswordStep(operation);
      expect(input.getAttribute('type')).toBe('password');
      fireEvent.change(input, { target: { value: 'secret-1' } });

      fireEvent.click(button('auth.common.showPassword'));
      expect(input.getAttribute('type')).toBe('text');
      expect(input.value).toBe('secret-1');
      expect(button('auth.common.hidePassword').getAttribute('aria-pressed')).toBe('true');

      fireEvent.click(button('auth.common.hidePassword'));
      expect(input.getAttribute('type')).toBe('password');
      expect(input.value).toBe('secret-1');
      expect(apiMock.run).toHaveBeenCalledTimes(1); // only the preflight, the toggle never submits
    },
  );

  it('closing and reopening the dialog hides the password again', async () => {
    apiMock.run.mockRejectedValue(reauth(['password']));
    const props = { operation: 'DEACTIVATE', onClose: vi.fn(), onCompleted: vi.fn() };
    const view = render(<AccountLifecycleModal {...props} isOpen />);
    fireEvent.click(button(`${P}.continue`));
    fireEvent.click(await screen.findByRole('button', { name: 'auth.common.showPassword' }));
    expect(screen.getByLabelText(`${P}.identity.passwordLabel`).getAttribute('type')).toBe('text');

    view.rerender(<AccountLifecycleModal {...props} isOpen={false} />);
    view.rerender(<AccountLifecycleModal {...props} isOpen />);
    fireEvent.click(button(`${P}.continue`));
    const input = await screen.findByLabelText(`${P}.identity.passwordLabel`);
    expect(input.getAttribute('type')).toBe('password');
    expect(input.value).toBe('');
  });
});
