import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  list: vi.fn(),
  getUnreadCount: vi.fn(),
  markAsRead: vi.fn(),
  markAllAsRead: vi.fn(),
  getSettings: vi.fn(),
  updateSettings: vi.fn(),
}));
const navigate = vi.hoisted(() => vi.fn());
vi.mock('../../services/notificationsApi', () => ({ notificationsApi: api }));
vi.mock('../../services/subscriptionsApi', () => ({
  subscriptionsApi: { getFollowing: vi.fn().mockResolvedValue({ items: [] }) },
}));
vi.mock('../GlobalLoader/GlobalLoader', () => ({ default: () => <p>loading</p> }));
vi.mock('react-router-dom', async (original) => ({
  ...(await original()),
  useNavigate: () => navigate,
}));
vi.stubGlobal(
  'IntersectionObserver',
  class {
    observe() {}
    disconnect() {}
  }
);

const { initI18n } = await import('../../i18n');
const { mapNotification } = await import('../../services/notificationMapper');
const { useAuthStore } = await import('../../zustand/useAuthStore');
const { useNotificationsStore } = await import('../../zustand/useNotificationsStore');
const { default: Notifications } = await import('./Notifications');
const { default: NotificationBell } = await import('./NotificationBell');
const { default: NotificationSettings } = await import('./Settings/NotificationSettings');

const item = (n) => mapNotification({ readAt: null, eventAt: new Date().toISOString(), ...n });
const follow = item({
  id: 'f',
  type: 'FOLLOW',
  messageKey: 'newFollower',
  messageParams: { name: 'Ana' },
  actor: { id: 'u', firstName: 'Ana', username: 'ana' },
});
const warning = item({
  id: 'w',
  type: 'SYSTEM',
  actor: null,
  messageKey: 'moderationWarn',
  messageParams: { reason: 'Spam' },
  metadata: { moderation: 'warn', message: 'Spam' },
});
const page = (data) => ({ data, meta: { total: data.length } });
const open = () =>
  render(
    <MemoryRouter>
      <Notifications />
    </MemoryRouter>
  );

beforeAll(() => initI18n('en'));
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  api.getUnreadCount.mockResolvedValue({ count: 0 });
  api.markAsRead.mockResolvedValue();
  useNotificationsStore.getState().reset();
  useAuthStore.setState({ user: { id: 'me' } });
});

describe('the page', () => {
  it('shows a notification that arrives while it is open', async () => {
    api.list.mockResolvedValue(page([]));
    open();
    await screen.findByText('You have no notifications yet');
    act(() => void useNotificationsStore.getState().receive(follow));
    expect(screen.getByText('Ana started following you')).toBeTruthy();
  });

  it('a failed load is an error with Retry, not an empty list', async () => {
    api.list.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce(page([follow]));
    open();
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Could not load notifications'
    );
    expect(screen.queryByText('You have no notifications yet')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('Ana started following you');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('marks the active tab and filters by it', async () => {
    api.list.mockResolvedValue(page([follow, { ...warning, readAt: 'x' }]));
    open();
    await screen.findByText('Ana started following you');
    const unread = screen.getByRole('button', { name: 'Unread' });
    expect(screen.getByRole('button', { name: 'All', pressed: true }).className).toBe('active');
    fireEvent.click(unread);
    expect(unread.getAttribute('aria-pressed')).toBe('true');
    expect(unread.className).toBe('active');
    expect(screen.queryByText(/issued you a warning/)).toBeNull();
  });

  it('is opened from the keyboard: a link with the text, unread is said', async () => {
    api.list.mockResolvedValue(page([follow, warning]));
    open();
    const link = await screen.findByRole('link', { name: /unread.*Ana/i });
    link.focus();
    expect(document.activeElement).toBe(link);
    fireEvent.click(link); // the browser turns Enter on a link into a click
    await waitFor(() => expect(api.markAsRead).toHaveBeenCalledWith('f'));
    // Nothing to open: a button, not a link.
    expect(screen.getByRole('button', { name: /Spam/ })).toBeTruthy();
  });

  it('a warning: heading and reason, no author, opens nothing but is read', async () => {
    api.list.mockResolvedValue(page([warning]));
    open();
    fireEvent.click(
      await screen.findByText('The administration has issued you a warning. Reason: Spam')
    );
    expect(screen.getByText('Message from the administration')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Follow' })).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
    await waitFor(() => expect(api.markAsRead).toHaveBeenCalledWith('w'));
  });

  it('reads the list of the next account when it changes on the open page', async () => {
    api.list.mockResolvedValueOnce(page([follow])).mockResolvedValueOnce(page([warning]));
    open();
    await screen.findByText('Ana started following you');
    act(() => useAuthStore.setState({ user: { id: 'other' } }));
    await screen.findByText(/issued you a warning/);
    expect(screen.queryByText('Ana started following you')).toBeNull();
  });
});

it('the bell says what it is and how many are unread', () => {
  const { container } = render(<NotificationBell />);
  expect(screen.getByRole('button', { name: 'Notifications' })).toBeTruthy();
  act(() => useNotificationsStore.getState().setUnreadCount(120));
  expect(screen.getByRole('button', { name: 'Notifications, unread: 120' })).toBeTruthy();
  expect(container.querySelector('.notification-bell').className).toBe('notification-bell');
});

describe('settings', () => {
  const all = Object.fromEntries(
    [
      'follow',
      'like',
      'comment',
      'mention',
      'post',
      'system',
      'email',
      'push',
      'call',
      'messagePush',
    ].map((k) => [`${k}Notifications`, true])
  );

  it('only switches that change something, under their real names', async () => {
    api.getSettings.mockResolvedValue(all);
    render(<NotificationSettings />);
    await screen.findAllByRole('switch');
    expect(
      screen
        .getAllByRole('switch')
        .map((b) => document.getElementById(b.getAttribute('aria-labelledby')).textContent)
    ).toEqual([
      'Follows',
      'Likes',
      'Comments and replies',
      'Shares',
      'Live streams and group rooms',
    ]);
  });

  it('saves one switch and takes it back when that fails', async () => {
    api.getSettings.mockResolvedValue(all);
    api.updateSettings.mockRejectedValueOnce(new Error('down'));
    render(<NotificationSettings />);
    const shares = await screen.findByRole('switch', { name: 'Shares' });
    fireEvent.click(shares);
    expect(api.updateSettings).toHaveBeenCalledWith({ postNotifications: false });
    expect(shares.getAttribute('aria-checked')).toBe('false');
    await waitFor(() => expect(shares.getAttribute('aria-checked')).toBe('true'));
  });

  it('a failed load can be repeated and closed', async () => {
    const onClose = vi.fn();
    api.getSettings.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce(all);
    render(<NotificationSettings onClose={onClose} />);
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findAllByRole('switch')).toHaveLength(5);
  });
});
