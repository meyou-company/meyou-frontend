import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const passwordApi = vi.hoisted(() => ({ checkResetLink: vi.fn(), resetPasswordByLink: vi.fn(), resetPassword: vi.fn() }));
vi.mock('react-i18next', async (original) => ({
  ...(await original()),
  useTranslation: () => ({ t: (key) => key, i18n: { language: 'en' } }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../../services/passwordApi', () => ({ passwordApi }));

import ResetLinkPage from './ResetLinkPage';

const TOKEN = 'Tok_en-123';
const invalid = { response: { status: 400, data: { code: 'RESET_LINK_INVALID' } } };
let place;
function Place() {
  const location = useLocation();
  useEffect(() => {
    place = location;
  }, [location]);
  return null;
}
const open = (hash = `#token=${TOKEN}`) =>
  render(
    <MemoryRouter initialEntries={[`/auth/reset/link${hash}`]}>
      <Place />
      <Routes>
        <Route path="/auth/reset/link" element={<ResetLinkPage />} />
        <Route path="*" element={<p>elsewhere</p>} />
      </Routes>
    </MemoryRouter>,
  );
const field = (name) => document.querySelector(`input[name="${name}"]`);
const save = () => {
  fireEvent.change(field('password'), { target: { value: 'Changed1Pass' } });
  fireEvent.change(field('confirmPassword'), { target: { value: 'Changed1Pass' } });
  fireEvent.click(screen.getByText('auth.resetPassword.submit'));
};
const agent = (value) => vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(value);

beforeEach(() => {
  passwordApi.checkResetLink.mockResolvedValue({ valid: true });
  passwordApi.resetPasswordByLink.mockResolvedValue({ message: 'ok' });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('link from the password-reset letter', () => {
  it('opening only checks; the token leaves the address bar and storage; saving uses it', async () => {
    open();
    await screen.findByText('auth.resetPassword.submit');
    expect(place.hash).toBe('');
    expect(JSON.stringify([{ ...sessionStorage }, { ...localStorage }, place])).not.toContain(TOKEN);
    expect(passwordApi.checkResetLink).toHaveBeenCalledWith(TOKEN);
    expect(passwordApi.resetPasswordByLink).not.toHaveBeenCalled();

    save();
    await waitFor(() => expect(place.pathname).toBe('/auth/login'));
    expect(passwordApi.resetPasswordByLink).toHaveBeenCalledWith({ token: TOKEN, newPassword: 'Changed1Pass' });
    expect(passwordApi.resetPassword).not.toHaveBeenCalled();
  });

  it.each([['expired or used', undefined], ['no token', '']])('%s: explains and offers a new letter', async (_n, hash) => {
    passwordApi.checkResetLink.mockRejectedValue(invalid);
    open(hash);
    await screen.findByText('auth.resetLink.invalidText');
    fireEvent.click(screen.getByText('auth.resetLink.requestNew'));
    expect(place.pathname).toBe('/auth/forgot-password');
  });

  it('used in the meantime: the form gives way to the explanation', async () => {
    passwordApi.resetPasswordByLink.mockRejectedValue(invalid);
    open();
    await screen.findByText('auth.resetPassword.submit');
    save();
    await screen.findByText('auth.resetLink.invalidText');
  });

  it('no connection is not shown as an invalid link; it can be retried', async () => {
    passwordApi.checkResetLink.mockRejectedValueOnce(new Error('Network Error'));
    open();
    fireEvent.click(await screen.findByText('auth.resetLink.retry'));
    await screen.findByText('auth.resetPassword.submit');
  });

  it('phone: offers the app and keeps the form; computer: no app link', async () => {
    agent('Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)');
    open();
    const link = await screen.findByText('auth.resetLink.openInApp');
    expect(link.getAttribute('href')).toBe(`lunmeyo://auth/reset/link#token=${TOKEN}`);
    expect(screen.getByText('auth.resetPassword.submit')).toBeTruthy();
    cleanup();
    agent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)');
    open();
    await screen.findByText('auth.resetPassword.submit');
    expect(screen.queryByText('auth.resetLink.openInApp')).toBeNull();
  });
});
