import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getTotpStatus: vi.fn(),
  startTotpSetup: vi.fn(),
  confirmTotpSetup: vi.fn(),
  regenerateTotpBackup: vi.fn(),
  disableTotp: vi.fn(),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock('react-i18next', async (original) => ({
  ...(await original()),
  useTranslation: () => ({ t: (key) => key, i18n: { language: 'en' } }),
}));
vi.mock('sonner', () => ({ toast }));
vi.mock('../../services/auth', () => ({ authApi: api }));

import TwoFactorSettingsPage from './TwoFactorSettingsPage';

const KEY = 'settings.security.items.twoFactor';
const CODES = ['AAAA-1111', 'BBBB-2222'];
let enabled;

const renderPage = () =>
  render(
    <MemoryRouter>
      <TwoFactorSettingsPage />
    </MemoryRouter>,
  ).container;

const typeCode = (form, code) =>
  form.querySelectorAll('.mfa-otp-cells__cell').forEach((cell, i) => {
    fireEvent.change(cell, { target: { value: code[i] } });
  });

const settled = () => new Promise((resolve) => setTimeout(resolve, 50));

beforeEach(() => {
  enabled = false;
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  api.getTotpStatus.mockImplementation(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
    return { enabled, backupCodesRemaining: enabled ? 7 : 0, enrollmentAvailable: true };
  });
  api.startTotpSetup.mockResolvedValue({ otpauthUri: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP' });
  api.confirmTotpSetup.mockImplementation(async () => {
    enabled = true;
    return { backupCodes: CODES };
  });
  api.regenerateTotpBackup.mockResolvedValue({ backupCodes: CODES });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('backup codes after enabling 2FA', () => {
  const enable = async () => {
    const container = renderPage();
    fireEvent.click(await screen.findByText(`${KEY}.startSetup`));
    await waitFor(() => expect(container.querySelector('.two-factor__confirm-form')).toBeTruthy());
    const form = container.querySelector('.two-factor__confirm-form');
    typeCode(form, '123456');
    fireEvent.submit(form);
    await screen.findByText(CODES[0]);
    return container;
  };

  it('stay on screen until the user confirms they are saved', async () => {
    await enable();
    await waitFor(() => expect(api.getTotpStatus).toHaveBeenCalledTimes(2));
    await settled();
    CODES.forEach((code) => expect(screen.getByText(code)).toBeTruthy());
    expect(screen.queryByText(`${KEY}.enabledStatusTitle`)).toBeNull();

    fireEvent.click(screen.getByText(`${KEY}.backupDone`));
    expect(screen.getByText(`${KEY}.enabledStatusTitle`)).toBeTruthy();
    expect(screen.queryByText(CODES[0])).toBeNull();
  });

  it('stay on screen when the status cannot be loaded, and 2FA is still shown as on', async () => {
    api.confirmTotpSetup.mockImplementation(async () => {
      api.getTotpStatus.mockRejectedValue(new Error('network'));
      return { backupCodes: CODES };
    });
    await enable();
    await settled();
    expect(screen.getByText(CODES[0])).toBeTruthy();
    expect(toast.error).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText(`${KEY}.backupDone`));
    expect(screen.getByText(`${KEY}.enabledStatusTitle`)).toBeTruthy();
  });
});

describe('new backup codes', () => {
  const openForm = async () => {
    enabled = true;
    const container = renderPage();
    fireEvent.click(await screen.findByText(`${KEY}.regenerate`));
    return container.querySelector('.two-factor__regenerate-form');
  };
  const typePassword = (value) =>
    fireEvent.change(screen.getByLabelText(`${KEY}.passwordPlaceholder`), { target: { value } });

  it('sends the password with the code and shows the new codes', async () => {
    const form = await openForm();
    typeCode(form, '123456');
    typePassword('Secret123');
    fireEvent.submit(form);
    await screen.findByText(CODES[0]);
    expect(api.regenerateTotpBackup).toHaveBeenCalledWith({
      code: '123456',
      method: 'totp',
      password: 'Secret123',
    });
    await settled();
    expect(screen.getByText(CODES[1])).toBeTruthy();
  });

  it('works without a password (Google accounts) and with a backup code', async () => {
    const form = await openForm();
    fireEvent.change(form.querySelector('select'), { target: { value: 'backup' } });
    fireEvent.change(form.querySelector('.mfa-code-field__input'), { target: { value: 'CCCC-3333' } });
    fireEvent.submit(form);
    await screen.findByText(CODES[0]);
    expect(api.regenerateTotpBackup).toHaveBeenCalledWith({
      code: 'CCCC-3333',
      method: 'backup',
      password: undefined,
    });
  });

  it('a wrong code is explained in the user language, not with the server text', async () => {
    api.regenerateTotpBackup.mockRejectedValue({
      response: { status: 401, data: { code: 'MFA_INVALID_CODE', message: 'Invalid MFA code' } },
    });
    const form = await openForm();
    typeCode(form, '123456');
    fireEvent.submit(form);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('auth.mfa.errors.invalidCode'));
  });

  it('keeps the form open after an error, and sends nothing without a code or confirmation', async () => {
    const form = await openForm();
    fireEvent.submit(form);
    expect(toast.error).toHaveBeenCalledWith('auth.mfa.errors.codeRequired');

    typeCode(form, '123456');
    window.confirm.mockReturnValue(false);
    fireEvent.submit(form);
    expect(api.regenerateTotpBackup).not.toHaveBeenCalled();

    window.confirm.mockReturnValue(true);
    api.regenerateTotpBackup.mockRejectedValue(new Error('denied'));
    fireEvent.submit(form);
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2));
    expect(form.isConnected).toBe(true);
    expect(screen.queryByText(CODES[0])).toBeNull();
  });
});
