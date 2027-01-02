import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import Profile from './Profile';

const profile = vi.hoisted(() => ({ value: {} }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key) => key, i18n: { language: 'en' } }) }));
vi.mock('../../zustand/useAuthStore', () => ({ useAuthStore: (selector) => selector({ user: { id: 'me', username: 'me' }, isAuthLoading: false }) }));
vi.mock('../../services/usersApi', () => ({ usersApi: { getByUsername: async () => profile.value } }));
vi.mock('../../services/subscriptionsApi', () => ({ subscriptionsApi: {} }));
vi.mock('../../hooks/useActiveLiveStreams', () => ({ useActiveLiveStreams: () => ({ activeStreams: [] }), findActiveLiveStreamForUser: () => null }));
vi.mock('../../hooks/useProfileAuthorFeed', () => ({ useProfileAuthorFeed: (id, { readOnly }) => ({ feedPosts: [`${id}:${readOnly}`], feedActions: {} }) }));
vi.mock('../../components/Users/Profile/ProfilePostsFeed/ProfilePostsFeed', () => ({ default: ({ feedPosts, readOnly }) => <div data-testid="feed">{`${feedPosts[0]}:${readOnly}`}</div> }));
vi.mock('../../components/Users/Profile/ProfileHome/ProfileHeader', () => ({ default: () => null }));
vi.mock('../../components/Users/Profile/ProfileHome/ProfileHome', () => ({ default: () => null }));
vi.mock('../../components/Users/Profile/ProfileVisitorPublic/ProfileVisitorPublic', () => ({ default: ({ onAddToVip }) => <button onClick={onAddToVip}>buy</button> }));
vi.mock('../../components/Users/Profile/ProfileVisitorSubscribed/ProfileVisitorSubscribed', () => ({ default: () => null }));
vi.mock('../../components/Users/Profile/ProfileVisitorVip/ProfileVisitorVip', () => ({ default: () => null }));
vi.mock('../../components/Users/Profile/VipAccessInfoModal/VipAccessInfoModal', () => ({ default: ({ isOpen, variant }) => (isOpen ? <div>{variant}</div> : null) }));
vi.mock('../../components/Users/Profile/ReportUserModal', () => ({ default: () => null }));

afterEach(cleanup);
const show = (username, over) => {
  profile.value = { id: 'o1', username, firstName: 'Ana', subscriptionStatus: {}, ...over };
  render(
    <MemoryRouter initialEntries={[`/profile/${username}`]}>
      <Routes>
        <Route path="/profile/:username" element={<Profile />} />
        <Route path="/settings/vip-subscriptions" element={<div>my access</div>} />
      </Routes>
    </MemoryRouter>,
  );
};

it('a blocked paid subscriber gets a page to look at, with no way to write, gift or subscribe', async () => {
  show('ana1', { vipAccess: { state: 'ACTIVE', contactRestricted: true } });
  const page = await screen.findByTestId('profile-vip-restricted');
  expect(page.textContent).toContain('vipSubscriptions.contactRestricted');
  expect(screen.getByTestId('feed').textContent).toBe('o1:true:true');
  expect([...page.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['profile.visitor.report']);
  expect([...page.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual([
    '/profile/ana1/photos',
    '/video?authorId=o1',
    '/settings/vip-subscriptions',
  ]);
});

it('a stopped access leads to the decision, not to another payment', async () => {
  show('ana2', { vipAccess: { state: 'SUSPENDED', contactRestricted: false } });
  fireEvent.click(await screen.findByText('buy'));
  expect(await screen.findByText('my access')).toBeTruthy();
});

it('without paid access nothing changes', async () => {
  show('ana3', { vipAccess: null });
  fireEvent.click(await screen.findByText('buy'));
  expect(await screen.findByText('purchase')).toBeTruthy();
});
