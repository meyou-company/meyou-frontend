import { postsApi } from "../../../../services/postsApi";
import { mapApiPostToFeedItem } from "../../../../utils/mapApiPostToFeedItem";

/**
 * Owner operations on one photo. Every change starts from the server's current copy of the post, so a photo added or
 * removed elsewhere since the list was loaded is neither lost nor brought back.
 */

const isBlank = (post) =>
  !String(post?.fullText ?? post?.shortText ?? "").replace(/\u200B/g, "").trim();
const hasMediaList = (post) => Array.isArray(post?.media) && post.media.length > 0;
const isNotFound = (err) => err?.response?.status === 404;
const payload = (media) => media.map(({ url, type }, order) => ({ url, type, order }));

/** Deleting this photo leaves nothing in its post: the post goes too. */
export function deletesWholePost(photo) {
  return (mapApiPostToFeedItem(photo.post)?.media.length ?? 0) <= 1 && isBlank(photo.post);
}

async function currentPost(photo) {
  const post = await postsApi.getById(photo.postId);
  const media = mapApiPostToFeedItem(post)?.media ?? [];
  // An item without a URL cannot be sent back: refuse instead of silently dropping it.
  if (hasMediaList(post) && media.length !== post.media.length) {
    throw new Error("Post media cannot be rebuilt");
  }
  return { post, media, at: media.findIndex((item) => item.url === photo.url) };
}

/** @returns the updated post, or `null` when the post is gone. */
export async function removePhotoFromPost(photo) {
  let current;
  try {
    current = await currentPost(photo);
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }
  const { post, media, at } = current;
  if (at < 0) return post;
  const rest = media.filter((_, i) => i !== at);
  if (!rest.length && isBlank(post)) {
    try {
      await postsApi.deletePost(photo.postId);
    } catch (err) {
      if (!isNotFound(err)) throw err;
    }
    return null;
  }
  return postsApi.update(
    photo.postId,
    hasMediaList(post) ? { media: payload(rest) } : { imageUrl: "" },
  );
}

/** Puts the edited copy in place of the photo. @returns the updated post. */
export async function replacePhotoInPost(photo, url) {
  const { post, media, at } = await currentPost(photo);
  if (at < 0) throw new Error("Photo not found");
  return postsApi.update(
    photo.postId,
    hasMediaList(post)
      ? { media: payload(media.map((item, i) => (i === at ? { ...item, url } : item))) }
      : { imageUrl: url },
  );
}
