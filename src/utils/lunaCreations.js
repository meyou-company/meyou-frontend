/** Pure helpers for strategies, content plans, ideas and drafts of the Luna personal assistant. */
import { countPostChars } from "./postText";

export const CREATION_GOALS = [
  "PROFILE_GROWTH", "AUDIENCE_ACTIVITY", "PROFESSIONAL_PROFILE", "BUSINESS", "INTERESTING_CONTENT", "PERSONAL_BRAND", "CUSTOM",
];
export const CREATION_FORMATS = ["POST", "PHOTO", "STORY", "VIDEO", "LIVE"];
export const CREATION_STYLES = [
  "FRIENDLY", "PROFESSIONAL", "EMOTIONAL", "INFORMATIVE", "CREATIVE", "HUMOROUS", "PROMOTIONAL", "CUSTOM",
];
export const DRAFT_TYPES = [
  "POST_TEXT", "TITLES", "PHOTO_CAPTION", "VIDEO_DESCRIPTION", "STORY_TEXT", "VIDEO_SCRIPT", "LIVE_IDEAS", "HASHTAGS",
  "CALLS_TO_ACTION",
];
export const ITEM_PURPOSES = ["ENGAGE", "INFORM", "INSPIRE", "ENTERTAIN", "CONNECT", "PROMOTE"];
export const PLAN_DAYS = [7, 14, 30];
export const IDEA_COUNTS = [3, 5, 10];
export const TOPIC_MAX = 300;
export const WISH_MAX = 200;
export const DRAFT_TEXT_MAX = 5000;

const DRAFT_FOR_FORMAT = {
  POST: "POST_TEXT", PHOTO: "PHOTO_CAPTION", STORY: "STORY_TEXT", VIDEO: "VIDEO_SCRIPT", LIVE: "LIVE_IDEAS",
};

/** The quota a kind belongs to; the names of the server. */
export const creationGroup = (kind) => (kind === "PLAN" || kind === "STRATEGY" ? "plans" : "texts");

/** The same rule as on the server, only to say before the request that a plan would be too large. */
export const planItemCount = (days, perWeek) =>
  perWeek >= 7 ? days : Math.max(1, Math.round((days * perWeek) / 7));

const pad = (n) => String(n).padStart(2, "0");
/** Calendar day of the user as YYYY-MM-DD, `offset` days from today. */
export function localDay(offset = 0, now = new Date()) {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Entries in calendar order; entries of one day stay as they are. */
export const sortItems = (items) => [...(items ?? [])].sort((a, b) => a.date.localeCompare(b.date));

/** Whole weeks, Monday first, from the first to the last entry: [[{ day, items }]]. */
export function planWeeks(items) {
  const sorted = sortItems(items);
  if (!sorted.length) return [];
  const at = (day) => new Date(`${day}T00:00:00Z`);
  const cursor = at(sorted[0].date);
  cursor.setUTCDate(cursor.getUTCDate() - ((cursor.getUTCDay() + 6) % 7));
  const last = at(sorted.at(-1).date);
  const weeks = [];
  // An entry may be moved far away; a list shows it, the calendar stays usable.
  while (cursor <= last && weeks.length < 16) {
    const week = Array.from({ length: 7 }, () => {
      const day = cursor.toISOString().slice(0, 10);
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      return { day, items: sorted.filter((item) => item.date === day) };
    });
    weeks.push(week);
  }
  return weeks;
}

/** What the user asks for when an idea or an entry of a plan becomes a draft. */
export const draftFromIdea = ({ format, title, topic, idea }) => ({
  type: DRAFT_FOR_FORMAT[format] ?? "POST_TEXT",
  topic: Array.from([title || topic, idea].filter(Boolean).join(". ")).slice(0, TOPIC_MAX).join(""),
});

export const parseHashtags = (text) => [
  ...new Set(
    String(text ?? "")
      .split(/[\s,#]+/)
      .filter((tag) => /^[\p{L}\p{M}\p{N}_]{2,50}$/u.test(tag) && !/^\p{N}+$/u.test(tag))
      .map((tag) => `#${tag}`),
  ),
];

/** The text as it is copied or handed to the post editor. */
export const draftAsText = ({ text, hashtags }) =>
  [String(text ?? "").trim(), (hashtags ?? []).join(" ")].filter(Boolean).join("\n\n");

export const isDraftTooLong = (text) => countPostChars(text) > DRAFT_TEXT_MAX;
