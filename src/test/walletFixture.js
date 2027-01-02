/** Answers of `/api/wallet*` (docs/WALLET.md of the backend). Test numbers only: none of them is approved. */
const totals = {
  salesCents: 0,
  purchases: 0,
  refundsCents: 0,
  netSalesCents: 0,
  grossCents: 0,
  deductionsCents: 0,
  reversedCents: 0,
  adjustmentsCents: 0,
  netCents: 0,
};
export const WALLET_ZERO = {
  asOf: "2027-01-01T10:00:00.000Z",
  vipEnabled: true,
  activeVipSubscribers: 0,
  payments: { available: false },
  terms: null,
  payouts: { available: false, terms: null },
  wallets: [
    {
      currency: "EUR",
      balance: { availableCents: 0, pendingCents: 0, reservedCents: 0, withdrawnCents: 0 },
      totals,
    },
  ],
};
export const WALLET_BUSY = {
  ...WALLET_ZERO,
  activeVipSubscribers: 7,
  payments: { available: true },
  terms: {
    version: "test",
    effectiveFrom: "2026-01-01T00:00:00Z",
    reward: { kind: "PERCENT", basisPoints: 1250, base: "NET_OF_VAT" },
    deductions: [],
    holdDays: 9,
  },
  payouts: { available: true, terms: { minCents: 1000, maxCents: null, feeFixedCents: 50, feeBasisPoints: 0 } },
  wallets: [
    {
      currency: "EUR",
      balance: { availableCents: 12345, pendingCents: 2100, reservedCents: 3300, withdrawnCents: 4400 },
      totals: { ...totals, salesCents: 99800, purchases: 200, grossCents: 25000, deductionsCents: 2855, netCents: 22145 },
    },
  ],
};
export const statistics = (over = {}) => ({
  currency: "EUR",
  period: "LAST_30_DAYS",
  from: "2026-12-30",
  to: "2027-01-01",
  totals: { ...totals, withdrawnCents: 0, ...over },
  series: {
    unit: "DAY",
    points: ["2026-12-30", "2026-12-31", "2027-01-01"].map((date, i) => ({
      date,
      salesCents: i === 1 ? (over.salesCents ?? 0) : 0,
      netCents: i === 1 ? (over.netCents ?? 0) : 0,
      purchases: 0,
      refundsCents: 0,
    })),
  },
});
export const REFERRAL = {
  code: "ABCDEFGH23",
  url: "https://lunmeyo.com/auth/register?ref=ABCDEFGH23",
  currency: "EUR",
  stats: { invitedUsers: 6, successfulRegistrations: 5, vipPurchases: 3, vipSalesCents: 1497 },
  reward: null,
};
export const entry = (over = {}) => ({
  id: "aaaaaaaa-0000-4000-8000-000000000001",
  type: "VIP_PURCHASE",
  status: "COMPLETED",
  amountCents: 499,
  currency: "EUR",
  affectsBalance: false,
  availableAt: "2026-12-31T10:00:00.000Z",
  purchaseId: "bbbbbbbb-0000-4000-8000-000000000001",
  payoutId: null,
  createdAt: "2026-12-31T10:00:00.000Z",
  ...over,
});
