import { conversationDisplayTitle } from "./lunaConversations.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const SNIPPET_LEAD = 40;

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** today | yesterday | week | earlier, by the user's own calendar day. */
export function conversationAge(updatedAt, now = new Date()) {
  const time = new Date(updatedAt ?? "").getTime();
  if (Number.isNaN(time)) return "earlier";
  // Rounded: a day with a clock change has 23 or 25 hours.
  const days = Math.round((startOfDay(now) - startOfDay(new Date(time))) / DAY_MS);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return days < 7 ? "week" : "earlier";
}

/** Groups the list in the order of the API (newest first) and leaves out empty groups. */
export function groupConversations(conversations, now = new Date()) {
  const groups = [];
  for (const item of conversations) {
    const age = conversationAge(item.updatedAt, now);
    const group = groups.find((entry) => entry.age === age);
    if (group) group.items.push(item);
    else groups.push({ age, items: [item] });
  }
  return groups;
}

/** Filters the list on the screen: titles and last messages. Every message is searched by `searchAll`. */
export function filterConversations(conversations, query, untitled) {
  const needle = String(query ?? "").trim().toLocaleLowerCase();
  if (!needle) return conversations;
  return conversations.filter((item) =>
    `${conversationDisplayTitle(item, untitled)}\n${item.preview ?? ""}`.toLocaleLowerCase().includes(needle),
  );
}

/** Splits text around the matches: odd entries are the matches. */
export function splitMatches(text, query) {
  const needle = String(query ?? "").trim();
  if (!needle) return [text];
  const pattern = needle
    .replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&")
    .replace(/[iıİI]/g, "[iıİI]"); // Turkish has two pairs of this letter; the server treats them as one
  return text.split(new RegExp(`(${pattern})`, "iu"));
}

/** One line of the found message that begins shortly before the match. */
export function searchSnippet(text, query) {
  let source = String(text ?? "");
  // Markdown marks are noise here, unless the user looks for them.
  if (!/[*`~#|]/.test(query)) source = source.replace(/\*{1,3}|~~|`+|^\s*#{1,6}\s|\|/gm, " ");
  const line = source.replace(/\s+/g, " ").trim();
  const [before] = splitMatches(line, query);
  if (before.length === line.length || before.length <= SNIPPET_LEAD) return line;
  const cut = line.indexOf(" ", before.length - SNIPPET_LEAD);
  return `…${line.slice(cut >= 0 && cut < before.length ? cut + 1 : before.length - SNIPPET_LEAD)}`;
}
