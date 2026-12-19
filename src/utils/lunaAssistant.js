/** Pure helpers of the Luna personal assistant. All numbers come from the server; nothing is counted or guessed here. */

/**
 * Version of the consent text in `lunaAssistant.consent` of the locale files. The server keeps it with every consent.
 * When the server asks for another version, this client has no right text to show and must not ask for a consent.
 * Change it together with the texts and `LUNA_ASSISTANT_TEXT_VERSION` of the backend.
 */
export const LUNA_CONSENT_TEXT_VERSION = "2026-12-19.2";
/** The texts still need the legal review: docs/LUNA_ASSISTANT_CONSENT_TEXTS.md. Do not activate the feature before it. */
export const LUNA_CONSENT_LEGAL_REVIEW_PENDING = true;

export const LUNA_SCOPES = ["PROFILE", "POSTS", "STORIES", "VIDEOS", "AUDIENCE"];
export const LUNA_CONTENT_SCOPES = ["POSTS", "STORIES", "VIDEOS"];
export const LUNA_RESTRICTED = "RESTRICTED_CONTENT";
export const LUNA_PERIODS = ["7d", "30d", "90d"];
const REPORT_LANGUAGES = ["uk", "en", "ru", "cs", "fr", "es", "tr", "ar"];

export const periodDays = (code) => Number.parseInt(code, 10) || 0;

export function reportLanguage(language) {
  const code = String(language ?? "").slice(0, 2).toLowerCase();
  return REPORT_LANGUAGES.includes(code) ? code : "en";
}

export const errorCode = (error) => error?.response?.data?.code ?? null;
export const errorDetails = (error) => error?.response?.data?.details ?? {};

/** No answer, or a gateway error without a code of the API: the request may have been done. Repeat it as it was. */
export function isUnknownOutcome(error) {
  if (!error?.response) return true;
  return error.response.status >= 500 && !errorCode(error);
}

/** Changes with every change of the consent, also one made on another device. */
export function consentKey(state) {
  const consent = state?.status === "ACTIVE" ? state.consent : null;
  if (!consent) return "";
  return [consent.grantedAt, Boolean(consent.restrictedContent), ...[...(consent.scopes ?? [])].sort()].join("|");
}

/** What the user loses when this permission goes. The last category switches everything off. */
export function withdrawalKind(consent, scope) {
  if (scope === LUNA_RESTRICTED) return "restricted";
  return (consent?.scopes ?? []).filter((s) => s !== scope).length ? "scope" : "all";
}

const numberFormat = (language, value, options) => new Intl.NumberFormat(language, options).format(value);

export const formatCount = (language, value) => numberFormat(language, value, { maximumFractionDigits: 1 });
export const formatChange = (language, value) => numberFormat(language, value, { signDisplay: "exceptZero" });
export const formatPercent = (language, value) =>
  numberFormat(language, value / 100, { style: "percent", signDisplay: "exceptZero", maximumFractionDigits: 1 });

export function formatDate(language, value, options = {}) {
  const date = new Date(value ?? "");
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(language, { day: "numeric", month: "short", year: "numeric", ...options });
}
/** `day` of the follower history is a calendar day in UTC. */
export const formatDay = (language, day) =>
  formatDate(language, `${day}T00:00:00Z`, { timeZone: "UTC", year: undefined });

export const formatDateTime = (language, value) =>
  formatDate(language, value, { hour: "2-digit", minute: "2-digit" });

/** "" for a code this version does not know yet: the caller leaves it out. */
export const known = (t, key, options) => {
  const text = t(key, { defaultValue: "", ...options });
  return text === key ? "" : text;
};

/** For Stories and videos the server counts the views in: the label has to say so. */
export const metricName = (name, scope) =>
  name === "interactions" && (scope === "STORIES" || scope === "VIDEOS") ? "activity" : name;

/** Label and value of one fact of the server, or null for an unknown one. */
export function describeFact(fact, t, language) {
  const name = String(fact?.key ?? "").split(".")[1];
  const label = known(t, `lunaAssistant.metrics.${metricName(name, fact?.category)}`);
  const category = known(t, `lunaAssistant.scopes.${fact?.category}`);
  const { value } = fact ?? {};
  if (!name || !label || value === null || value === undefined) return null;
  let text;
  if (Array.isArray(value)) {
    const names = value.map((field) => known(t, `lunaAssistant.fields.${field}`)).filter(Boolean);
    text = names.length ? new Intl.ListFormat(language, { type: "unit" }).format(names) : t("lunaAssistant.none");
  } else if (typeof value === "number") {
    if (name === "changePercent") text = formatPercent(language, value);
    else if (name === "followerChange") text = formatChange(language, value);
    else text = formatCount(language, value);
  } else {
    text = known(t, `lunaAssistant.formats.${value}`);
  }
  return text ? { key: fact.key, category, label, text } : null;
}

/** Facts named by one or more points of a report, each once, in the order of the server. */
export function factsOf(content, points) {
  const keys = new Set(points.flatMap((point) => point?.basis ?? []));
  return (content?.facts ?? []).filter((fact) => keys.has(fact.key));
}

/** The limit that is used up, or null. Nothing is concluded when the server sends no limits. */
export function usedUpLimit(limits) {
  for (const name of ["month", "day"]) {
    const limit = limits?.[name];
    if (limit && limit.used >= limit.limit) return { name, resetAt: limit.resetAt };
  }
  return null;
}

/** Points of the follower line in a `width` x `height` box. Only real days are drawn; the x axis is the calendar. */
export function followerPoints(days, width, height) {
  const at = (day) => Date.parse(`${day}T00:00:00Z`);
  const first = at(days[0]?.day);
  const span = at(days.at(-1)?.day) - first || 1;
  const values = days.map((d) => d.followers);
  const min = Math.min(...values);
  const range = Math.max(...values) - min;
  return days.map((d) => ({
    ...d,
    x: ((at(d.day) - first) / span) * width,
    y: range ? height - ((d.followers - min) / range) * height : height / 2,
  }));
}
