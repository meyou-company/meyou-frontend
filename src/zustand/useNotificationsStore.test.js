import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  list: vi.fn(),
  getUnreadCount: vi.fn(),
  markAsRead: vi.fn(),
  markAllAsRead: vi.fn(),
}));
vi.mock('../services/notificationsApi', () => ({ notificationsApi: api }));

const { useAuthStore } = await import('./useAuthStore');
const { useNotificationsStore } = await import('./useNotificationsStore');

const store = () => useNotificationsStore.getState();
const ids = () => store().items.map((n) => n.id);
const row = (id, minute, extra = {}) => ({
  id,
  rawType: 'LIKE',
  type: 'postLike',
  eventAt: new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(),
  readAt: null,
  isRead: false,
  ...extra,
});
const page = (data, total = data.length) => ({ data, meta: { total, page: 1, limit: 10 } });
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
};
const httpError = (status) => Object.assign(new Error('x'), { response: { status } });

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  useAuthStore.setState({ user: { id: 'me' } });
  store().reset();
});

const load = async (rows, total) => {
  api.list.mockResolvedValueOnce(page(rows, total));
  await store().refresh();
};

describe('socket events and the open list', () => {
  it('a new notification appears on top; a repeated delivery adds nothing', async () => {
    await load([row('a', 1)]);
    expect(store().receive(row('b', 2))).toBe(true);
    expect(store().receive(row('b', 2))).toBe(false);
    expect(ids()).toEqual(['b', 'a']);
  });

  it('a refreshed row moves to the top, unread again, also when it was not loaded', async () => {
    await load([row('a', 2), row('b', 1, { readAt: 'x', isRead: true })]);
    store().receive(row('b', 5));
    store().receive(row('old', 6));
    expect(ids()).toEqual(['old', 'b', 'a']);
    expect(store().items[1].readAt).toBeNull();
  });

  it('ignores an event older than the row it is about', async () => {
    await load([row('a', 5)]);
    store().receive(row('a', 1, { readAt: 'x' }));
    store().receiveRead('a', { readAt: 'x', eventAt: row('a', 1).eventAt });
    expect(store().items[0].readAt).toBeNull();
  });

  it('never puts Messenger rows into the list', () => {
    expect(store().receive(row('m', 1, { rawType: 'MESSAGE' }))).toBe(false);
    expect(ids()).toEqual([]);
  });

  it('read on another device: the row and the exact counter, without subtracting', async () => {
    await load([row('a', 1), row('b', 2)]);
    store().setUnreadCount(2);
    store().receiveRead('a', { readAt: 'now' });
    expect(store().unreadCount).toBe(2);
    store().setUnreadCount(1);
    store().receiveRead('a', { readAt: 'now' });
    expect(store().unreadCount).toBe(1);
    store().receiveReadAll(new Date().toISOString());
    expect(store().items.every((n) => n.readAt)).toBe(true);
  });
});

describe('late answers', () => {
  it('what happened while the list was on its way is kept', async () => {
    const first = deferred();
    api.list.mockReturnValueOnce(first.promise);
    const done = store().refresh();
    store().receive(row('new', 9));
    store().receive(row('a', 1));
    store().receiveRead('a', { readAt: 'now' });
    first.resolve(page([row('a', 1), row('b', 0)]));
    await done;
    expect(ids()).toEqual(['new', 'a', 'b']);
    expect(store().items[1].readAt).toBe('now');
  });

  it('"read all" during the request also covers the rows of the answer', async () => {
    const first = deferred();
    api.list.mockReturnValueOnce(first.promise);
    const done = store().refresh();
    store().receiveReadAll(new Date().toISOString());
    first.resolve(page([row('a', 1)]));
    await done;
    expect(store().items[0].readAt).toBeTruthy();
  });

  it('an unread-count answer older than a socket event is dropped', async () => {
    const answer = deferred();
    api.getUnreadCount.mockReturnValueOnce(answer.promise);
    const done = store().fetchUnreadCount(true);
    store().setUnreadCount(7);
    answer.resolve({ count: 3 });
    await done;
    expect(store().unreadCount).toBe(7);
  });

  it('"read again" during a request repeats it and never shows the first answer', async () => {
    const first = deferred();
    api.list.mockReturnValueOnce(first.promise).mockResolvedValueOnce(page([row('a', 1)]));
    const seen = [];
    const stop = useNotificationsStore.subscribe((s) => seen.push(s.items.map((n) => n.id)));
    const done = store().refresh();
    void store().syncList();
    first.resolve(page([row('a', 1), row('blocked', 2)]));
    await done;
    stop();
    expect(ids()).toEqual(['a']);
    expect(seen.flat()).not.toContain('blocked');
    expect(api.list).toHaveBeenCalledTimes(2);
  });
});

describe('rows that disappeared', () => {
  it('reads every loaded page again and drops what is gone', async () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(`n${i}`, 50 - i));
    const next = Array.from({ length: 5 }, (_, i) => row(`p${i}`, 20 - i));
    await load(rows, 15);
    expect(store().hasMore).toBe(true);
    api.list.mockResolvedValueOnce(page(next, 15));
    await store().loadMore();
    expect(api.list).toHaveBeenLastCalledWith({ page: 2, limit: 10 });
    expect(store().items).toHaveLength(15);
    expect(store().hasMore).toBe(false);

    const left = [...rows, ...next].filter((n) => n.id !== 'n3' && n.id !== 'p1');
    api.list.mockResolvedValueOnce(page(left));
    await store().syncList();
    expect(api.list).toHaveBeenLastCalledWith({ page: 1, limit: 20 });
    expect(ids()).toEqual(left.map((n) => n.id));
  });

  it('a next page requested before the list was read again is dropped', async () => {
    await load(
      Array.from({ length: 10 }, (_, i) => row(`n${i}`, 50 - i)),
      20
    );
    const more = deferred();
    api.list.mockReturnValueOnce(more.promise).mockResolvedValueOnce(page([row('n0', 50)]));
    const loading = store().loadMore();
    await store().syncList();
    more.resolve(page([row('gone', 1)], 20));
    await loading;
    expect(ids()).toEqual(['n0']);
    expect(store().loadingMore).toBe(false);
  });

  it('does not read a list nobody has opened, and forgets its rows', async () => {
    store().receive(row('a', 1));
    await store().syncList();
    expect(api.list).not.toHaveBeenCalled();
    expect(ids()).toEqual([]);
  });
});

describe('marking as read', () => {
  it('the event and the answer about one change count once', async () => {
    await load([row('a', 1), row('b', 2)]);
    store().setUnreadCount(2);
    api.markAsRead.mockImplementation(async () => {
      store().receiveRead('a', { readAt: 'now' });
      store().setUnreadCount(1);
    });
    await store().markAsRead('a');
    await store().markAsRead('a');
    expect(store().unreadCount).toBe(1);
    expect(api.markAsRead).toHaveBeenCalledTimes(1);
    expect(api.getUnreadCount).not.toHaveBeenCalled();
  });

  it('without a socket the counter is asked for, not calculated', async () => {
    await load([row('a', 1)]);
    store().setUnreadCount(5);
    api.markAsRead.mockResolvedValue();
    api.getUnreadCount.mockResolvedValue({ count: 3 });
    await store().markAsRead('a');
    expect(store().unreadCount).toBe(3);
  });

  it('a failure makes the row unread again; 404 reads the list again', async () => {
    await load([row('a', 1), row('b', 2)]);
    api.markAsRead.mockRejectedValueOnce(httpError(500));
    expect(await store().markAsRead('a')).toBe(false);
    expect(store().items.find((n) => n.id === 'a').readAt).toBeNull();

    api.markAsRead.mockRejectedValueOnce(httpError(404));
    api.list.mockResolvedValueOnce(page([row('b', 2)]));
    api.getUnreadCount.mockResolvedValue({ count: 1 });
    expect(await store().markAsRead('a')).toBe(true);
    expect(ids()).toEqual(['b']);
    expect(store().unreadCount).toBe(1);
  });

  it('"read all" does not cover what arrived during the request; a failure changes nothing', async () => {
    await load([row('a', 1)]);
    const answer = deferred();
    api.markAllAsRead.mockReturnValueOnce(answer.promise);
    const done = store().markAllAsRead();
    store().receive(row('new', 9));
    store().setUnreadCount(1);
    answer.resolve({ updated: 1 });
    await done;
    expect(store().items.map((n) => Boolean(n.readAt))).toEqual([false, true]);
    expect(store().unreadCount).toBe(1);

    api.markAllAsRead.mockRejectedValueOnce(httpError(500));
    expect(await store().markAllAsRead()).toBe(false);
    expect(store().unreadCount).toBe(1);
  });
});

describe('errors', () => {
  it('a failed first page is an error, not an empty list, and can be repeated', async () => {
    api.list.mockRejectedValueOnce(httpError(500));
    await store().refresh();
    expect(store()).toMatchObject({ error: 'list', loaded: false, loading: false });
    await load([row('a', 1)]);
    expect(store()).toMatchObject({ error: null, loaded: true });
  });

  it('a failed next page keeps the list', async () => {
    await load(
      Array.from({ length: 10 }, (_, i) => row(`n${i}`, 50 - i)),
      20
    );
    api.list.mockRejectedValueOnce(httpError(500));
    await store().loadMore();
    expect(store()).toMatchObject({ error: 'more', loadingMore: false, hasMore: true });
    expect(store().items).toHaveLength(10);
  });
});

describe('another account', () => {
  it.each([
    ['signing out', null],
    ['a sign-in over it', { id: 'other' }],
  ])('%s empties the store and drops answers on their way', async (_, user) => {
    await load([row('a', 1)]);
    store().setUnreadCount(4);
    const list = deferred();
    const count = deferred();
    api.list.mockReturnValueOnce(list.promise);
    api.getUnreadCount.mockReturnValueOnce(count.promise);
    const pending = [store().refresh(), store().fetchUnreadCount(true)];

    useAuthStore.setState({ user });
    expect(store()).toMatchObject({ items: [], unreadCount: 0, loaded: false });

    list.resolve(page([row('private', 1)]));
    count.resolve({ count: 9 });
    await Promise.all(pending);
    expect(store()).toMatchObject({ items: [], unreadCount: 0, loaded: false });
  });

  it('the new account does not wait for, or reuse, a request of the old one', async () => {
    api.getUnreadCount.mockReturnValueOnce(new Promise(() => {}));
    api.list.mockReturnValueOnce(new Promise(() => {}));
    void store().fetchUnreadCount();
    void store().refresh();
    useAuthStore.setState({ user: { id: 'other' } });
    api.getUnreadCount.mockResolvedValueOnce({ count: 2 });
    api.list.mockResolvedValueOnce(page([row('mine', 1)]));
    await Promise.all([store().fetchUnreadCount(), store().refresh()]);
    expect(store().unreadCount).toBe(2);
    expect(ids()).toEqual(['mine']);
  });

  it('a changed profile of the same account keeps the list', async () => {
    await load([row('a', 1)]);
    useAuthStore.setState({ user: { id: 'me', firstName: 'New' } });
    expect(ids()).toEqual(['a']);
  });
});
