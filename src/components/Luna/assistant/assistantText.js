import { getApiErrorMessage } from "../../../utils/getApiErrorMessage";
import { formatRenewal } from "../../../utils/lunaCredits";
import { errorCode, errorDetails, formatCount, formatDateTime, known, periodDays } from "../../../utils/lunaAssistant";

/** Text of an error of the assistant, with the time of the next attempt when the server names one. */
export function assistantErrorText(t, language, error, area) {
  const details = errorDetails(error);
  const code = errorCode(error);
  if (code === "LUNA_CREDITS_INSUFFICIENT") {
    const count = (value) => formatCount(language, value ?? 0);
    const date = formatRenewal(language, details.resetAt);
    return [
      t("lunaAssistant.credits.insufficient", { required: count(details.required), available: count(details.available) }),
      date && t("lunaAssistant.credits.renews", { date }),
    ].filter(Boolean).join(" ");
  }
  const quota = `${details.group}_${details.limit}`.toLowerCase();
  const text =
    (area && details.group && known(t, `lunaAssistant.${area}.errors.${quota}`)) ||
    (area && code && known(t, `lunaAssistant.${area}.errors.${code}`)) ||
    (code?.endsWith("_LIMIT_REACHED") && known(t, `lunaAssistant.errors.LIMIT_${details.limit}`)) ||
    (code && known(t, `lunaAssistant.errors.${code}`)) ||
    getApiErrorMessage(error, "lunaAssistant.errors.generic");
  const date = details.resetAt && formatDateTime(language, details.resetAt);
  return date ? `${text} ${t("lunaAssistant.errors.again", { date })}` : text;
}

/** "30 days" in the right plural form of every language. */
export const periodName = (language, code) =>
  new Intl.NumberFormat(language, { style: "unit", unit: "day", unitDisplay: "long" }).format(periodDays(code));

/** One limitation of a report as a sentence; "" for a code this version does not know. */
export function limitationText(t, language, { code, category, needed, items }) {
  const names = (items ?? [])
    .map((item) => known(t, `lunaAssistant.notMeasured.${item}`) || known(t, `lunaAssistant.fields.${item}`))
    .filter(Boolean);
  const text = known(t, `lunaAssistant.limitations.${code}`, {
    items: needed?.items ?? "",
    interactions: needed?.interactions ?? "",
    days: needed?.days ?? "",
    names: names.length ? new Intl.ListFormat(language, { type: "unit" }).format(names) : "",
  });
  const scope = category && known(t, `lunaAssistant.scopes.${category}`);
  return text && scope ? `${scope}: ${text}` : text;
}

/** Nothing is taken for a failed one: with credits they come back, without them no limit is used. */
export const notCharged = (t, credits) =>
  t(credits ? "lunaAssistant.credits.returned" : "lunaAssistant.failures.free");
