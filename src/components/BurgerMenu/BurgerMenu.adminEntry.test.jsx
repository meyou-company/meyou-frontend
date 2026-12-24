import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BurgerMenu from './BurgerMenu';

/**
 * Regression (STAGE-02 G): the burger menu never offers an «Admin» entry, not even a disabled one, to a regular user,
 * a moderator, or while the account is still loading. The admin panel is reached at `/admin` only, where
 * `AdminLayout` checks the role and the server authorizes every request (role + 2FA).
 */
let auth = { user: null, isAuthLoading: true, isAuthed: false, logout: vi.fn() };
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));
vi.mock('../../zustand/useAuthStore', () => ({ useAuthStore: () => auth }));
vi.mock('../../zustand/useNotificationsStore', () => ({ useNotificationsStore: { getState: () => ({ reset: vi.fn() }) } }));
vi.mock('../../zustand/useLocaleStore', () => ({ useLocaleStore: selector => selector({ locale: 'uk' }) }));
vi.mock('../../zustand/useFeedbackStore', () => ({
  useFeedbackStore: selector => selector({ open: vi.fn(), unreadCount: 0, fetchUnreadCount: vi.fn() }),
}));
vi.mock('../ThemeToggleDark/ThemeToggleDark', () => ({ default: () => null }));
vi.mock('../UserAvatar/UserAvatar', () => ({ default: () => null }));

afterEach(cleanup);

const open = () => render(<MemoryRouter initialEntries={['/first-page']}><BurgerMenu isOpen onClose={vi.fn()} /></MemoryRouter>);
const adminEntries = () => [
  ...screen.queryAllByText(/admin/i),
  ...screen.queryAllByRole('button', { name: /admin/i }),
  ...screen.queryAllByRole('link', { name: /admin/i }),
  ...document.querySelectorAll('a[href^="/admin"]'),
];

describe('burger menu: no Admin entry', () => {
  it.each([
    ['USER', { id: 'u', username: 'regular', role: 'USER' }],
    ['MODERATOR', { id: 'm', username: 'moderator', role: 'MODERATOR' }],
    ['no role yet', { id: 'n', username: 'unknown' }],
  ])('%s: the entry is not rendered at all (not disabled, not hidden)', (_name, user) => {
    auth = { user, isAuthLoading: false, isAuthed: true, logout: vi.fn() };
    open();
    expect(screen.getByText('menu.security')).toBeTruthy();
    expect(adminEntries()).toHaveLength(0);
  });

  it('while the account is loading: no Admin entry, not even for a moment', () => {
    auth = { user: null, isAuthLoading: true, isAuthed: false, logout: vi.fn() };
    open();
    expect(adminEntries()).toHaveLength(0);
  });
});
