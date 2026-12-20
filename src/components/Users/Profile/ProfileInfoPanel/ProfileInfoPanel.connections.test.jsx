import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('react-i18next', async (original) => ({
  ...(await original()),
  useTranslation: () => ({ t: (key) => key, i18n: { language: 'en' } }),
}));

import ProfileInfoPanel from './ProfileInfoPanel';

const user = { id: 'me', username: 'me', friendsCount: { total: 99 } };

it('own counters open their lists and are unknown, not zero, until loaded', () => {
  const onOpen = vi.fn();
  const view = render(<ProfileInfoPanel user={user} isOpen onOpenConnections={onOpen} />);
  const stat = (name) => screen.getByRole('button', { name: new RegExp(name) });
  expect(stat('tabFollowers').textContent).toBe('—friends.page.tabFollowers');

  const connectionCounts = { friends: 5, followers: 7, following: 0, vip: 1 };
  view.rerender(
    <ProfileInfoPanel user={user} isOpen onOpenConnections={onOpen} connectionCounts={connectionCounts} />,
  );
  expect(stat('friendsStat').textContent).toBe('5profile.info.friendsStat');
  expect(stat('tabFollowing').textContent).toBe('0friends.page.tabFollowing');
  for (const name of ['friendsStat', 'tabFollowers', 'tabFollowing']) fireEvent.click(stat(name));
  expect(onOpen.mock.calls).toEqual([['friends'], ['followers'], ['following']]);
});

it('another profile keeps its plain friends counter', () => {
  render(<ProfileInfoPanel user={user} isOpen friendsCount={4} />);
  expect(screen.getByText('4')).toBeTruthy();
  expect(screen.queryByText('friends.page.tabFollowers')).toBeNull();
});
