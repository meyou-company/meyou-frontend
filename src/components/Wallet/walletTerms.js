import { formatPrice } from "../../utils/lunaCredits";

/**
 * What a profile owner earns from one new paying VIP subscriber, only to show it (the same term as in Mobile
 * `features/wallet/terms.ts`). Nothing is charged or added up here: amounts of real payments may come only from the
 * server, which has no payments yet. The division of a payment is not shown to users.
 */
export const VIP_TERMS = Object.freeze({ currency: "EUR", ownerCents: 199 });

export const formatTerm = (language, priceCents) =>
  formatPrice(language, { priceCents, currency: VIP_TERMS.currency });
