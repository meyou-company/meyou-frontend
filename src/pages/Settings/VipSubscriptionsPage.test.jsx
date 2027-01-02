import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { subscriptionsApi } from '../../services/subscriptionsApi';
import { vipAccessApi } from '../../services/vipAccessApi';
import VipSubscriptionsPage from './VipSubscriptionsPage';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key, values) => (values ? `${key} ${Object.values(values).join(' ')}` : key),
    i18n: { language: 'en' },
  }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../services/vipAccessApi', () => ({ vipAccessApi: { mine: vi.fn(), appeal: vi.fn() } }));
vi.mock('../../services/subscriptionsApi', () => ({ subscriptionsApi: { unsubscribe: vi.fn() } }));

const item = (over) => ({
  id: 'a1',
  ownerId: 'o1',
  owner: { id: 'o1', username: 'ana', firstName: 'Ana', lastName: 'Lee', avatarUrl: null },
  state: 'ACTIVE',
  startedAt: '2027-01-01T10:00:00Z',
  contactRestricted: false,
  decision: null,
  appeal: null,
  canAppeal: false,
  ...over,
});
const decision = { reason: 'Broke rule 3', at: '2027-01-02T10:00:00Z', until: null, purchaseAllowed: false };
const show = async (items) => {
  vipAccessApi.mine.mockResolvedValue({ items });
  render(<MemoryRouter><VipSubscriptionsPage /></MemoryRouter>);
  return screen.findByTestId(`vip-access-${items[0].state}`);
};
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it('a blocked subscriber sees what remains and can leave after a confirmation', async () => {
  const row = await show([item({ contactRestricted: true })]);
  expect(row.textContent).toContain('vipSubscriptions.contactRestricted');
  expect(within(row).getByRole('link').getAttribute('href')).toBe('/profile/ana');
  const ask = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
  const leave = within(row).getByRole('button', { name: 'profile.visitor.unsubscribe' });
  fireEvent.click(leave);
  expect(subscriptionsApi.unsubscribe).not.toHaveBeenCalled();
  fireEvent.click(leave);
  await waitFor(() => expect(vipAccessApi.mine).toHaveBeenCalledTimes(2));
  expect(subscriptionsApi.unsubscribe).toHaveBeenCalledWith('o1');
  ask.mockRestore();
});

it('can leave even when the profile itself is not available', async () => {
  const row = await show([item({ owner: null })]);
  expect(within(row).queryByRole('link')).toBeNull();
  expect(within(row).getByRole('button', { name: 'profile.visitor.unsubscribe' })).toBeTruthy();
});

it('an ended access shows the reason and sends one appeal', async () => {
  const row = await show([item({ state: 'ENDED', decision, canAppeal: true })]);
  expect(row.textContent).toContain('Broke rule 3');
  expect(within(row).queryByRole('button', { name: 'profile.visitor.unsubscribe' })).toBeNull();
  fireEvent.click(within(row).getByRole('button', { name: 'vipSubscriptions.appeal' }));
  const send = within(row).getByRole('button', { name: 'vipSubscriptions.appealSend' });
  expect(send.disabled).toBe(true);
  fireEvent.change(within(row).getByRole('textbox'), { target: { value: '  Please look again ' } });
  fireEvent.click(send);
  await waitFor(() => expect(vipAccessApi.appeal).toHaveBeenCalledWith('a1', 'Please look again'));
});

it('a suspension shows its end; an open appeal is not offered again', async () => {
  const row = await show([
    item({
      state: 'SUSPENDED',
      decision: { ...decision, until: '2027-02-01T10:00:00Z' },
      appeal: { id: 'f1', status: 'NEW' },
    }),
  ]);
  expect(row.textContent).toContain('vipSubscriptions.until February 1, 2027');
  expect(row.textContent).toContain('vipSubscriptions.appealOpen');
  expect(within(row).queryByRole('button', { name: 'vipSubscriptions.appeal' })).toBeNull();
});
