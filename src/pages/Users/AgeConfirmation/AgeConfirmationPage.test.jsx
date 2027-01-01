import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const profileApi = vi.hoisted(() => ({ confirmAge: vi.fn() }));
vi.mock('../../../services/profileApi', () => ({ profileApi }));

const { initI18n } = await import('../../../i18n');
const { useAuthStore } = await import('../../../zustand/useAuthStore');
const { useFeedbackStore } = await import('../../../zustand/useFeedbackStore');
const { default: ProfileGuard } = await import('../../../router/ProfileGuard');
const { default: AgeConfirmationPage } = await import('./AgeConfirmationPage');

const USER = {
  id: 'u1',
  isVerified: true,
  acceptedTerms: true,
  profileCompleted: true,
  ageConfirmedAt: null,
};
const logout = vi.fn();

const Here = () => <p data-testid="here">{useLocation().pathname}</p>;
const here = () => screen.getByTestId('here').textContent;

function open(path, user = USER) {
  useAuthStore.setState({ user, isAuthed: true, isAuthLoading: false, isSessionRecovering: false, logout });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ProfileGuard>
        <Here />
        <Routes>
          <Route path="/users/age-confirmation" element={<AgeConfirmationPage />} />
          <Route path="*" element={null} />
        </Routes>
      </ProfileGuard>
    </MemoryRouter>,
  );
}

beforeAll(() => initI18n('en'));
beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
});

describe('one-time 18+ confirmation', () => {
  it('asks an unconfirmed account, saves and returns to the page it opened', async () => {
    profileApi.confirmAge.mockResolvedValue({ user: { ageConfirmedAt: '2027-01-01T00:00:00.000Z' } });
    open('/messages');
    await waitFor(() => expect(here()).toBe('/users/age-confirmation'));

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('alert').textContent).toBe('Confirm that you are at least 18 years old');
    expect(profileApi.confirmAge).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(here()).toBe('/messages'));
    expect(profileApi.confirmAge).toHaveBeenCalledTimes(1);
    expect(useAuthStore.getState().user).toEqual({ ...USER, ageConfirmedAt: '2027-01-01T00:00:00.000Z' });
  });

  it('never asks a confirmed account, even by a direct link', async () => {
    open('/users/age-confirmation', { ...USER, ageConfirmedAt: '2026-01-01T00:00:00.000Z' });
    await waitFor(() => expect(here()).toBe('/profile'));
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('stays with an error when saving fails', async () => {
    profileApi.confirmAge.mockRejectedValue({ response: { status: 400, data: {} } });
    open('/users/age-confirmation');
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/\S/);
    expect(here()).toBe('/users/age-confirmation');
  });

  it('leaves support, account deletion and logout open', async () => {
    open('/users/age-confirmation');
    fireEvent.click(screen.getByRole('button', { name: 'Help / Support' }));
    expect(useFeedbackStore.getState().isOpen).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    await waitFor(() => expect(here()).toBe('/settings/security'));
  });

  it('logs out', async () => {
    logout.mockRejectedValue(new Error('offline'));
    open('/users/age-confirmation');
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(here()).toBe('/auth/login'));
  });
});
