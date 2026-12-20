import { act, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  toast: vi.fn(),
  api: { list: vi.fn(), getUnreadCount: vi.fn(), markAsRead: vi.fn(), markAllAsRead: vi.fn() },
  socket: null,
}));
vi.mock('sonner', () => ({ toast: h.toast }));
vi.mock('../services/notificationsApi', () => ({ notificationsApi: h.api }));
vi.mock('../services/socket', () => ({
  connectSocket: () => h.socket,
  disconnectSocket: vi.fn(),
  setSocketReauthHandler: vi.fn(),
}));

const { initI18n } = await import('../i18n');
const { useAuthStore } = await import('../zustand/useAuthStore');
const { useNotificationsStore } = await import('../zustand/useNotificationsStore');
const { NotificationsSocketProvider } = await import('./NotificationsSocketProvider');

const store = () => useNotificationsStore.getState();
const emit = (event, payload) =>
  act(async () => {
    for (const fn of h.socket.handlers.get(event) ?? []) fn(payload);
  });
const like = (id, minute = 1, extra = {}) => ({
  id,
  type: 'LIKE',
  actor: { id: 'u', firstName: 'Ana' },
  messageKey: 'postLike',
  messageParams: { name: 'Ana' },
  body: 'Ана понравился ваш пост',
  readAt: null,
  eventAt: new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(),
  ...extra,
});
const envelope = (data) => ({
  userId: 'me',
  at: new Date().toISOString(),
  unreadCountApprox: 1,
  ...data,
});

beforeAll(() => initI18n('en'));
beforeEach(async () => {
  vi.clearAllMocks();
  const handlers = new Map();
  h.socket = {
    connected: true,
    handlers,
    on: (e, fn) => handlers.set(e, new Set([...(handlers.get(e) ?? []), fn])),
    off: (e, fn) => handlers.get(e)?.delete(fn),
  };
  h.api.getUnreadCount.mockResolvedValue({ count: 0 });
  h.api.list.mockResolvedValue({ data: [], meta: { total: 0 } });
  store().reset();
  useAuthStore.setState({ user: { id: 'me' }, token: 't', isAuthed: true, isAuthLoading: false });
  await act(async () => {
    render(
      <MemoryRouter initialEntries={['/notifications']}>
        <NotificationsSocketProvider />
      </MemoryRouter>
    );
  });
});

describe('NotificationsSocketProvider', () => {
  it('created: list, exact counter, one localized toast for repeated deliveries', async () => {
    await emit('notification.created', envelope({ notification: like('a'), unreadCountApprox: 3 }));
    await emit('notification.created', envelope({ notification: like('a'), unreadCountApprox: 3 }));
    expect(store().items).toHaveLength(1);
    expect(store().unreadCount).toBe(3);
    expect(h.toast.mock.calls).toEqual([['Ana liked your post']]);
  });

  it('a warning is announced with its heading and reason', async () => {
    await emit(
      'notification.created',
      envelope({
        notification: {
          id: 'w',
          type: 'SYSTEM',
          actor: null,
          messageKey: 'moderationWarn',
          messageParams: { reason: 'Spam' },
        },
      })
    );
    expect(h.toast).toHaveBeenCalledWith('Message from the administration', {
      description: 'The administration has issued you a warning. Reason: Spam',
    });
  });

  it('refresh: the list is read again and rows that are gone disappear, without a toast', async () => {
    h.api.list.mockResolvedValueOnce({
      data: [
        { id: 'a', eventAt: '2026-01-01' },
        { id: 'b', eventAt: '2026-01-01' },
      ],
      meta: { total: 2 },
    });
    await act(() => store().refresh());
    h.api.list.mockResolvedValueOnce({
      data: [{ id: 'b', eventAt: '2026-01-01' }],
      meta: { total: 1 },
    });
    await emit('notification.updated', envelope({ refresh: true, unreadCountApprox: 1 }));
    expect(store().items.map((n) => n.id)).toEqual(['b']);
    expect(store().unreadCount).toBe(1);
    expect(h.toast).not.toHaveBeenCalled();
  });

  it('read and read_all from another device', async () => {
    await emit(
      'notification.created',
      envelope({ notification: like('a', 1), unreadCountApprox: 1 })
    );
    await emit(
      'notification.created',
      envelope({ notification: like('b', 2), unreadCountApprox: 2 })
    );
    await emit(
      'notification.read',
      envelope({
        notificationId: 'a',
        notification: like('a', 1, { readAt: 'x' }),
        unreadCountApprox: 1,
      })
    );
    expect(store().items.map((n) => Boolean(n.readAt))).toEqual([false, true]);
    expect(store().unreadCount).toBe(1);
    await emit('notification.read_all', envelope({ unreadCountApprox: 0 }));
    expect(store().items.every((n) => n.readAt)).toBe(true);
    expect(store().unreadCount).toBe(0);
  });

  it('ignores an event for another account', async () => {
    await emit(
      'notification.created',
      envelope({ userId: 'someone', notification: like('a'), unreadCountApprox: 8 })
    );
    expect(store()).toMatchObject({ items: [], unreadCount: 0 });
    expect(h.toast).not.toHaveBeenCalled();
  });

  it('after a lost connection the counter and the open list are read again', async () => {
    await act(() => store().refresh());
    h.api.list.mockClear();
    h.api.getUnreadCount.mockClear().mockResolvedValue({ count: 5 });
    await emit('disconnect');
    await emit('connect');
    expect(h.api.list).toHaveBeenCalledTimes(1);
    expect(store().unreadCount).toBe(5);
  });
});
