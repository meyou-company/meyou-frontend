import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Profile from './Profile';
import ProfileFriendsPage from './ProfileFriendsPage';

const { getByUsername, subscribe, unsubscribe, view } = vi.hoisted(() => ({
  getByUsername: vi.fn(),
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
  view: (name, toggle) => ({ default: props => <div data-testid={name}><span data-testid="friends">{`${props.user.friendsCount}: ${props.user.friends.map(f => f.username).join(', ')}`}</span><button onClick={props[toggle]}>toggle</button></div> }),
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key, i18n: { language: 'en' } }) }));
vi.mock('../../zustand/useAuthStore', () => ({ useAuthStore: selector => selector({ user: { id: 'me', username: 'my-account' }, isAuthLoading: false }) }));
vi.mock('../../services/usersApi', () => ({ usersApi: { getByUsername } }));
vi.mock('../../services/subscriptionsApi', () => ({ subscriptionsApi: { subscribe, unsubscribe, getConnections: async () => ({ items: [] }) } }));
vi.mock('../../hooks/useActiveLiveStreams', () => ({ useActiveLiveStreams: () => ({ activeStreams: [] }), findActiveLiveStreamForUser: () => null }));
vi.mock('../../components/Users/Profile/ProfileHome/ProfileHeader', () => ({ default: () => null }));
vi.mock('../../components/Users/Profile/ProfileHome/ProfileHome', () => ({ default: () => null }));
vi.mock('../../components/Users/Profile/ProfileVisitorPublic/ProfileVisitorPublic', () => view('public', 'onSubscribe'));
vi.mock('../../components/Users/Profile/ProfileVisitorSubscribed/ProfileVisitorSubscribed', () => view('subscribed', 'onUnsubscribe'));
vi.mock('../../components/Users/Profile/ProfileVisitorVip/ProfileVisitorVip', () => ({ default: () => null }));
vi.mock('../../components/Users/Profile/VipAccessInfoModal/VipAccessInfoModal', () => ({ default: () => null }));
vi.mock('../../components/Users/Profile/ReportUserModal', () => ({ default: () => null }));
vi.mock('../../components/PostFeed/DeletePostConfirmDialog', () => ({ default: () => null }));

const row = username => ({ _id: `id-${username}`, username });
/** The owner has two friends, one follower and one one-way follow; I follow back or not. */
let iFollow;
const owner = username => {
  const friends = ['friend1', 'friend2'].map(row);
  return {
    id: `id-${username}`,
    username,
    friendsCount: { followers: iFollow ? 4 : 3, following: 4, total: iFollow ? 3 : 2 },
    followers: [...friends, row('follower'), ...(iFollow ? [row('my-account')] : [])],
    following: [...friends, row('followed'), row('my-account')],
    subscriptionStatus: { isSubscribed: iFollow },
  };
};

beforeEach(() => {
  iFollow = true;
  getByUsername.mockReset().mockImplementation(async username => owner(username));
  subscribe.mockReset().mockImplementation(async () => { iFollow = true; });
  unsubscribe.mockReset().mockImplementation(async () => { iFollow = false; });
});
afterEach(cleanup);
const show = path => render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/profile/:username" element={<Profile />} /><Route path="/profile/:username/friends" element={<ProfileFriendsPage />} /></Routes></MemoryRouter>);
const friends = () => screen.getByTestId('friends').textContent;

it('reads friends and the counter again after an unsubscribe and after a new subscription', async () => {
  show('/profile/owner1');
  await screen.findByTestId('subscribed');
  expect(friends()).toBe('3: friend1, friend2, my-account');
  fireEvent.click(screen.getByText('toggle'));
  await screen.findByTestId('public');
  await waitFor(() => expect(friends()).toBe('2: friend1, friend2'));
  fireEvent.click(screen.getByText('toggle'));
  await screen.findByTestId('subscribed');
  await waitFor(() => expect(friends()).toBe('3: friend1, friend2, my-account'));
  expect(getByUsername).toHaveBeenCalledTimes(3);
});

it('does not reload the profile when the unsubscribe failed', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  unsubscribe.mockRejectedValue(new Error('offline'));
  show('/profile/owner2');
  await screen.findByTestId('subscribed');
  fireEvent.click(screen.getByText('toggle'));
  await waitFor(() => expect(console.error).toHaveBeenCalled());
  expect(friends()).toBe('3: friend1, friend2, my-account');
  expect(getByUsername).toHaveBeenCalledTimes(1);
  console.error.mockRestore();
});

it('an answer without one of the lists shows no one-way follows and asks for nothing else', async () => {
  getByUsername.mockImplementation(async username => ({ ...owner(username), followers: undefined }));
  show('/profile/owner3');
  await screen.findByTestId('subscribed');
  expect(friends()).toBe('3: ');
  expect(getByUsername).toHaveBeenCalledTimes(1);
});

it('the full list has the mutual friends only', async () => {
  iFollow = false;
  show('/profile/owner4/friends');
  await screen.findByText('@friend1');
  expect(screen.getAllByRole('listitem').map(li => li.textContent)).toEqual([expect.stringContaining('@friend1'), expect.stringContaining('@friend2')]);
});

it('the full list tells «no friends» from an incomplete answer', async () => {
  getByUsername.mockImplementation(async username => ({ ...owner(username), followers: [], following: [row('followed')] }));
  show('/profile/owner5/friends');
  expect(await screen.findByText('profile.friendsPage.noFriends')).toBeTruthy();
  cleanup();
  getByUsername.mockImplementation(async username => ({ ...owner(username), followers: undefined }));
  show('/profile/owner5/friends');
  expect(await screen.findByText('profile.friendsPage.loadListError')).toBeTruthy();
});
