import { mapApiPostToFeedItem } from "../../../../utils/mapApiPostToFeedItem";
import { uiLocaleToBcp47 } from "../../../../utils/formatSessionCountry";

/** Plain rows between two big photos of a month. */
const PLAIN_BETWEEN = 3;

/** Columns by the width of the gallery itself (phone / tablet / desktop), the same steps as in the mobile app. */
export const columnsFor = (width) => (width < 600 ? 3 : width < 900 ? 4 : 5);

/**
 * The photos a post adds to its author's gallery; reposts and videos add none. A photo I have no access to is a lock
 * without an address; an open photo of a closed post has no text, likes or link of its own (`postLocked`).
 */
export function photosOfPost(post) {
  const mapped = mapApiPostToFeedItem(post);
  if (!mapped?.id || mapped.isRepost) return [];
  const base = {
    type: "post",
    postId: mapped.id,
    post,
    postLocked: mapped.accessLocked,
    createdAt: mapped.createdAt,
  };
  const locked = (post.media ?? []).flatMap((item, at) =>
    item?.locked && item.type === "IMAGE"
      ? { ...base, id: `${mapped.id}:locked:${item.id ?? at}`, locked: true, order: item.order ?? at }
      : [],
  );
  const seen = new Map();
  const open = mapped.media.flatMap((item) => {
    if (item.type !== "IMAGE") return [];
    const copy = seen.get(item.url) ?? 0;
    seen.set(item.url, copy + 1);
    return {
      ...base,
      id: `${mapped.id}:${item.url}${copy ? `:${copy}` : ""}`,
      url: item.url,
      order: item.order,
      // The single picture of an old post has the id of the post.
      mediaId: item.id ?? mapped.id,
      vip: item.vipOnly === true,
    };
  });
  return [...open, ...locked].sort((a, b) => a.order - b.order);
}

export const avatarPhoto = (url) => (url ? { id: "avatar", type: "avatar", url } : null);

/** Replaces the photos of one post by its new copy; without a copy they are removed. */
export function withPostPhotos(photos, postId, post) {
  const at = photos.findIndex((photo) => photo.postId === postId);
  if (at < 0) return photos;
  const rest = photos.filter((photo) => photo.postId !== postId);
  return [...rest.slice(0, at), ...(post ? photosOfPost(post) : []), ...rest.slice(at)];
}

function monthKey(value) {
  const at = new Date(value ?? "");
  return Number.isNaN(at.getTime()) ? null : `${at.getFullYear()}-${at.getMonth() + 1}`;
}

function monthLabel(key, language) {
  const locale = uiLocaleToBcp47(language);
  const [year, month] = key.split("-").map(Number);
  const text = new Date(year, month - 1, 1).toLocaleDateString(locale, {
    month: "long",
    year: "numeric",
  });
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

/**
 * The gallery by months in the server order (newest first). A month starts with a big photo and small ones beside it,
 * then come plain rows. Rows are cut from the start of a month, so the next page never moves what is already shown.
 * `offset`: photos the viewer shows before the gallery (the profile photo).
 */
export function photoMonths(photos, columns, language, offset = 0) {
  const months = [];
  photos.forEach((photo, i) => {
    const last = months.at(-1);
    // A photo without a date stays with its neighbours.
    const key = monthKey(photo.createdAt) ?? last?.key ?? null;
    const placed = { photo, index: i + offset };
    if (last && last.key === key) last.placed.push(placed);
    else months.push({ key, placed: [placed] });
  });

  const featured = 1 + (columns - 2) * 2;
  return months.map(({ key, placed }) => {
    const rows = [];
    let plain = PLAIN_BETWEEN;
    let side = "start";
    for (let at = 0; at < placed.length; ) {
      const big = plain >= PLAIN_BETWEEN && placed.length - at >= featured;
      const cut = placed.slice(at, at + (big ? featured : columns));
      rows.push({ key: cut[0].photo.id, side: big ? side : null, photos: cut });
      if (big) side = side === "start" ? "end" : "start";
      plain = big ? 0 : plain + 1;
      at += cut.length;
    }
    return {
      key: `${key}:${placed[0].index}`,
      label: key ? monthLabel(key, language) : null,
      rows,
    };
  });
}
