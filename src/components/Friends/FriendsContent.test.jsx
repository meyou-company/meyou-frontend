import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getConnections: vi.fn(),
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
  getFollowing: vi.fn(),
}));
const toastError = vi.hoisted(() => vi.fn());

vi.mock('react-i18next', () => {
  const value = { t: (key) => key, i18n: { language: 'en' } };
  return { useTranslation: () => value };
});
vi.mock('../../services/subscriptionsApi', () => ({ subscriptionsApi: api }));
vi.mock('../../utils/getApiErrorMessage', () => ({ getApiErrorMessage: () => 'reason' }));
vi.mock('sonner', () => ({ toast: { error: toastError } }));

import FriendsContent from './FriendsContent';
import { usePresenceStore } from '../../zustand/usePresenceStore';

const observers = new Set();
globalThis.IntersectionObserver = class {
  constructor(callback) {
    this.callback = callback;
  }
  observe() {
    observers.add(this);
  }
  disconnect() {
    observers.delete(this);
  }
};
/** The rows are in the DOM a moment before React starts the observer: without one the scroll would be lost. */
const scrollToEnd = async () => {
  await waitFor(() => expect(observers.size).toBeGreaterThan(0));
  await act(async () => [...observers].forEach((o) => o.callback([{ isIntersecting: true }])));
};

const person = (tab, n, extra = {}) => ({
  id: `${tab}-${String(n).padStart(4, '0')}`,
  username: `${tab}${n}`,
  firstName: `${tab} person`,
  lastName: String(n),
  isOnline: false,
  lastSeenAt: null,
  amIFollowing: tab !== 'followers',
  isFollowingMe: tab !== 'following',
  isVipRelation: tab === 'vip',
  ...extra,
});

/** Small copy of the server: lists ordered by id, cursor pages, counters in every answer. */
let db;
function serve({ tab, take = 50, cursor }) {
  const all = db[tab].filter((u) => !cursor || u.id > cursor);
  const items = all.slice(0, take);
  const hasMore = all.length > take;
  return {
    data: {
      tab,
      items,
      hasMore,
      nextCursor: hasMore ? items.at(-1).id : null,
      counts: Object.fromEntries(Object.entries(db).map(([k, v]) => [k, v.length])),
    },
  };
}
function move(id, from, to) {
  const user = db[from].find((u) => u.id === id);
  db[from] = db[from].filter((u) => u !== user);
  if (to) db[to] = [...db[to], user];
}
const fill = (tab, n) => Array.from({ length: n }, (_, i) => person(tab, i + 1));

function Where() {
  return <output data-testid="url">{useLocation().search}</output>;
}
const onFindFriends = vi.fn();
function ui(account = 'me', url = '/friends') {
  return (
    <MemoryRouter initialEntries={[url]}>
      <FriendsContent key={account} onBack={vi.fn()} onOpenProfile={vi.fn()} onFindFriends={onFindFriends} />
      <Where />
    </MemoryRouter>
  );
}
const show = (url) => render(ui('me', url));
const rows = () => screen.queryAllByRole('button', { name: 'profile.friends.openProfile' });
const tab = (name) => screen.getByRole('tab', { name: new RegExp(name) });
const count = (name) => tab(name).querySelector('.friends-content__tabCount').textContent;
const type = (value) => fireEvent.change(screen.getByRole('textbox'), { target: { value } });
const listCalls = () => api.getConnections.mock.calls.map(([p]) => p).filter((p) => p.take !== 1);

beforeEach(() => {
  vi.clearAllMocks();
  observers.clear();
  usePresenceStore.getState().clear();
  db = { friends: fill('friends', 3), followers: fill('followers', 2), following: fill('following', 1), vip: fill('vip', 1) };
  api.getConnections.mockImplementation(async (params) => serve(params));
  api.getFollowing.mockResolvedValue({ data: { items: [] } });
  api.subscribe.mockResolvedValue({});
  api.unsubscribe.mockResolvedValue({});
});

describe('tabs', () => {
  it('opens the list named in the address and shows the server counters', async () => {
    show('/friends?tab=followers');
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(tab('tabFollowers').getAttribute('aria-selected')).toBe('true');
    expect(['tabFriends', 'tabFollowers', 'tabFollowing', 'tabVip'].map(count)).toEqual(['3', '2', '1', '1']);
  });

  it('switches by click and by keyboard, and keeps the list in the address', async () => {
    show();
    await waitFor(() => expect(rows()).toHaveLength(3));
    fireEvent.click(tab('tabVip'));
    await waitFor(() => expect(screen.getByText('friends.page.vipBadge')).toBeTruthy());
    expect(screen.getByTestId('url').textContent).toBe('?tab=vip');
    expect(document.querySelector('.userAvatar--vip')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /unsubscribe/ })).toBeNull();
    fireEvent.keyDown(tab('tabVip'), { key: 'ArrowRight' });
    await waitFor(() => expect(tab('tabFriends').getAttribute('aria-selected')).toBe('true'));
    expect(screen.getByTestId('url').textContent).toBe('');
  });
});

describe('pages and search', () => {
  it('loads the next pages on scroll', async () => {
    db.friends = fill('friends', 120);
    show();
    await waitFor(() => expect(rows()).toHaveLength(50));
    await scrollToEnd();
    await waitFor(() => expect(rows()).toHaveLength(100));
    await scrollToEnd();
    await waitFor(() => expect(rows()).toHaveLength(120));
    expect(observers.size).toBe(0);
    expect(listCalls().map((p) => p.cursor)).toEqual([undefined, 'friends-0050', 'friends-0100']);
  });

  it('finds a person who is not on the loaded page, and clears', async () => {
    db.friends = fill('friends', 620);
    show();
    await waitFor(() => expect(rows()).toHaveLength(50));
    type('@friends615');
    expect(screen.queryByText('friends.page.emptySearch')).toBeNull();
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(listCalls()).toHaveLength(4);
    type('nobody');
    await waitFor(() => expect(screen.getByText('friends.page.emptySearch')).toBeTruthy());
    fireEvent.click(screen.getAllByRole('button', { name: 'explore.clearSearch' })[0]);
    expect(screen.getByRole('textbox').value).toBe('');
    expect(rows()).toHaveLength(50);
  });

  it('does not say "nobody" when the rest of the list failed, and does not repeat by itself', async () => {
    db.friends = fill('friends', 120);
    show();
    await waitFor(() => expect(rows()).toHaveLength(50));
    api.getConnections.mockRejectedValue(new Error('500'));
    type('friends119');
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    const asked = api.getConnections.mock.calls.length;
    await new Promise((r) => setTimeout(r, 300));
    expect(api.getConnections.mock.calls.length).toBe(asked);
    api.getConnections.mockImplementation(async (params) => serve(params));
    fireEvent.click(screen.getByRole('button', { name: 'common.retry' }));
    await waitFor(() => expect(rows()).toHaveLength(1));
  });
});

describe('subscribe and unsubscribe', () => {
  it('removes only that row, moves the counters and does not read the long list again', async () => {
    db.friends = fill('friends', 120);
    show();
    await waitFor(() => expect(rows()).toHaveLength(50));
    await scrollToEnd();
    await waitFor(() => expect(rows()).toHaveLength(100));
    const before = listCalls().length;
    const firstRow = rows()[0];
    api.unsubscribe.mockImplementation(async (id) => move(id, 'friends', 'followers'));
    fireEvent.click(screen.getByRole('button', { name: 'friends.page.unsubscribe: friends person 70' }));
    await waitFor(() => expect(rows()).toHaveLength(99));
    expect(rows()[0]).toBe(firstRow);
    expect(listCalls()).toHaveLength(before);
    await waitFor(() => expect([count('tabFriends'), count('tabFollowers')]).toEqual(['119', '3']));
    // The other list is read again when visited.
    fireEvent.click(tab('tabFollowers'));
    await waitFor(() => expect(rows()).toHaveLength(3));
  });

  it('an answer asked before the change does not bring the row back', async () => {
    db.friends = fill('friends', 120);
    show();
    await waitFor(() => expect(rows()).toHaveLength(50));
    const stale = serve({ tab: 'friends', cursor: 'friends-0049' });
    let answer;
    api.getConnections.mockImplementationOnce(() => new Promise((r) => (answer = r)));
    await scrollToEnd();
    api.unsubscribe.mockImplementation(async (id) => move(id, 'friends', 'followers'));
    fireEvent.click(screen.getByRole('button', { name: 'friends.page.unsubscribe: friends person 50' }));
    await waitFor(() => expect(count('tabFriends')).toBe('119'));
    await act(async () => answer(stale));
    await waitFor(() => expect(rows().length).toBeGreaterThan(50));
    expect(screen.queryByText('friends person 50')).toBeNull();
    expect(count('tabFriends')).toBe('119');
  });

  it('treats 409 as already subscribed; any other failure changes nothing', async () => {
    show('/friends?tab=followers');
    await waitFor(() => expect(rows()).toHaveLength(2));
    api.subscribe.mockRejectedValueOnce({ response: { status: 403 } });
    fireEvent.click(screen.getAllByRole('button', { name: /subscribeBack/ })[0]);
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('friends.page.actionError', { description: 'reason' }));
    expect(rows()).toHaveLength(2);
    expect(count('tabFollowers')).toBe('2');
    // The button is locked until the first attempt is over.
    await waitFor(() => expect(screen.getAllByRole('button', { name: /subscribeBack/ })[0].disabled).toBe(false));

    move('followers-0001', 'followers', 'friends');
    api.subscribe.mockRejectedValueOnce({ response: { status: 409 } });
    fireEvent.click(screen.getAllByRole('button', { name: /subscribeBack/ })[0]);
    await waitFor(() => expect(rows()).toHaveLength(1));
    await waitFor(() => expect([count('tabFollowers'), count('tabFriends')]).toEqual(['1', '4']));
    expect(toastError).toHaveBeenCalledTimes(1);
  });
});

describe('errors, returning and accounts', () => {
  it('a failed first load is an error with retry, not zeros', async () => {
    api.getConnections.mockRejectedValueOnce(new Error('500'));
    show();
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('friends.page.loadError')).toBeTruthy();
    expect(count('tabFriends')).toBe('–');
    fireEvent.click(within(alert).getByRole('button'));
    await waitFor(() => expect(rows()).toHaveLength(3));
  });

  it('reads an old list again on return; a failed refresh keeps rows and counters', async () => {
    show();
    await waitFor(() => expect(rows()).toHaveLength(3));
    const back = () => act(async () => document.dispatchEvent(new Event('visibilitychange')));
    await back();
    expect(listCalls()).toHaveLength(1); // still fresh

    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);
    api.getConnections.mockRejectedValueOnce(new Error('network'));
    await back();
    await waitFor(() => expect(screen.getByText('friends.page.refreshError')).toBeTruthy());
    expect(rows()).toHaveLength(3);
    expect(count('tabFriends')).toBe('3');

    db.friends = fill('friends', 4);
    await back();
    await waitFor(() => expect(rows()).toHaveLength(4));
    expect(screen.queryByText('friends.page.refreshError')).toBeNull();
    now.mockRestore();
  });

  it('another account starts empty and never shows a late answer of the previous one', async () => {
    let late;
    api.getConnections.mockImplementationOnce(() => new Promise((r) => (late = r)));
    const view = show();
    const old = serve({ tab: 'friends' });
    const { signal } = api.getConnections.mock.calls[0][1];
    db.friends = [person('friends', 9)];
    view.rerender(ui('someone-else'));
    expect(signal.aborted).toBe(true);
    await waitFor(() => expect(rows()).toHaveLength(1));
    await act(async () => late(old));
    expect(rows()).toHaveLength(1);
    expect(count('tabFriends')).toBe('1');
  });

  it('an empty list offers to find friends', async () => {
    db.friends = [];
    show();
    await screen.findByText('friends.page.emptyFriends');
    expect(count('tabFriends')).toBe('0');
    const buttons = screen.getAllByRole('button', { name: 'profile.friends.findFriends' });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[1]);
    expect(onFindFriends).toHaveBeenCalledTimes(1);
  });

  it('shows live presence', async () => {
    show();
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(screen.queryByText('presence.online')).toBeNull();
    act(() => usePresenceStore.getState().setPresence('friends-0002', { isOnline: true }));
    // The rows may subscribe to the store a moment after they are shown.
    expect(await screen.findByText('presence.online')).toBeTruthy();
  });
});
