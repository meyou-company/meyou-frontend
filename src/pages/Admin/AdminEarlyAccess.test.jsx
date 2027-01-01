import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const adminApi = vi.hoisted(() =>
  Object.fromEntries(
    [
      'getEarlyAccessStats',
      'listEarlyAccess',
      'deleteEarlyAccess',
      'inviteApplicants',
      'listBetaInvitations',
      'createBetaInvitation',
      'resendBetaInvitation',
      'revokeBetaInvitation',
    ].map((name) => [name, vi.fn()]),
  ),
);
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
const t = vi.hoisted(() => (key) => key);
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t, i18n: { language: 'uk', resolvedLanguage: 'uk' } }),
}));
vi.mock('sonner', () => ({ toast }));
vi.mock('../../services/adminApi', () => ({ adminApi }));

import AdminEarlyAccessPage from './AdminEarlyAccessPage';

const person = (id, over = {}) => ({
  id,
  email: `${id}@example.test`,
  name: null,
  language: 'uk',
  createdAt: '2026-12-22T10:00:00.000Z',
  confirmedAt: '2026-12-22T10:05:00.000Z',
  marketing: false,
  invitation: null,
  registration: 'NONE',
  ...over,
});
const invitation = (id, over = {}) => ({
  id,
  email: `${id}@example.test`,
  name: null,
  language: 'uk',
  status: 'PENDING',
  active: true,
  registration: 'NONE',
  createdAt: '2026-12-22T10:00:00.000Z',
  sentAt: '2026-12-22T10:00:00.000Z',
  expiresAt: '2026-12-29T10:00:00.000Z',
  ...over,
});
const box = (id) => screen.getByLabelText(new RegExp(`${id}@example`));

describe('AdminEarlyAccessPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    adminApi.getEarlyAccessStats.mockResolvedValue({
      total: 4,
      confirmed: 3,
      invited: 1,
      registered: 1,
      news: 0,
      registrationMode: 'CLOSED',
      telegramConfigured: false,
    });
    adminApi.listEarlyAccess.mockResolvedValue({
      items: [
        person('ready'),
        person('unconfirmed', { confirmedAt: null }),
        person('invited', { invitation: { id: 'i', status: 'PENDING', expiresAt: '' } }),
        person('expired', { invitation: { id: 'j', status: 'EXPIRED', expiresAt: '' } }),
        person('member', { registration: 'COMPLETED' }),
      ],
      total: 5,
    });
    adminApi.listBetaInvitations.mockResolvedValue({
      items: [invitation('live'), invitation('done', { status: 'ACCEPTED', active: false })],
      total: 2,
    });
  });

  it('only confirmed people without a live invitation or account can be ticked', async () => {
    render(<AdminEarlyAccessPage />);
    await screen.findByText('ready@example.test');
    expect(box('ready').disabled).toBe(false);
    expect(box('expired').disabled).toBe(false);
    for (const id of ['unconfirmed', 'invited', 'member']) expect(box(id).disabled).toBe(true);
    expect(screen.getByRole('note').textContent).toContain('admin.earlyAccess.mode.CLOSED');
    expect(screen.getByRole('note').textContent).toContain('telegramMissing');
  });

  it('sends letters only after a confirmed action, for 7 days by default', async () => {
    adminApi.inviteApplicants.mockResolvedValue({
      results: [
        { applicationId: 'ready', outcome: 'SENT' },
        { applicationId: 'expired', outcome: 'NOT_DELIVERED' },
      ],
    });
    // `act`: a loaded list clears the selection in an effect, which must be over before the first tick.
    await act(async () => render(<AdminEarlyAccessPage />));
    await screen.findByText('ready@example.test');
    const button = screen.getByTestId('early-access-invite');
    expect(button.disabled).toBe(true);
    fireEvent.click(box('ready'));
    fireEvent.click(box('expired'));
    window.confirm.mockReturnValueOnce(false);
    fireEvent.click(button);
    expect(adminApi.inviteApplicants).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() =>
      expect(adminApi.inviteApplicants).toHaveBeenCalledWith(['ready', 'expired'], 7),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    // A letter that did not leave is never reported as sent.
    expect(toast.error.mock.calls[0][0]).toContain('NOT_DELIVERED');
  });

  it('a wrong term turns sending off', async () => {
    render(<AdminEarlyAccessPage />);
    await screen.findByText('ready@example.test');
    fireEvent.click(box('ready'));
    for (const value of ['0', '61', '1.5', '']) {
      fireEvent.change(screen.getByRole('spinbutton'), { target: { value } });
      expect(screen.getByTestId('early-access-invite').disabled).toBe(true);
    }
  });

  it('resends and revokes only live invitations', async () => {
    adminApi.revokeBetaInvitation.mockResolvedValue({});
    adminApi.resendBetaInvitation.mockResolvedValue({ outcome: 'SENT' });
    render(<AdminEarlyAccessPage />);
    fireEvent.click(screen.getByText('admin.earlyAccess.tabs.invitations'));
    await screen.findByText('live@example.test');
    expect(screen.getAllByText('admin.earlyAccess.revoke')).toHaveLength(1);
    fireEvent.click(screen.getByText('admin.earlyAccess.resend'));
    await waitFor(() => expect(adminApi.resendBetaInvitation).toHaveBeenCalledWith('live', 7));
    await waitFor(() => expect(screen.getByText('admin.earlyAccess.revoke').disabled).toBe(false));
    fireEvent.click(screen.getByText('admin.earlyAccess.revoke'));
    await waitFor(() => expect(adminApi.revokeBetaInvitation).toHaveBeenCalledWith('live'));
  });
});
