/** Pure helpers of Luna Credits. Prices and balances come from the server; the server also decides about every charge. */

/** A video script is a draft with a price of its own. */
export const CREDIT_PRICES = ["REPORT", "STRATEGY", "PLAN", "IDEAS", "DRAFT", "VIDEO_SCRIPT"];
export const CREDIT_HISTORY = ["USAGE", "ACCRUALS"];
/** Product names, the same in every language. */
export const CREDITS_NAME = "Luna Credits";
export const PACKAGE_NAMES = { STARTER: "Starter", PLUS: "Plus", PRO: "Pro", PREMIUM: "Premium" };

export const CREDIT_TIERS = ["FREE", "VIP"];
export const TIER_NAMES = { FREE: "Free", VIP: "VIP" };
/**
 * Approved in docs/LUNA_CREDITS.md of the backend. Only to compare the two plans: the server names no numbers of the
 * plan the user does not have. Balances and everything that is charged never come from here.
 */
export const TIER_MONTHLY_CREDITS = { FREE: 100, VIP: 500 };

/** Price by size (entries of a plan, number of ideas), or null when the server has named none. */
export function creditPrice(prices, operation, size = 1) {
  const steps = prices?.[operation];
  if (!steps?.length) return null;
  return (steps.find(({ upTo }) => upTo === null || size <= upTo) ?? steps.at(-1)).credits;
}

/** Why nothing new can be created whatever the balance is, with the key of the text; null when it can. */
export function creditStop(credits) {
  const { paused, failedAttempts } = credits ?? {};
  if (paused) {
    const key = paused.reason === "FREE_BUDGET" ? "errors.LUNA_FREE_BUDGET_REACHED" : "creations.errors.LUNA_REPORTS_BUDGET_REACHED";
    return { key, resetAt: paused.resetAt };
  }
  const usedUp = (name) => failedAttempts?.[name] && failedAttempts[name].used >= failedAttempts[name].limit;
  if (usedUp("month")) return { key: "errors.LIMIT_FAILED_ATTEMPTS_MONTH", resetAt: failedAttempts.month.resetAt };
  if (usedUp("day")) return { key: "errors.LIMIT_FAILED_ATTEMPTS", resetAt: failedAttempts.day.resetAt };
  return null;
}

export const formatPrice = (language, { priceCents, currency }) =>
  new Intl.NumberFormat(language, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).format(priceCents / 100);

/** First day of the next month of the server, which counts in UTC: "1 January". French writes "1er janvier". */
export function formatRenewal(language, resetAt) {
  if (!resetAt) return "";
  const text = new Intl.DateTimeFormat(language, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(resetAt));
  return language.startsWith("fr") ? text.replace(/^1 /, "1er ") : text;
}
