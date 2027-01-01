import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const adminApi = vi.hoisted(() => ({
  getFinance: vi.fn(),
  listVipPurchases: vi.fn(),
  listPayouts: vi.fn(),
  rejectPayout: vi.fn(),
  adjustWallet: vi.fn(),
}));
vi.mock('../../services/adminApi', () => ({ adminApi }));

import { SUPPORTED_LOCALES } from '../../i18n/config';
import { changeLanguage, i18n, initI18n } from '../../i18n';
import AdminFinancePage from './AdminFinancePage';

const ID = '11111111-1111-4111-8111-111111111111';
const finance = (over = {}) => ({
  currency: 'EUR',
  period: 'LAST_30_DAYS',
  state: { paymentsAvailable: false, payoutsAvailable: false, rulesVersion: null, auditEnabled: true },
  sales: {
    purchases: 2, salesCents: 998, vatCents: 174, feesCents: 64, creatorGrossCents: 400, creatorDeductionsCents: 40,
    creatorNetCents: 360, platformCents: 400, incomplete: 1, referralPurchases: 1, referralSalesCents: 499,
  },
  channels: [{ channel: 'WEB', purchases: 2, salesCents: 998, feesCents: 64, platformCents: 400 }],
  refunds: { count: 1, cents: 499 },
  chargebacks: { count: 0, cents: 0 },
  uncoveredCents: 180,
  rewardsNow: { availableCents: 180, pendingCents: 90 },
  payoutsNow: [
    { status: 'PENDING', count: 1, cents: 150 },
    { status: 'COMPLETED', count: 1, cents: 700 },
  ],
  payoutsCompleted: { count: 1, cents: 700 },
  review: 3,
  integrity: { ok: true, problems: { wallets: 0, sales: 0, refunds: 0, payouts: 0 } },
  ...over,
});
const t = (key, options) => i18n.t(key, options);
const stat = (key) => screen.getByText(t(key), { selector: '.adminCard span' }).previousSibling.textContent;

beforeAll(() => initI18n());
beforeEach(async () => {
  await changeLanguage('en');
  vi.clearAllMocks();
  adminApi.getFinance.mockResolvedValue(finance());
  adminApi.listVipPurchases.mockResolvedValue({
    items: [
      {
        id: ID, createdAt: '2026-12-31T10:00:00Z', paidAt: '2026-12-31T10:00:00Z', currency: 'EUR', channel: 'WEB',
        amountCents: 499, creatorNetCents: 180, refundedCents: 200, paymentStatus: 'PAID', reviewReason: null,
        buyer: null, owner: { id: 'o', username: 'olena' },
      },
    ],
    total: 1,
  });
  adminApi.listPayouts.mockResolvedValue({
    items: [{ id: ID, createdAt: '2026-12-31T10:00:00Z', currency: 'EUR', amountCents: 150, feeCents: 10, status: 'PENDING', user: { id: 'o', username: 'olena' } }],
    total: 1,
  });
  adminApi.rejectPayout.mockResolvedValue({});
  adminApi.adjustWallet.mockResolvedValue({});
});
afterEach(cleanup);

describe('AdminFinancePage', () => {
  it('sales, rewards, payouts and the remainder with its warning', async () => {
    render(<AdminFinancePage />);
    expect((await screen.findByTestId('admin-finance-off')).textContent).toContain(t('admin.finance.off'));
    expect(stat('walletPage.totalSales')).toBe('€9.98');
    expect(stat('admin.finance.creatorNet')).toBe('€3.60');
    expect(stat('admin.finance.payoutsWaiting')).toBe('€1.50');
    expect(stat('admin.finance.payoutsDone')).toBe('€7.00 (1)');
    expect(stat('admin.finance.uncovered')).toBe('€1.80');
    expect(screen.getByText(/not the net profit/).textContent).toContain(t('admin.finance.incomplete', { count: 1 }));
    const row = (await screen.findByTestId('admin-finance-purchases')).querySelector('tbody tr').textContent;
    expect(row).toContain('@olena');
    expect(row).toContain(t('admin.finance.deleted'));
  });

  it('a difference in the ledger is a warning; a failed refresh keeps the numbers', async () => {
    adminApi.getFinance.mockResolvedValue(
      finance({ integrity: { ok: false, problems: { wallets: 1, sales: 1, refunds: 0, payouts: 0 } } }),
    );
    render(<AdminFinancePage />);
    expect((await screen.findByTestId('admin-finance-integrity')).textContent).toBe(
      t('admin.finance.integrityBroken', { count: 2 }),
    );
    adminApi.getFinance.mockRejectedValue(new Error('Network Error'));
    fireEvent.click(screen.getByRole('button', { name: t('common.refresh') }));
    await screen.findByRole('alert');
    expect(stat('walletPage.totalSales')).toBe('€9.98');
  });

  it('a custom period is asked only when both dates are there', async () => {
    render(<AdminFinancePage />);
    await screen.findByTestId('admin-finance-off');
    fireEvent.change(screen.getByLabelText(t('walletPage.periodLabel')), { target: { value: 'CUSTOM' } });
    fireEvent.change(screen.getByLabelText(t('walletPage.from')), { target: { value: '2026-12-01' } });
    expect(adminApi.getFinance).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText(t('walletPage.to')), { target: { value: '2026-12-31' } });
    await waitFor(() =>
      expect(adminApi.getFinance).toHaveBeenLastCalledWith(
        expect.objectContaining({ period: 'CUSTOM', from: '2026-12-01', to: '2026-12-31' }),
      ),
    );
  });

  it('a payout is rejected only with a reason', async () => {
    render(<AdminFinancePage />);
    fireEvent.click(await screen.findByRole('button', { name: t('admin.finance.reject') }));
    const form = screen.getByRole('form', { name: t('admin.finance.rejectTitle') });
    const send = form.querySelector('button[type=submit]');
    expect(send.disabled).toBe(true);
    fireEvent.change(form.querySelector('textarea'), { target: { value: 'Wrong account' } });
    fireEvent.click(send);
    await waitFor(() => expect(adminApi.rejectPayout).toHaveBeenCalledWith(ID, 'Wrong account'));
  });

  it('a correction: checked fields, and a repeat after a lost answer has the same id', async () => {
    adminApi.adjustWallet.mockRejectedValueOnce(new Error('Network Error'));
    render(<AdminFinancePage />);
    const form = screen.getByRole('form', { name: t('admin.finance.adjustTitle') });
    const set = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.submit(form);
    expect(form.querySelector('[role=alert]').textContent).toBe(t('admin.finance.adjustInvalid'));
    set(t('admin.finance.userId'), ID);
    set(t('admin.finance.adjustAmount'), '-2,50');
    fireEvent.change(form.querySelector('textarea'), { target: { value: 'Support case 7' } });
    fireEvent.submit(form);
    await waitFor(() => expect(form.querySelector('[role=alert]')).toBeTruthy());
    fireEvent.submit(form);
    await waitFor(() => expect(adminApi.adjustWallet).toHaveBeenCalledTimes(2));
    const [[a], [b]] = adminApi.adjustWallet.mock.calls;
    expect(a).toEqual({ userId: ID, clientId: expect.any(String), currency: 'EUR', amountCents: -250, reason: 'Support case 7' });
    expect(b).toEqual(a);
  });

  it.each([...SUPPORTED_LOCALES])('%s: no missing text', async (lng) => {
    await changeLanguage(lng);
    const { container } = render(<AdminFinancePage />);
    await screen.findByTestId('admin-finance-payouts');
    await screen.findByTestId('admin-finance-off');
    expect(container.textContent).not.toMatch(/admin\.|walletPage\.|uiText\.|\{\{/);
  });
});
