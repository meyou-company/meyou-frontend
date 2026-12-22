import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({
  verifyResetCode: vi.fn(),
  forgotPassword: vi.fn(),
  verifyEmailCode: vi.fn(),
  resendEmailCode: vi.fn(),
  user: { email: 'ada@example.com' },
}));
const verificationStatus = vi.hoisted(() => vi.fn());
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key) => key, i18n: { language: 'en' } }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// The pause after a letter is over.
vi.mock('../../hooks/useResendCooldown', () => ({
  useResendCooldown: () => ({
    secondsLeft: 0,
    isCoolingDown: false,
    start: vi.fn(),
    tryStartRequest: () => true,
    endRequest: vi.fn(),
  }),
}));
vi.mock('../../zustand/useAuthStore', () => ({ useAuthStore: (select) => select(store) }));
vi.mock('../../services/auth', () => ({ authApi: { verificationStatus } }));

import VerifyRegisterEmailForm from './VerifyRegisterEmailForm/VerifyRegisterEmailForm';
import VerifyResetCodeForm from './VerifyResetCodeForm/VerifyResetCodeForm';

const cells = () => screen.getAllByLabelText('auth.verify.digitAria');
const paste = (text) =>
  fireEvent.paste(cells()[0], { clipboardData: { getData: () => text } });

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('number of cells for emailed codes', () => {
  it('reset: six when the API sent six; the whole code is submitted', async () => {
    store.verifyResetCode.mockResolvedValue({ ok: true });
    const onSuccess = vi.fn();
    render(<VerifyResetCodeForm email="ada@example.com" codeLength={6} onSuccess={onSuccess} />);
    expect(cells()).toHaveLength(6);
    paste('048 213');
    fireEvent.click(screen.getByText('auth.verifyResetCode.submit'));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith('048213'));
  });

  it('reset: four with an API that does not send the length; a new letter may change it', async () => {
    store.forgotPassword.mockResolvedValue({ ok: true, codeLength: 6 });
    render(<VerifyResetCodeForm email="ada@example.com" />);
    expect(cells()).toHaveLength(4);
    fireEvent.click(screen.getByText('auth.verifyResetCode.resend'));
    await waitFor(() => expect(cells()).toHaveLength(6));
  });

  it('a code that lands in one cell at once (autofill) is spread; a digit over a filled cell replaces it', () => {
    render(<VerifyResetCodeForm email="ada@example.com" codeLength={6} />);
    fireEvent.change(cells()[0], { target: { value: '048213' } });
    expect(cells().map((c) => c.value).join('')).toBe('048213');
    fireEvent.change(cells()[1], { target: { value: '47' } });
    expect(cells().map((c) => c.value).join('')).toBe('078213');
    fireEvent.change(cells()[1], { target: { value: '' } });
    expect(cells().map((c) => c.value)).toEqual(['0', '', '8', '2', '1', '3']);
  });

  it('email confirmation: the length comes from the status, digits already typed stay', async () => {
    let answer;
    verificationStatus.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    render(<VerifyRegisterEmailForm />);
    expect(cells()).toHaveLength(4);
    paste('04');
    answer({ codeLength: 6 });
    await waitFor(() => expect(cells()).toHaveLength(6));
    expect(cells().map((c) => c.value).join('')).toBe('04');
  });

  it('email confirmation: status unavailable → four cells', async () => {
    verificationStatus.mockRejectedValue(new Error('500'));
    render(<VerifyRegisterEmailForm />);
    await waitFor(() => expect(verificationStatus).toHaveBeenCalled());
    expect(cells()).toHaveLength(4);
  });
});
