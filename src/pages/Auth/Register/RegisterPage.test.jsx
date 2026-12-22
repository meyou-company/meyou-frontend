import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const prelaunchApi = vi.hoisted(() => ({
  status: vi.fn(),
  checkInvitation: vi.fn(),
  requestEarlyAccess: vi.fn(),
}));
const t = vi.hoisted(() => (key) => key);
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t, i18n: { language: 'uk', resolvedLanguage: 'uk' } }),
}));
vi.mock('../../../services/prelaunchApi', () => ({ prelaunchApi }));
vi.mock('../../../components/LanguageSwitcher/LanguageSwitcher', () => ({ default: () => null }));
vi.mock('../../../components/Auth/Register/RegisterForm', () => ({
  default: ({ invitation, onRegistrationRefused }) => (
    <div>
      <p>register form {invitation ? `${invitation.email} ${invitation.token}` : 'open'}</p>
      <button type="button" onClick={onRegistrationRefused}>
        refused
      </button>
    </div>
  ),
}));

const TOKEN = 'A'.repeat(43);
const apiError = (status, code) => ({ response: { status, data: { code } } });

/** A fresh module per test: the page remembers an invitation for the life of the tab. */
async function open(hash = '') {
  vi.resetModules();
  window.history.replaceState(null, '', `/auth/register${hash}`);
  const { default: RegisterPage } = await import('./RegisterPage');
  return render(
    <BrowserRouter>
      <RegisterPage />
    </BrowserRouter>,
  );
}

describe('RegisterPage: what the server mode shows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // The film has its own tests.
    sessionStorage.setItem('lunmeyo.prelaunchIntroSeen', '1');
  });
  afterEach(() => vi.useRealTimers());

  it('PUBLIC: the usual form', async () => {
    prelaunchApi.status.mockResolvedValue({ mode: 'PUBLIC', telegramUrl: null });
    await open();
    expect(await screen.findByText('register form open')).toBeTruthy();
  });

  it.each(['CLOSED', 'INVITE_ONLY'])('%s without an invitation: the pre-launch screen', async (mode) => {
    prelaunchApi.status.mockResolvedValue({ mode, telegramUrl: null });
    await open();
    expect(await screen.findByText('prelaunch.title')).toBeTruthy();
    expect(screen.queryByText(/register form/)).toBeNull();
    expect(screen.getByText('prelaunch.haveAccount').closest('a').getAttribute('href')).toBe(
      '/auth/login',
    );
    expect(screen.queryByText('prelaunch.telegram.button')).toBeNull();
  });

  it('shows Telegram only with a link from the server', async () => {
    prelaunchApi.status.mockResolvedValue({ mode: 'CLOSED', telegramUrl: 'https://t.me/example' });
    await open();
    const link = (await screen.findByText('prelaunch.telegram.button')).closest('a');
    expect(link.getAttribute('href')).toBe('https://t.me/example');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('INVITE_ONLY with a valid invitation: the form with its email, no token in the address', async () => {
    prelaunchApi.status.mockResolvedValue({ mode: 'INVITE_ONLY', telegramUrl: null });
    prelaunchApi.checkInvitation.mockResolvedValue({ email: 'a@example.test', name: null });
    await open(`#invite=${TOKEN}`);
    expect(await screen.findByText(`register form a@example.test ${TOKEN}`)).toBeTruthy();
    expect(window.location.href).not.toContain(TOKEN);
  });

  it('CLOSED does not open the form even for an invitation', async () => {
    prelaunchApi.status.mockResolvedValue({ mode: 'CLOSED', telegramUrl: null });
    await open(`#invite=${TOKEN}`);
    expect(await screen.findByText('prelaunch.invitation.closed')).toBeTruthy();
    expect(prelaunchApi.checkInvitation).not.toHaveBeenCalled();
  });

  it('says why a used or revoked invitation does not work', async () => {
    prelaunchApi.status.mockResolvedValue({ mode: 'INVITE_ONLY', telegramUrl: null });
    prelaunchApi.checkInvitation.mockRejectedValue(apiError(403, 'INVITATION_INVALID'));
    await open(`#invite=${TOKEN}`);
    expect(await screen.findByText('prelaunch.invitation.invalid')).toBeTruthy();
    expect(screen.queryByText('common.retry')).toBeNull();
  });

  it('a network failure is not called an invalid invitation and can be repeated', async () => {
    prelaunchApi.status.mockResolvedValue({ mode: 'INVITE_ONLY', telegramUrl: null });
    prelaunchApi.checkInvitation
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue({ email: 'a@example.test', name: null });
    await open(`#invite=${TOKEN}`);
    expect(await screen.findByText('prelaunch.invitation.checkFailed')).toBeTruthy();
    fireEvent.click(screen.getByText('common.retry'));
    expect(await screen.findByText(/register form a@example\.test/)).toBeTruthy();
  });

  it('an API without the route (404) keeps the usual form', async () => {
    prelaunchApi.status.mockRejectedValue(apiError(404));
    await open();
    expect(await screen.findByText('register form open')).toBeTruthy();
  });

  it('the server closed registration while the form was open', async () => {
    prelaunchApi.status
      .mockResolvedValueOnce({ mode: 'PUBLIC', telegramUrl: null })
      .mockResolvedValue({ mode: 'CLOSED', telegramUrl: null });
    await open();
    fireEvent.click(await screen.findByText('refused'));
    expect(await screen.findByText('prelaunch.title')).toBeTruthy();
  });

  describe('early-access request', () => {
    const email = () => document.querySelector('.prelaunchForm input[type=email]');
    const submit = () => fireEvent.submit(document.querySelector('.prelaunchForm'));
    beforeEach(async () => {
      prelaunchApi.status.mockResolvedValue({ mode: 'CLOSED', telegramUrl: null });
      await open();
      await screen.findByText('prelaunch.beFirst');
    });

    it('does not send a wrong address', () => {
      fireEvent.change(email(), { target: { value: 'nobody' } });
      submit();
      expect(screen.getByText('prelaunch.form.emailInvalid')).toBeTruthy();
      expect(prelaunchApi.requestEarlyAccess).not.toHaveBeenCalled();
    });

    it('shows success only after the server saved it; the news consent is off by default', async () => {
      let save;
      prelaunchApi.requestEarlyAccess.mockReturnValue(new Promise((r) => (save = r)));
      fireEvent.change(email(), { target: { value: ' a@example.test ' } });
      submit();
      await waitFor(() => expect(prelaunchApi.requestEarlyAccess).toHaveBeenCalled(), {
        timeout: 3000,
      });
      expect(screen.queryByText('prelaunch.success.title')).toBeNull();
      const sent = prelaunchApi.requestEarlyAccess.mock.calls[0][0];
      expect(sent).toMatchObject({
        email: 'a@example.test',
        language: 'uk',
        privacyAccepted: true,
        marketingConsent: false,
      });
      expect(Object.keys(sent)).not.toContain('password');
      save({ accepted: true });
      expect(await screen.findByText('prelaunch.success.title')).toBeTruthy();
      expect(screen.getByText('a@example.test')).toBeTruthy();
    });

    it.each([
      ['a failure', () => prelaunchApi.requestEarlyAccess.mockRejectedValue(new Error('down'))],
      ['an unclear answer', () => prelaunchApi.requestEarlyAccess.mockResolvedValue({})],
    ])('%s is an error, never a success; the address stays', async (_name, arrange) => {
      arrange();
      fireEvent.change(email(), { target: { value: 'a@example.test' } });
      submit();
      expect(await screen.findByRole('alert', {}, { timeout: 3000 })).toBeTruthy();
      expect(screen.queryByText('prelaunch.success.title')).toBeNull();
      expect(email().value).toBe('a@example.test');
    });
  });
});
