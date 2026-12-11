import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import BurgerMenu from './BurgerMenu';
import { useGuestPreviewStore } from '../../zustand/useGuestPreviewStore';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));
vi.mock('../../zustand/useAuthStore', () => ({
  useAuthStore: () => ({ user: { id: 'me', username: 'my-account' }, logout: vi.fn() }),
}));
vi.mock('../../zustand/useNotificationsStore', () => ({ useNotificationsStore: { getState: () => ({ reset: vi.fn() }) } }));
vi.mock('../../zustand/useLocaleStore', () => ({ useLocaleStore: selector => selector({ locale: 'ru' }) }));
vi.mock('../../zustand/useFeedbackStore', () => ({
  useFeedbackStore: selector => selector({ open: vi.fn(), unreadCount: 0, fetchUnreadCount: vi.fn() }),
}));
vi.mock('../../hooks/useMenuItems', () => ({
  useMenuItems: () => [{ id: 'guest', label: 'View as guest', icon: '/eye.svg' }],
  useLogoutItem: () => ({ label: 'Logout', icon: '/logout.svg' }),
  useCloseMenuItem: () => ({ label: 'Close', icon: '/close.svg' }),
}));
vi.mock('../ThemeToggleDark/ThemeToggleDark', () => ({ default: () => null }));
vi.mock('../UserAvatar/UserAvatar', () => ({ default: () => null }));

afterEach(() => { cleanup(); useGuestPreviewStore.getState().setEnabled(false); });
function LocationProbe() { const location = useLocation(); return <output data-testid="path">{location.pathname}</output>; }
function openAt(path) {
  const close = vi.fn();
  render(<MemoryRouter initialEntries={[path]}><LocationProbe /><BurgerMenu isOpen onClose={close} /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'View as guest' }));
  return close;
}

it('does not redirect another user profile to the signed-in account', () => {
  const close = openAt('/profile/another-user');
  expect(screen.getByTestId('path').textContent).toBe('/profile/another-user');
  expect(useGuestPreviewStore.getState()).toMatchObject({ enabled: true, profilePath: '/profile/another-user' });
  expect(close).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'View as guest' }));
  expect(screen.getByTestId('path').textContent).toBe('/profile/another-user');
  expect(useGuestPreviewStore.getState().enabled).toBe(false);
});

it('keeps the viewed owner when entering from their friends page', () => {
  openAt('/profile/another-user/friends');
  expect(screen.getByTestId('path').textContent).toBe('/profile/another-user');
});

it('still opens own public preview from a non-profile page', () => {
  openAt('/search');
  expect(screen.getByTestId('path').textContent).toBe('/profile');
  expect(useGuestPreviewStore.getState().profilePath).toBe('/profile');
});
