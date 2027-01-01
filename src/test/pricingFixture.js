/** Answer of `GET /api/pricing` (docs/PRICING.md of the backend). Only for tests: the app keeps no prices of its own. */
export const PRICING_ANSWER = {
  currency: "EUR",
  vipAccess: { priceCents: 499, billing: "ONE_TIME" },
  vipOwnerReward: { amountCents: 199 },
  lunaAi: { free: { priceCents: 0 }, premium: { priceCents: 399, periodDays: 30 } },
};
