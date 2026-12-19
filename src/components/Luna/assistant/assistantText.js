import { getApiErrorMessage } from "../../../utils/getApiErrorMessage";
import { errorCode, errorDetails, formatDateTime, known, periodDays } from "../../../utils/lunaAssistant";

/** Text of an error of the assistant, with the time of the next attempt when the server names one. */
export function assistantErrorText(t, language, error) {
  const details = errorDetails(error);
  const code = errorCode(error);
  const text =
    (code === "LUNA_REPORT_LIMIT_REACHED" && known(t, `lunaAssistant.errors.LIMIT_${details.limit}`)) ||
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
