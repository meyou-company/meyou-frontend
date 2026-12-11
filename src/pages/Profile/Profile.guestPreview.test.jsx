import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import Profile from './Profile';
import { useGuestPreviewStore } from '../../zustand/useGuestPreviewStore';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));
vi.mock('../../zustand/useAuthStore', () => ({ useAuthStore: selector => selector({ user: { id: 'me', username: 'my-account' }, isAuthLoading: false }) }));
vi.mock('../../services/usersApi', () => ({ usersApi: { getByUsername: async username => ({ id: username, username, friends: [{ id: 'their-friend' }], subscriptionStatus: { isSubscribed: true } }) } }));
vi.mock('../../services/subscriptionsApi', () => ({ subscriptionsApi: { getConnections: async () => ({ items: [{ id: 'my-friend' }] }) } }));
vi.mock('../../hooks/useActiveLiveStreams', () => ({ useActiveLiveStreams: () => ({ activeStreams: [] }), findActiveLiveStreamForUser: () => null }));
vi.mock('../../components/Users/Profile/ProfileHome/ProfileHeader', () => ({ default: () => null }));
vi.mock('../../components/Users/Profile/ProfileHome/ProfileHome', () => ({ default: ({ user }) => <div data-testid="owner">{user.id}</div> }));
vi.mock('../../components/Users/Profile/ProfileVisitorPublic/ProfileVisitorPublic', () => ({ default: ({ user, guestPreview }) => <div data-testid="public" data-guest={String(guestPreview)}>{user.id}:{user.friends?.[0]?.id}</div> }));
vi.mock('../../components/Users/Profile/ProfileVisitorSubscribed/ProfileVisitorSubscribed', () => ({ default: ({ user }) => <div data-testid="subscribed">{user.id}</div> }));
vi.mock('../../components/Users/Profile/ProfileVisitorVip/ProfileVisitorVip', () => ({ default: () => null }));
vi.mock('../../components/Users/Profile/VipAccessInfoModal/VipAccessInfoModal', () => ({ default: () => null }));
vi.mock('../../components/Users/Profile/ReportUserModal', () => ({ default: () => null }));
vi.mock('../../components/PostFeed/DeletePostConfirmDialog', () => ({ default: () => null }));

afterEach(() => { cleanup(); useGuestPreviewStore.getState().setEnabled(false); });
function SwitchProfile() { const navigate = useNavigate(); return <button onClick={() => navigate('/profile/someone-else')}>Switch profile</button>; }
function show(path) {
  render(<MemoryRouter initialEntries={[path]}><SwitchProfile /><Routes><Route path="/profile/:username?" element={<Profile />} /></Routes></MemoryRouter>);
}

it('previews the viewed person and exits without changing their identity', async () => {
  useGuestPreviewStore.getState().setEnabled(true, '/profile/another-user');
  show('/profile/another-user');
  const preview = await screen.findByTestId('public');
  expect(preview.getAttribute('data-guest')).toBe('true');
  expect(preview.textContent).toBe('another-user:their-friend');
  fireEvent.click(screen.getByRole('button', { name: 'profile.guestPreview.exit' }));
  expect((await screen.findByTestId('subscribed')).textContent).toBe('another-user');
  expect(useGuestPreviewStore.getState().enabled).toBe(false);
});

it('does not apply one profile preview to the next profile', async () => {
  useGuestPreviewStore.getState().setEnabled(true, '/profile/another-user');
  show('/profile/another-user');
  await screen.findByTestId('public');
  fireEvent.click(screen.getByRole('button', { name: 'Switch profile' }));
  await waitFor(() => expect(useGuestPreviewStore.getState().enabled).toBe(false));
  expect((await screen.findByTestId('subscribed')).textContent).toBe('someone-else');
});
