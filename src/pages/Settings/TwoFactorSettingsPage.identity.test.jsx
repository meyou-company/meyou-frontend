import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getTotpStatus: vi.fn(),
  startTotpSetup: vi.fn(),
  sendTotpSetupCode: vi.fn(),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock('react-i18next', async (original) => ({
  ...(await original()),
  useTranslation: () => ({ t: (key) => key, i18n: { language: 'en' } }),
}));
vi.mock('sonner', () => ({ toast }));
vi.mock('../../services/auth', () => ({ authApi: api }));

import TwoFactorSettingsPage from './TwoFactorSettingsPage';

const START = 'settings.security.items.twoFactor.startSetup';
const ID = 'settings.security.accountManagement';
const SETUP = { otpauthUri: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP' };
const refusal = (status, code, details) => ({ response: { status, data: { code, details } } });
const asks = (required) => refusal(401, 'REAUTH_REQUIRED', { required: [required] });

const open = async () => {
  const { container } = render(
    <MemoryRouter>
      <TwoFactorSettingsPage />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByText(START));
  return container;
};
const form = (container) => container.querySelector('.two-factor__identity-form');
const scanStep = (container) =>
  waitFor(() => expect(container.querySelector('.two-factor__confirm-form')).toBeTruthy());

beforeEach(() => {
  vi.clearAllMocks();
  api.startTotpSetup.mockReset();
  api.sendTotpSetupCode.mockReset();
  api.getTotpStatus.mockResolvedValue({ enabled: false, backupCodesRemaining: 0, enrollmentAvailable: true });
});
afterEach(cleanup);

describe('identity confirmation before 2FA setup', () => {
  it('an API without the confirmation starts at once', async () => {
    api.startTotpSetup.mockResolvedValue(SETUP);
    const container = await open();
    await scanStep(container);
    expect(form(container)).toBeNull();
  });

  it('password: a wrong one stays on the form, the right one opens the setup', async () => {
    api.startTotpSetup
      .mockRejectedValueOnce(asks('password'))
      .mockRejectedValueOnce(refusal(401, 'INVALID_CREDENTIALS'))
      .mockResolvedValueOnce(SETUP);
    const container = await open();
    const input = await screen.findByLabelText(`${ID}.identity.passwordLabel`);

    fireEvent.submit(form(container));
    expect(screen.getByRole('alert').textContent).toBe(`${ID}.identity.fillAll`);
    expect(api.startTotpSetup).toHaveBeenCalledTimes(1);

    fireEvent.change(input, { target: { value: 'Wrong123' } });
    fireEvent.submit(form(container));
    await screen.findByText(`${ID}.errors.wrongPassword`);
    expect(input.value).toBe('');

    fireEvent.change(input, { target: { value: 'Right123' } });
    fireEvent.submit(form(container));
    await scanStep(container);
    expect(api.startTotpSetup).toHaveBeenLastCalledWith({ password: 'Right123' });
    expect(api.sendTotpSetupCode).not.toHaveBeenCalled();
  });

  it('Google account: sends the email code, then starts the setup with it', async () => {
    api.startTotpSetup.mockRejectedValueOnce(asks('emailCode')).mockResolvedValueOnce(SETUP);
    api.sendTotpSetupCode.mockResolvedValue({ expiresInSec: 600 });
    const container = await open();
    fireEvent.click(await screen.findByText(`${ID}.identity.sendCode`));
    await screen.findByText(`${ID}.identity.codeSent`);
    expect(screen.getByText(`${ID}.identity.resendIn`).disabled).toBe(true);
    container.querySelectorAll('.mfa-otp-cells__cell').forEach((cell, i) => {
      fireEvent.change(cell, { target: { value: '123456'[i] } });
    });
    fireEvent.submit(form(container));
    await scanStep(container);
    expect(api.startTotpSetup).toHaveBeenLastCalledWith({ emailCode: '123456' });
  });

  it('a code sent a moment ago can still be entered', async () => {
    api.startTotpSetup.mockRejectedValueOnce(asks('emailCode'));
    api.sendTotpSetupCode.mockRejectedValue(
      refusal(429, 'VERIFICATION_RESEND_COOLDOWN', { retryAfterSeconds: 20 }),
    );
    const container = await open();
    fireEvent.click(await screen.findByText(`${ID}.identity.sendCode`));
    await waitFor(() => expect(container.querySelector('.mfa-otp-cells__cell')).toBeTruthy());
  });

  it('cancel goes back; other refusals do not ask for an identity', async () => {
    api.startTotpSetup
      .mockRejectedValueOnce(asks('password'))
      .mockRejectedValueOnce(refusal(503, 'MFA_UNAVAILABLE'));
    const container = await open();
    fireEvent.click(await screen.findByText('common.cancel'));
    fireEvent.click(screen.getByText(START));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(form(container)).toBeNull();
  });
});
