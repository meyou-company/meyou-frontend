import { useCallback, useRef, useState } from 'react';
import { toast } from 'sonner';
import { i18n } from '../i18n';
import { postsApi } from '../services/postsApi';
import { getApiErrorMessage } from '../utils/getApiErrorMessage';
import { mergeCommentResponse, mergeLikeResponse } from '../utils/mergePostActionResponse';
import { extractCreatedRepostFromResponse, mergeRepostIntoFeedList } from '../utils/repostFeed';
import {
  normalizeComment,
  organizeComments,
  countPostReplies,
} from '../utils/mapApiPostToFeedItem';
import { clearPostLikeOverride, persistPostLike } from '../utils/postLikePersistence';
import {
  isPostOwner,
  getDeleteTargetPostId,
  getOriginalPostIdFromRepost,
  isMyRepost,
  resolvePostMenuPermissions,
} from '../utils/postMenuPermissions';
import { findCommentInTree, updateCommentInTree } from '../utils/commentTree';
import {
  applyCommentLikeToggle,
  mergeCommentLikeResponse,
} from '../utils/mergeCommentLikeResponse';
import { getCommentBackendId, mapApiPostToFeedItem, stringifyCommentId } from '../utils/mapApiPostToFeedItem';
import { getOwnerVipEnabled } from '../utils/profileVipUi';
import { useAuthStore } from '../zustand/useAuthStore';
import {
  FIRST_PAGE_FEED_CACHE_KEY,
  listFeedCacheKeys,
  parseFirstPageFeedCacheRaw,
  writeFirstPageFeedCache,
} from '../utils/feedCache';

function removeDeletedPostFromCaches(postId) {
  if (typeof window === 'undefined' || !postId) return;
  const targetId = String(postId);
  try {
    listFeedCacheKeys().forEach((key) => {
      const raw = window.localStorage.getItem(key);
      if (!raw) return;
      if (key === FIRST_PAGE_FEED_CACHE_KEY) {
        const { viewerId, posts } = parseFirstPageFeedCacheRaw(raw);
        const next = posts.filter((p) => String(p?.id) !== targetId);
        writeFirstPageFeedCache(next, viewerId);
        return;
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      const next = parsed.filter((p) => String(p?.id) !== targetId);
      if (next.length) {
        window.localStorage.setItem(key, JSON.stringify(next));
      } else {
        window.localStorage.removeItem(key);
      }
    });
  } catch {
    // ignore cache sync errors
  }
}

function syncPostInCaches(postId, updater) {
  if (typeof window === 'undefined' || !postId || typeof updater !== 'function') return;
  const targetId = String(postId);
  try {
    listFeedCacheKeys().forEach((key) => {
      const raw = window.localStorage.getItem(key);
      if (!raw) return;
      if (key === FIRST_PAGE_FEED_CACHE_KEY) {
        const { viewerId, posts } = parseFirstPageFeedCacheRaw(raw);
        const next = posts.map((p) => (String(p?.id) === targetId ? updater(p) : p));
        writeFirstPageFeedCache(next, viewerId);
        return;
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      const next = parsed.map((p) => (String(p?.id) === targetId ? updater(p) : p));
      window.localStorage.setItem(key, JSON.stringify(next));
    });
  } catch {
    // ignore cache sync errors
  }
}

function isPostNotFoundError(error) {
  const status = error?.response?.status;
  const msg = String(getApiErrorMessage(error) || '').toLowerCase();
  return status === 404 || msg.includes('post not found');
}

function applyFeedAfterRepostRemoved(prev, repostPostId, originalPostId) {
  const deletedId = String(repostPostId);
  return prev
    .filter((p) => String(p.id) !== deletedId)
    .map((p) => {
      if (!originalPostId || String(p.id) !== String(originalPostId)) {
        return p;
      }
      return {
        ...p,
        viewerState: {
          ...p.viewerState,
          isReposted: false,
        },
        counts: {
          ...p.counts,
          reposts: Math.max(0, (p.counts?.reposts ?? 0) - 1),
        },
      };
    });
}

/**
 * Спільна логіка like / comment / repost / delete для глобальної стрічки та профілю.
 * Оновлює пост локально після відповіді API (без повторного GET).
 */
export function usePostFeedActions(
  setFeedPosts,
  { currentUserId, feedOwnerId, refetchFeed, readOnly = false } = {}
) {
  /** Який пост має відкриту секцію коментарів (toggle по іконці comments). */
  const [commentsOpenPostId, setCommentsOpenPostId] = useState(null);
  const [commentDraft, setCommentDraft] = useState('');
  const ownerVipEnabled = useAuthStore((s) => getOwnerVipEnabled(s.user));
  const [replyOpenCommentId, setReplyOpenCommentId] = useState(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [sharePost, setSharePost] = useState(null);
  const [editingPost, setEditingPost] = useState(null);
  const [deleteConfirmPost, setDeleteConfirmPost] = useState(null);
  const [isDeletingPost, setIsDeletingPost] = useState(false);
  const [isSavingEditPost, setIsSavingEditPost] = useState(false);
  const [likingCommentId, setLikingCommentId] = useState(null);
  const replyDraftsRef = useRef({});
  const replyDraftSyncRef = useRef('');
  const inflight = useRef({});

  const patchPost = useCallback(
    (postId, updater) => {
      if (!postId || typeof updater !== 'function') return;
      const targetId = String(postId);
      setFeedPosts((prev) => prev.map((p) => (String(p.id) === targetId ? updater(p) : p)));
      syncPostInCaches(postId, updater);
    },
    [setFeedPosts]
  );

  const run = useCallback(async (key, fn) => {
    if (inflight.current[key]) return;
    inflight.current[key] = true;
    try {
      await fn();
    } finally {
      delete inflight.current[key];
    }
  }, []);

  const dropPostEverywhere = useCallback(
    (postId) => {
      if (!postId) return;
      setFeedPosts((prev) => prev.filter((p) => String(p.id) !== String(postId)));
      removeDeletedPostFromCaches(postId);
      setCommentsOpenPostId((openId) => {
        if (openId != null && String(openId) === String(postId)) {
          setCommentDraft('');
          return null;
        }
        return openId;
      });
    },
    [setFeedPosts]
  );

  const onLike = useCallback(
    (post) => {
      if (readOnly) return;
      run(`like-${post.id}`, async () => {
        try {
          const data = await postsApi.like(post.id);
          patchPost(post.id, (p) => {
            const next = mergeLikeResponse(p, data);
            persistPostLike(post.id, next?.viewerState?.isLiked === true);
            return next;
          });
        } catch (e) {
          if (isPostNotFoundError(e)) {
            dropPostEverywhere(post.id);
            return;
          }
          const msg = getApiErrorMessage(e) || i18n.t('posts.toast.likeFailed');
          toast.error(msg);
        }
      });
    },
    [patchPost, run, dropPostEverywhere, readOnly]
  );

  const handleRepostToFeed = useCallback(
    async (post, fullText) => {
      if (readOnly) return null;
      if (!post?.id) throw new Error('post required');
      if (post.viewerState?.isReposted) {
        return null;
      }
      try {
        const data = await postsApi.repost(post.id, fullText);
        const created = extractCreatedRepostFromResponse(data, post);

        setFeedPosts((prev) =>
          mergeRepostIntoFeedList(prev, post, data, {
            currentUserId,
            feedOwnerId,
          })
        );

        if (!created && typeof refetchFeed === 'function') {
          const shouldRefetch =
            !feedOwnerId || (currentUserId && String(feedOwnerId) === String(currentUserId));
          if (shouldRefetch) {
            await refetchFeed();
          }
        }

        return data;
      } catch (e) {
        if (isPostNotFoundError(e)) {
          dropPostEverywhere(post.id);
        }
        const msg = getApiErrorMessage(e) || i18n.t('posts.toast.repostFailed');
        throw new Error(msg);
      }
    },
    [setFeedPosts, currentUserId, feedOwnerId, refetchFeed, dropPostEverywhere, readOnly]
  );

  const isCommentsOpen = useCallback(
    (postId) => commentsOpenPostId != null && String(commentsOpenPostId) === String(postId),
    [commentsOpenPostId]
  );

  const loadComments = useCallback(
    (postId) => {
      if (!postId) return;
      run(`comments-load-${postId}`, async () => {
        try {
          const list = await postsApi.listComments(postId, { page: 1, limit: 50 });
          const organized = organizeComments(Array.isArray(list) ? list : []);
          patchPost(postId, (p) => ({
            ...p,
            comments: organized,
            counts: {
              ...p.counts,
              comments: Math.max(p.counts?.comments ?? 0, organized.length),
              replies: countPostReplies(organized),
            },
          }));
        } catch (e) {
          const msg = getApiErrorMessage(e);
          if (msg) toast.error(msg);
        }
      });
    },
    [patchPost, run]
  );

  const submitComment = useCallback(
    (post, text) => {
      if (readOnly) return;
      const t = (text || '').trim();
      if (!t) return;
      run(`comment-${post.id}`, async () => {
        try {
          const data = await postsApi.addComment(post.id, t);
          patchPost(post.id, (p) => mergeCommentResponse(p, data, t));
          loadComments(post.id);
          setCommentDraft('');
        } catch (e) {
          if (isPostNotFoundError(e)) {
            dropPostEverywhere(post.id);
            return;
          }
          const msg = getApiErrorMessage(e) || i18n.t('posts.toast.commentFailed');
          toast.error(msg);
        }
      });
    },
    [patchPost, run, loadComments, dropPostEverywhere, readOnly]
  );

  const patchCommentOnPost = useCallback(
    (postId, commentId, updater) => {
      patchPost(postId, (p) => {
        const prev = Array.isArray(p.comments) ? p.comments : [];
        const next = prev.map((c) => (String(c?.id) === String(commentId) ? updater(c) : c));
        return {
          ...p,
          comments: next,
          counts: {
            ...p.counts,
            replies: countPostReplies(next),
          },
        };
      });
    },
    [patchPost]
  );

  const loadReplies = useCallback(
    (postId, commentId, { limit = 50 } = {}) => {
      if (!postId || !commentId) return Promise.resolve();
      return run(`replies-load-${commentId}`, async () => {
        try {
          const list = await postsApi.listReplies(commentId, { page: 1, limit });
          const replies = (Array.isArray(list) ? list : [])
            .map((r) => normalizeComment(r, { isReply: true }))
            .filter(Boolean);
          patchCommentOnPost(postId, commentId, (c) => ({
            ...c,
            replies,
            repliesLoaded: true,
            repliesCount: Math.max(c.repliesCount ?? 0, replies.length),
          }));
        } catch (e) {
          const msg = getApiErrorMessage(e) || i18n.t('posts.toast.repliesLoadFailed');
          toast.error(msg);
        }
      });
    },
    [run, patchCommentOnPost]
  );

  const openReplyComposer = useCallback(
    (post, commentId) => {
      if (readOnly) return;
      if (!commentId) return;
      setReplyOpenCommentId((prev) => {
        if (prev != null && String(prev) !== String(commentId)) {
          replyDraftsRef.current[String(prev)] = replyDraftSyncRef.current;
        }
        const nextDraft = replyDraftsRef.current[String(commentId)] ?? '';
        replyDraftSyncRef.current = nextDraft;
        setReplyDraft(nextDraft);
        return commentId;
      });
      const comment = (post?.comments ?? []).find((c) => String(c?.id) === String(commentId));
      if (comment && (comment.repliesCount ?? 0) > 0 && !comment.repliesLoaded) {
        loadReplies(post.id, commentId, { limit: 50 });
      }
    },
    [loadReplies, readOnly]
  );

  const setReplyDraftForOpen = useCallback((text) => {
    replyDraftSyncRef.current = text;
    setReplyDraft(text);
    setReplyOpenCommentId((openId) => {
      if (openId != null) replyDraftsRef.current[String(openId)] = text;
      return openId;
    });
  }, []);

  const closeReplyComposer = useCallback(() => {
    if (replyOpenCommentId != null) {
      replyDraftsRef.current[String(replyOpenCommentId)] = replyDraft;
    }
    setReplyOpenCommentId(null);
  }, [replyOpenCommentId, replyDraft]);

  const submitReply = useCallback(
    (post, parentCommentId, text) => {
      if (readOnly) return;
      const t = (text || '').trim();
      if (!t || !post?.id || !parentCommentId) return;
      run(`reply-${parentCommentId}`, async () => {
        try {
          await postsApi.addReply(parentCommentId, t);
          await loadReplies(post.id, parentCommentId, { limit: 100 });
          patchCommentOnPost(post.id, parentCommentId, (c) => ({
            ...c,
            repliesExpanded: true,
          }));
          replyDraftsRef.current[String(parentCommentId)] = '';
          setReplyDraft('');
          setReplyOpenCommentId(null);
        } catch (e) {
          if (isPostNotFoundError(e)) {
            dropPostEverywhere(post.id);
            return;
          }
          const msg = getApiErrorMessage(e) || i18n.t('posts.toast.replyFailed');
          toast.error(msg);
        }
      });
    },
    [run, loadReplies, patchCommentOnPost, dropPostEverywhere, readOnly]
  );

  const showMoreReplies = useCallback(
    (post, commentId) => {
      if (!post?.id || !commentId) return;
      const comment = (post.comments ?? []).find((c) => String(c?.id) === String(commentId));
      if (!comment) return;
      patchCommentOnPost(post.id, commentId, (c) => ({
        ...c,
        repliesExpanded: true,
      }));
      if (!comment.repliesLoaded) {
        loadReplies(post.id, commentId, { limit: 100 });
      }
    },
    [patchCommentOnPost, loadReplies]
  );

  const onEditComment = useCallback(
    (post, commentId, text, { parentId, isReply } = {}) => {
      if (readOnly) return;
      const t = (text || '').trim();
      if (!t || !post?.id || !commentId) return;
      patchPost(post.id, (p) => {
        const prevComments = Array.isArray(p.comments) ? p.comments : [];
        let nextComments;
        if (isReply && parentId) {
          nextComments = prevComments.map((c) => {
            if (String(c?.id) !== String(parentId)) return c;
            const replies = (c.replies ?? []).map((r) =>
              String(r?.id) === String(commentId) ? { ...r, content: t } : r
            );
            return { ...c, replies };
          });
        } else {
          nextComments = prevComments.map((c) =>
            String(c?.id) === String(commentId) ? { ...c, content: t } : c
          );
        }
        return {
          ...p,
          comments: nextComments,
          counts: {
            ...p.counts,
            replies: countPostReplies(nextComments),
          },
        };
      });
    },
    [patchPost, readOnly]
  );

  const onLikeComment = useCallback(
    (post, commentId) => {
      if (readOnly) return;
      if (!post?.id || likingCommentId) return;

      const id =
        typeof commentId === 'object' && commentId !== null
          ? getCommentBackendId(commentId)
          : stringifyCommentId(commentId);

      if (!id || String(id) === String(post.id)) {
        toast.error(i18n.t('posts.toast.commentIdMissing'));
        return;
      }

      const comment = findCommentInTree(post.comments, id);

      if (!comment) {
        toast.error(i18n.t('posts.toast.commentNotFound'));
        return;
      }

      const apiId = getCommentBackendId(comment) ?? id;
      const snapshot = {
        ...comment,
        viewerState: { ...comment.viewerState },
      };

      setLikingCommentId(apiId);
      patchPost(post.id, (p) => ({
        ...p,
        comments: updateCommentInTree(p.comments, apiId, applyCommentLikeToggle),
      }));

      run(`comment-like-${apiId}`, async () => {
        try {
          const res = await postsApi.likeComment(apiId);
          patchPost(post.id, (p) => ({
            ...p,
            comments: updateCommentInTree(p.comments, apiId, (c) =>
              mergeCommentLikeResponse(c, res)
            ),
          }));
        } catch (e) {
          patchPost(post.id, (p) => ({
            ...p,
            comments: updateCommentInTree(p.comments, apiId, () => snapshot),
          }));
          toast.error(getApiErrorMessage(e) || i18n.t('posts.toast.commentLikeFailed'));
        } finally {
          setLikingCommentId(null);
        }
      });
    },
    [likingCommentId, patchPost, run, readOnly]
  );

  const onDeleteComment = useCallback(
    (post, commentId, { parentId, isReply } = {}) => {
      if (readOnly) return;
      if (!post?.id || !commentId) return;
      run(`comment-delete-${post.id}-${commentId}`, async () => {
        try {
          await postsApi.deleteComment(commentId);
          patchPost(post.id, (p) => {
            const prevComments = Array.isArray(p.comments) ? p.comments : [];
            let nextComments;
            if (isReply && parentId) {
              nextComments = prevComments.map((c) => {
                if (String(c?.id) !== String(parentId)) return c;
                const replies = (c.replies ?? []).filter(
                  (r) => String(r?.id) !== String(commentId)
                );
                return {
                  ...c,
                  replies,
                  repliesCount: Math.max(0, (c.repliesCount ?? 0) - 1),
                };
              });
            } else {
              nextComments = prevComments.filter((c) => String(c?.id) !== String(commentId));
            }
            return {
              ...p,
              comments: nextComments,
              counts: {
                ...p.counts,
                comments: isReply
                  ? (p.counts?.comments ?? prevComments.length)
                  : Math.max(0, (p.counts?.comments ?? prevComments.length) - 1),
                replies: countPostReplies(nextComments),
              },
            };
          });
          if (!isReply) loadComments(post.id);
        } catch (e) {
          const msg = getApiErrorMessage(e) || i18n.t('posts.toast.commentDeleteFailed');
          toast.error(msg);
        }
      });
    },
    [run, patchPost, loadComments, readOnly]
  );

  const openComments = useCallback(
    (postId) => {
      if (readOnly) return;
      setCommentsOpenPostId((id) => {
        const willOpen = !(id != null && String(id) === String(postId));
        if (!willOpen) {
          setCommentDraft('');
          setReplyOpenCommentId(null);
          setReplyDraft('');
          return null;
        }
        setCommentDraft('');
        setReplyOpenCommentId(null);
        setReplyDraft('');
        loadComments(postId);
        return postId;
      });
    },
    [loadComments, readOnly]
  );

  const performDeletePost = useCallback(
    (post) => {
      if (readOnly) return;
      const perms = resolvePostMenuPermissions(post, currentUserId);
      if (!perms.canDelete && !perms.canRemoveFromFeed) return;

      const deleteId = getDeleteTargetPostId(post);
      if (!deleteId) return;

      const removingMyRepost = isMyRepost(post, currentUserId);
      const originalPostId = removingMyRepost ? getOriginalPostIdFromRepost(post) : null;

      run(`delete-${deleteId}`, async () => {
        setIsDeletingPost(true);
        try {
          await postsApi.deletePost(deleteId);

          setFeedPosts((prev) =>
            removingMyRepost
              ? applyFeedAfterRepostRemoved(prev, deleteId, originalPostId)
              : prev.filter((p) => String(p.id) !== deleteId)
          );

          if (removingMyRepost && originalPostId) {
            syncPostInCaches(originalPostId, (p) => ({
              ...p,
              viewerState: { ...p.viewerState, isReposted: false },
              counts: {
                ...p.counts,
                reposts: Math.max(0, (p.counts?.reposts ?? 0) - 1),
              },
            }));
          }

          clearPostLikeOverride(deleteId);
          removeDeletedPostFromCaches(deleteId);

          setCommentsOpenPostId((openId) => {
            if (openId != null && String(openId) === deleteId) {
              setCommentDraft('');
              return null;
            }
            return openId;
          });
          setDeleteConfirmPost(null);
          toast.success(
            removingMyRepost ? i18n.t('posts.toast.removedFromFeed') : i18n.t('posts.toast.deleted')
          );
        } catch (e) {
          if (isPostNotFoundError(e)) {
            dropPostEverywhere(deleteId);
            setDeleteConfirmPost(null);
            return;
          }
          const status = e?.response?.status;
          let msg = getApiErrorMessage(e) || i18n.t('posts.toast.deleteFailed');
          if (
            removingMyRepost &&
            (status === 401 || status === 403) &&
            /unauthorized|forbidden|доступ/i.test(msg)
          ) {
            msg = i18n.t('posts.toast.deleteRepostDenied');
          }
          toast.error(msg);
        } finally {
          setIsDeletingPost(false);
        }
      });
    },
    [run, setFeedPosts, dropPostEverywhere, currentUserId, readOnly]
  );

  const requestDeletePost = useCallback(
    (post) => {
      if (readOnly) return;
      const perms = resolvePostMenuPermissions(post, currentUserId);
      if (!perms.canDelete && !perms.canRemoveFromFeed) return;
      setDeleteConfirmPost(post);
    },
    [currentUserId, readOnly]
  );

  const cancelDeletePost = useCallback(() => {
    if (!isDeletingPost) setDeleteConfirmPost(null);
  }, [isDeletingPost]);

  const confirmDeletePost = useCallback(() => {
    if (readOnly) return;
    if (deleteConfirmPost) performDeletePost(deleteConfirmPost);
  }, [deleteConfirmPost, performDeletePost, readOnly]);

  const openEditPost = useCallback(
    (post) => {
      if (readOnly) return;
      const { canEdit } = resolvePostMenuPermissions(post, currentUserId);
      if (!canEdit) return;
      setEditingPost(post);
    },
    [currentUserId, readOnly]
  );

  const closeEditPost = useCallback(() => {
    if (!isSavingEditPost) setEditingPost(null);
  }, [isSavingEditPost]);

  const saveEditPost = useCallback(
    async ({ text, media, location }) => {
      if (readOnly) return;
      const post = editingPost;
      const { canEdit } = resolvePostMenuPermissions(post, currentUserId);
      if (!post?.id || !canEdit) return;
      setIsSavingEditPost(true);
      try {
        await postsApi.update(post.id, {
          fullText: text,
          media,
          location,
        });
        patchPost(post.id, (p) => ({
          ...p,
          text,
          location,
          media: Array.isArray(media) ? media : p.media,
        }));
        setEditingPost(null);
        toast.success(i18n.t('posts.toast.updated'));
      } catch (e) {
        const msg = getApiErrorMessage(e) || i18n.t('posts.toast.updateFailed');
        toast.error(msg);
      } finally {
        setIsSavingEditPost(false);
      }
    },
    [editingPost, patchPost, currentUserId, readOnly]
  );

  /** «Open to everyone» / «VIP only» of my own post; null where there is nothing to change. */
  const vipActionOf = (post) => {
    const isVip = post?.visibility === 'VIP';
    if (readOnly || !isPostOwner(post, currentUserId)) return null;
    if (!isVip && !(ownerVipEnabled && post.visibility === 'PUBLIC')) return null;
    return {
      label: i18n.t(isVip ? 'vipContent.makePublic' : 'vipContent.makeVip'),
      run: () =>
        run(`vip-${post.id}`, async () => {
          try {
            const saved = mapApiPostToFeedItem(
              await postsApi.update(post.id, { visibility: isVip ? 'PUBLIC' : 'VIP' }),
            );
            patchPost(post.id, (p) => ({ ...p, visibility: saved.visibility, media: saved.media }));
            toast.success(i18n.t(isVip ? 'vipContent.nowPublic' : 'vipContent.nowVip'), {
              description: !isVip && post.media?.length ? i18n.t('vipContent.exposedOne') : undefined,
            });
          } catch (e) {
            toast.error(getApiErrorMessage(e, 'posts.toast.updateFailed'));
          }
        }),
    };
  };

  const onSave = useCallback(
    (post) => {
      if (readOnly) return;
      if (!post?.id) return;

      run(`save-${post.id}`, async () => {
        const wasSaved = post.viewerState?.isSaved === true;

        try {
          if (wasSaved) {
            await postsApi.unsave(post.id);
          } else {
            await postsApi.save(post.id);
          }

          patchPost(post.id, (p) => ({
            ...p,
            viewerState: {
              ...p.viewerState,
              isSaved: !wasSaved,
            },
            counts: {
              ...p.counts,
              saves: wasSaved
                ? Math.max((p.counts?.saves ?? 1) - 1, 0)
                : (p.counts?.saves ?? 0) + 1,
            },
          }));
        } catch (e) {
          const msg =
            getApiErrorMessage(e) ||
            (wasSaved ? i18n.t('posts.toast.unsaveFailed') : i18n.t('posts.toast.saveFailed'));

          toast.error(msg);
        }
      });
    },
    [patchPost, run, readOnly]
  );

  const openSharePost = useCallback(
    (post) => {
      if (readOnly) return;
      if (post?.id) setSharePost(post);
    },
    [readOnly]
  );

  const closeSharePost = useCallback(() => {
    setSharePost(null);
  }, []);

  const handleSendToUsers = useCallback(
    async ({ postId, recipientUserIds, message }) => {
      if (readOnly) return null;
      if (!postId || !Array.isArray(recipientUserIds) || recipientUserIds.length === 0) {
        throw new Error(i18n.t('posts.validation.selectRecipients'));
      }
      try {
        return await postsApi.send(postId, {
          recipientUserIds,
          message: String(message ?? '').trim(),
        });
      } catch (e) {
        const msg = getApiErrorMessage(e) || i18n.t('posts.toast.sendFailed');
        const error = new Error(msg, { cause: e });
        error.sentRecipientUserIds = e.sentRecipientUserIds;
        throw error;
      }
    },
    [readOnly]
  );

  return {
    commentsOpenPostId,
    isCommentsOpen,
    commentDraft,
    setCommentDraft,
    toggleCommentsOpen: openComments,
    submitComment,
    onDeleteComment,
    onLikeComment,
    likingCommentId,
    onEditComment,
    loadComments,
    replyOpenCommentId,
    replyDraft,
    setReplyDraft: setReplyDraftForOpen,
    openReplyComposer,
    closeReplyComposer,
    submitReply,
    showMoreReplies,
    loadReplies,
    countPostReplies,
    onLike,
    handleRepostToFeed,
    onDeletePost: requestDeletePost,
    requestDeletePost,
    cancelDeletePost,
    confirmDeletePost,
    deleteConfirmPost,
    deleteConfirmIsRepost: deleteConfirmPost ? isMyRepost(deleteConfirmPost, currentUserId) : false,
    isDeletingPost,
    openEditPost,
    closeEditPost,
    saveEditPost,
    editingPost,
    isSavingEditPost,
    onSave,
    vipActionOf,
    sharePost,
    openSharePost,
    closeSharePost,
    handleSendToUsers,
  };
}
