export const PERIODS = [
  "TODAY",
  "LAST_7_DAYS",
  "LAST_30_DAYS",
  "THIS_MONTH",
  "LAST_MONTH",
  "THIS_YEAR",
  "ALL",
  "CUSTOM",
];
export const HISTORY_TYPES = ["SALES", "EARNINGS", "DEDUCTIONS", "REFUNDS", "PAYOUTS", "ADJUSTMENTS"];

/** Days of a period are days of this person, as the server counts them. */
export const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/** "12,50" or "12.50" → 1250; null for anything that is not an exact amount. */
export function toCents(text) {
  const match = /^(-?)(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(String(text).trim());
  if (!match) return null;
  const cents = Number(match[2]) * 100 + Number((match[3] ?? "").padEnd(2, "0"));
  return match[1] ? -cents : cents;
}

/** `2026-03-01` or `2026-03` of a chart, without a shift by the time zone. */
export function formatBucket(language, date) {
  const month = date.length === 7;
  return new Intl.DateTimeFormat(language, {
    ...(month ? { month: "long", year: "numeric" } : { day: "numeric", month: "short", year: "numeric" }),
    timeZone: "UTC",
  }).format(new Date(month ? `${date}-01` : date));
}

/** The number a person can name to support. */
export const shortId = (id) => String(id).slice(0, 8).toUpperCase();
