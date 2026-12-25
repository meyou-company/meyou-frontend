/**
 * Own-profile Friends counter: classified mutual friends from
 * GET /subscriptions/connections, never following/followers totals.
 * @param {number|null|undefined} classifiedFriendsCount
 * @param {number} previewLength
 * @returns {number}
 */
export function getOwnProfileFriendsCount(classifiedFriendsCount, previewLength = 0) {
  if (Number.isFinite(classifiedFriendsCount) && classifiedFriendsCount >= 0) {
    return classifiedFriendsCount;
  }
  return Number.isFinite(previewLength) && previewLength >= 0 ? previewLength : 0;
}

/**
 * Повертає кількість друзів з friendsCount API.
 * Бекенд: { followers, following, total } або число. Друзі — лише `total` (взаємні підписки);
 * підписники й підписки ніколи не підставляються замість нього.
 * Для власного профілю / сторінки «Друзі» не використовувати — там classified friends.
 * @param {number|{ followers?: number, following?: number, total?: number }|undefined} raw
 * @returns {number|undefined}
 */
export function getFriendsCountNumber(raw) {
  if (raw == null) return undefined;
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) return raw;
  if (typeof raw === "object") {
    if (typeof raw.total === "number" && Number.isFinite(raw.total) && raw.total >= 0) {
      return raw.total;
    }
  }
  return undefined;
}

/**
 * Нормалізує відповідь API списку друзів/підписників у масив об'єктів.
 * Підтримує: масив напряму, { items: [] }, { followers: [] }, { data: [] }, елементи з _id, isFollowingMe, amIFollowing, isFriend, isVip.
 */
export function normalizeFriendsApiResponse(response) {
  const data = response?.data ?? response;
  if (!data || typeof data !== "object") return [];
  let list = Array.isArray(data)
    ? data
    : (data.items ?? data.data ?? data.results ?? data.list ?? data.followers ?? []);
  if (!Array.isArray(list)) return [];
  return list.map((item) => {
    const u = item?.user ?? item?.followedUser ?? item?.follower ?? item;
    if (!u || typeof u !== "object") return null;
    return {
      id: u.id ?? u._id ?? u.userId ?? u.username,
      username:
        u.username ??
        u.userName ??
        u.nick ??
        u.nickname ??
        u.login ??
        u.slug ??
        u.handle ??
        null,
      firstName: u.firstName ?? u.first_name,
      lastName: u.lastName ?? u.last_name,
      avatarUrl: u.avatarUrl ?? u.avatar ?? u.avatar_url ?? u.profileImage,
      avatar: u.avatarUrl ?? u.avatar ?? u.avatar_url ?? u.profileImage,
      online: u.isOnline === true || u.online === true,
      isOnline: u.isOnline === true || u.online === true,
      lastSeenAt: u.lastSeenAt ?? null,
      isFollowingMe: Boolean(u.isFollowingMe),
      amIFollowing: Boolean(u.amIFollowing),
      isFriend: Boolean(u.isFriend),
      isVip: Boolean(u.isVip),
      vipEnabled: u.vipEnabled === true || u.vip_enabled === true,
    };
  }).filter(Boolean);
}

const listOf = (value) => (Array.isArray(value) ? value : value?.items);

const connectionId = (item) => {
  const raw = item?.user ?? item?.followedUser ?? item?.follower ?? item;
  return raw?.id ?? raw?._id ?? raw?.userId ?? raw?.username;
};

/**
 * Чи є у відповіді GET /users/:username дані, щоб визначити друзів. Без одного зі списків друзі невідомі
 * (це не «немає друзів»).
 */
export function hasFriendsData(u) {
  return Array.isArray(listOf(u?.friends))
    || (Array.isArray(listOf(u?.followers)) && Array.isArray(listOf(u?.following)));
}

/**
 * Друзі власника профілю (відповідь GET /users/:username): ті, хто є і в `followers`, і в `following`, без дублікатів.
 * Бекенд віддає обидва списки повністю (без пагінації), уже без заблокованих і неактивних акаунтів.
 * `isFriend` елемента не підходить: це зв'язок із глядачем, а не з власником профілю.
 */
export function getFriendsFromUser(u) {
  if (!hasFriendsData(u)) return [];
  let list = listOf(u.friends) ?? [];
  if (list.length === 0) {
    const waiting = new Set((listOf(u.followers) ?? []).map(connectionId).filter((id) => id != null));
    // `delete` is true only once per id, so a repeated row is not listed twice.
    list = (listOf(u.following) ?? []).filter((item) => waiting.delete(connectionId(item)));
  }
  return list.map((item) => {
    const f = item?.user ?? item?.followedUser ?? item?.follower ?? item;
    if (!f || typeof f !== "object") return null;
    return {
      ...f,
      id: f?.id ?? f?._id ?? f?.userId ?? f?.username,
      username:
        f?.username ??
        f?.userName ??
        f?.nick ??
        f?.nickname ??
        f?.login ??
        f?.slug ??
        f?.handle ??
        null,
      firstName: f?.firstName ?? f?.first_name,
      lastName: f?.lastName ?? f?.last_name,
      avatarUrl: f?.avatarUrl ?? f?.avatar ?? f?.avatar_url ?? f?.profileImage,
      avatar: f?.avatarUrl ?? f?.avatar ?? f?.avatar_url ?? f?.profileImage,
      online: f?.isOnline === true || f?.online === true,
      isOnline: f?.isOnline === true || f?.online === true,
      lastSeenAt: f?.lastSeenAt ?? null,
      isFollowingMe: f?.isFollowingMe === true,
      amIFollowing: f?.amIFollowing === true,
      isFriend: f?.isFriend === true,
      isVip: f?.isVip === true,
    };
  }).filter(Boolean);
}
