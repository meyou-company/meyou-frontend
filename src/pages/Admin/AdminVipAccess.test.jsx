import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { adminApi } from '../../services/adminApi';
import AdminVipAccessPage from './AdminVipAccessPage';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key) => key, i18n: { language: 'en' } }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../services/adminApi', () => ({
  adminApi: { listVipAccess: vi.fn(), decideVipAccess: vi.fn() },
}));

const row = (over) => ({
  id: '11111111-1111-4111-8111-111111111111',
  subscriber: { id: 's', username: 'sam' },
  owner: { id: 'o', username: 'ana' },
  state: 'ACTIVE',
  endReason: null,
  startedAt: '2027-01-01T10:00:00Z',
  suspendedUntil: null,
  decisionReason: null,
  decidedAt: null,
  appeal: null,
  conflictOfInterest: false,
  actions: ['SUSPEND', 'END'],
  ...over,
});
const show = async (items, path = '/admin/vip-access') => {
  adminApi.listVipAccess.mockResolvedValue({ items, total: items.length });
  render(<MemoryRouter initialEntries={[path]}><AdminVipAccessPage /></MemoryRouter>);
  return screen.findByTestId('admin-vip-access');
};
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it('a suspension cannot be sent without a number of days and a reason', async () => {
  const table = await show([row()]);
  fireEvent.click(within(table).getByRole('button', { name: 'admin.vipAccess.action.SUSPEND' }));
  const confirm = screen.getByRole('button', { name: 'admin.vipAccess.confirm' });
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Threats' } });
  for (const value of ['', '0', '-1', '1.5']) {
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value } });
    expect(confirm.disabled).toBe(true);
  }
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '3' } });
  const before = Date.now();
  fireEvent.click(confirm);
  await waitFor(() => expect(adminApi.listVipAccess).toHaveBeenCalledTimes(2));
  const [id, sent] = adminApi.decideVipAccess.mock.calls[0];
  expect(id).toBe(row().id);
  expect(sent).toMatchObject({ action: 'SUSPEND', reason: 'Threats' });
  expect(Math.abs(Date.parse(sent.until) - before - 3 * 86_400_000)).toBeLessThan(5000);
});

it('shows only what the server allows; an involved admin decides nothing', async () => {
  const table = await show([
    row({ conflictOfInterest: true, actions: [] }),
    row({ id: '2', state: null, endReason: 'UNSUBSCRIBED', actions: [] }),
  ]);
  expect(within(table).queryAllByRole('button')).toEqual([]);
  expect(within(table).getByTestId('admin-conflict-badge')).toBeTruthy();
  expect(table.textContent).toContain('admin.vipAccess.end.UNSUBSCRIBED');
});

it('opens one access from an appeal', async () => {
  await show([row({ appeal: { id: 'f', status: 'NEW' } })], '/admin/vip-access?id=abc');
  expect(adminApi.listVipAccess.mock.calls[0][0]).toMatchObject({ id: 'abc', filter: undefined });
  expect(screen.getByText('admin.vipAccess.appealOpen')).toBeTruthy();
});
