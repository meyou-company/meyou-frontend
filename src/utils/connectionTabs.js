export const CONNECTION_TAB_IDS = ["friends", "followers", "following", "vip"];

export const CONNECTION_TABS = [
  {
    id: "friends",
    labelKey: "friends.page.tabFriends",
    emptyKey: "friends.page.emptyFriends",
    action: "unsubscribe",
  },
  {
    id: "followers",
    labelKey: "friends.page.tabFollowers",
    emptyKey: "friends.page.emptyFollowers",
    action: "subscribe",
  },
  {
    id: "following",
    labelKey: "friends.page.tabFollowing",
    emptyKey: "friends.page.emptyFollowing",
    action: "unsubscribe",
  },
  {
    id: "vip",
    labelKey: "friends.page.tabVip",
    emptyKey: "friends.page.emptyVip",
    action: null,
  },
];

export const EMPTY_CONNECTION_COUNTS = {
  friends: 0,
  followers: 0,
  following: 0,
  vip: 0,
};

export function actionForConnectionTab(tabId) {
  const tab = CONNECTION_TABS.find((item) => item.id === tabId);
  return tab?.action ?? null;
}

export function parseConnectionTab(value) {
  return CONNECTION_TAB_IDS.includes(value) ? value : "friends";
}

export function normalizeConnectionCounts(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  return {
    friends: Number.isFinite(source.friends) ? source.friends : 0,
    followers: Number.isFinite(source.followers) ? source.followers : 0,
    following: Number.isFinite(source.following) ? source.following : 0,
    vip: Number.isFinite(source.vip) ? source.vip : 0,
  };
}

/** Counters after one confirmed change; `null` (never loaded) stays unknown instead of turning into a zero. */
export function moveConnectionCounts(counts, tabId, user) {
  if (!counts) return counts;
  const next = { ...counts, [tabId]: Math.max(0, counts[tabId] - 1) };
  // Unfollowed a friend: they still follow me. Followed a follower back: now we are friends.
  if (tabId === "friends" && user?.isFollowingMe !== false) next.followers += 1;
  if (tabId === "followers") next.friends += 1;
  return next;
}

/** Case, accents and extra spaces do not matter; "İ" and "i" match too. */
function foldText(value) {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Username (with or without "@"), first name, last name, or both in any order. */
export function matchesConnectionQuery(user, query) {
  const needle = foldText(query).replace(/^@/, "");
  if (!needle) return true;
  const first = foldText(user?.firstName);
  const last = foldText(user?.lastName);
  return [foldText(user?.username), `${first} ${last}`.trim(), `${last} ${first}`.trim()].some(
    (text) => text.includes(needle),
  );
}
