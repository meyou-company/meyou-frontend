import { getCommentBackendId } from "./mapApiPostToFeedItem";

/** ID автора допису з різних форматів API. */
export function getPostAuthorId(post) {
  if (!post) return "";
  const id =
    post.author?.id ?? post.authorId ?? post.userId ?? post.author_id ?? null;
  return id != null ? String(id) : "";
}

export function isPostOwner(post, currentUserId) {
  const uid =
    currentUserId != null && currentUserId !== ""
      ? String(currentUserId)
      : "";
  const authorId = getPostAuthorId(post);
  return Boolean(uid && authorId && uid === authorId);
}

/** Мій репост у стрічці (картка з originalPost, автор — я). */
export function isMyRepost(post, currentUserId) {
  const hasOriginal = Boolean(post?.originalPostId || post?.originalPost);
  if (!hasOriginal) return false;
  return isPostOwner(post, currentUserId);
}

/** DELETE лише id картки репосту, ніколи originalPostId. */
export function getDeleteTargetPostId(post) {
  if (!post?.id) return "";
  return String(post.id);
}

export function getOriginalPostIdFromRepost(post) {
  if (!post) return null;
  const id = post.originalPostId ?? post.originalPost?.id ?? null;
  return id != null ? String(id) : null;
}

/**
 * «Поскаржитися»: лише на чужу картку з відомим автором (репост — сам репост, id картки).
 * Свій пост чи репост — ніколи.
 */
export function canReportPost(post, currentUserId) {
  const uid =
    currentUserId != null && currentUserId !== "" ? String(currentUserId) : "";
  const authorId = getPostAuthorId(post);
  return Boolean(uid && post?.id && authorId && authorId !== uid);
}

/** «Поскаржитися» на чужий збережений коментар чи відповідь з відомим автором; на свій — ніколи. */
export function canReportComment(comment, currentUserId) {
  const uid =
    currentUserId != null && currentUserId !== "" ? String(currentUserId) : "";
  const authorId = comment?.author?.id != null ? String(comment.author.id) : "";
  return Boolean(uid && authorId && authorId !== uid && getCommentBackendId(comment));
}

/**
 * Права меню ⋯.
 * Звичайний свій пост: редагування + видалення.
 * Свій репост: лише «Прибрати зі стрічки» (DELETE id репосту).
 * Чужий пост: «Поскаржитися» (`canReport`).
 */
export function resolvePostMenuPermissions(post, currentUserId) {
  const owner = isPostOwner(post, currentUserId);
  const myRepost = isMyRepost(post, currentUserId);
  const apiCanEdit =
    post?.permissions?.canEdit === true || post?.canEdit === true;
  const apiCanDelete =
    post?.permissions?.canDelete === true || post?.canDelete === true;
  const canShowMenu =
    myRepost || (!myRepost && (owner || apiCanEdit || apiCanDelete));

  return {
    isOwner: owner,
    isMyRepost: myRepost,
    canShowMenu,
    canEdit: !myRepost && (owner || apiCanEdit),
    canDelete: !myRepost && (owner || apiCanDelete),
    canRemoveFromFeed: myRepost,
    canReport: !owner && canReportPost(post, currentUserId),
  };
}
