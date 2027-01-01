import { create } from "zustand";
import { pricingApi } from "../services/pricingApi";

const cents = (value) => (Number.isInteger(value) && value >= 0 ? value : null);

/** Null for an answer that cannot be shown: an amount is never guessed. */
export function readPricing(answer) {
  const currency = /^[A-Z]{3}$/.test(answer?.currency) ? answer.currency : null;
  const vipCents = cents(answer?.vipAccess?.priceCents);
  const rewardCents = cents(answer?.vipOwnerReward?.amountCents);
  const lunaFreeCents = cents(answer?.lunaAi?.free?.priceCents);
  const lunaPremiumCents = cents(answer?.lunaAi?.premium?.priceCents);
  const lunaPremiumDays = cents(answer?.lunaAi?.premium?.periodDays);
  const pricing = { currency, vipCents, rewardCents, lunaFreeCents, lunaPremiumCents, lunaPremiumDays };
  return Object.values(pricing).includes(null) ? null : pricing;
}

let running = null;

/**
 * Prices of the server, the same for everybody. Null until they are known: an older backend has no such route, and then
 * no amount is shown. Known prices survive a failed refresh. Nothing is paid or counted with them here.
 */
export const usePricingStore = create((set) => ({
  pricing: null,
  load() {
    running ??= pricingApi
      .get()
      .then((answer) => {
        const pricing = readPricing(answer);
        if (pricing) set({ pricing });
      })
      .catch(() => {})
      .finally(() => {
        running = null;
      });
    return running;
  },
}));
