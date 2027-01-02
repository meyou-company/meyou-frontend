import { api, apiPath } from './api';
import { withoutUnknownField } from './vipContentApi';
import { conversationsApi } from './conversationsApi';
import { buildPostShareUrl } from '../utils/postShareUrl';
import { i18n } from '../i18n';
import { getApiErrorMessage } from '../utils/getApiErrorMessage';
import { useMessengerCacheStore } from '../zustand/useMessengerCacheStore';
import { mergeMessageHistory } from '../utils/messageHistory';
import { dispatchMessageCreated } from '../constants/messageEvents';

function extractPostsList(payload) {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.posts)) return payload.posts;
  if (Array.isArray(payload.data)) return payload.data;
  if (Array.isArray(payload.items)) return payload.items;
  return [];
}

function extractPostsTotal(payload, list) {
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    if (typeof payload.total === 'number' && Number.isFinite(payload.total)) {
      return payload.total;
    }
    if (
      payload.meta &&
      typeof payload.meta.total === 'number' &&
      Number.isFinite(payload.meta.total)
    ) {
      return payload.meta.total;
    }
  }
  return Array.isArray(list) ? list.length : 0;
}

function extractCommentsList(payload) {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.comments)) return payload.comments;
  if (Array.isArray(payload.items)) return payload.items;
  if (Array.isArray(payload.data)) return payload.data;
  if (Array.isArray(payload.data?.comments)) return payload.data.comments;
  if (Array.isArray(payload.data?.items)) return payload.data.items;
  return [];
}

export const postsApi = {
  /** GET /posts/me/saved — збережені публікації поточного користувача. */
  async listSaved({ page = 1, limit = 100 } = {}) {
    try {
      const { data } = await api.get('/posts/me/saved', {
        params: { page, limit },
      });
      return extractPostsList(data);
    } catch (error) {
      if (![400, 404, 405].includes(error?.response?.status)) throw error;
      try {
        const { data } = await api.get('/posts/saved', {
          params: { page, limit },
        });
        return extractPostsList(data);
      } catch (legacyError) {
        if (![400, 404, 405].includes(legacyError?.response?.status)) throw legacyError;
        const posts = await this.list({ page, limit });
        return posts.filter(
          (post) => post?.viewerState?.isSaved === true || post?.isSavedByMe === true
        );
      }
    }
  },

  async listSavedCollections({ postId } = {}) {
    const { data } = await api.get('/posts/me/saved/collections', {
      params: postId ? { postId } : undefined,
    });
    if (Array.isArray(data)) return data;
    return Array.isArray(data?.items) ? data.items : [];
  },

  async getSavedCollection(collectionId) {
    const { data } = await api.get(
      `/posts/me/saved/collections/${encodeURIComponent(collectionId)}`
    );
    return data;
  },

  async createSavedCollection(name) {
    const { data } = await api.post('/posts/me/saved/collections', { name });
    return data;
  },

  async renameSavedCollection(collectionId, name) {
    const { data } = await api.patch(
      `/posts/me/saved/collections/${encodeURIComponent(collectionId)}`,
      { name }
    );
    return data;
  },

  async deleteSavedCollection(collectionId) {
    const { data } = await api.delete(
      `/posts/me/saved/collections/${encodeURIComponent(collectionId)}`
    );
    return data;
  },

  async addPostToSavedCollection(collectionId, postId) {
    const { data } = await api.post(
      `/posts/me/saved/collections/${encodeURIComponent(collectionId)}/posts`,
      { postId }
    );
    return data;
  },

  async removePostFromSavedCollection(collectionId, postId) {
    const { data } = await api.delete(
      `/posts/me/saved/collections/${encodeURIComponent(collectionId)}/posts/${encodeURIComponent(postId)}`
    );
    return data;
  },

  /**
   * Глобальна стрічка: усі пости, доступні поточному користувачу (visibility на бекенді).
   * Використовувати на first-page / home feed. НЕ для сторінки профілю.
   * GET /posts
   */
  async list({ page = 1, limit = 10 } = {}) {
    const { data } = await api.get('/posts', {
      params: { page, limit },
    });
    const list = extractPostsList(data);

    // Backend compatibility: some environments use 0-based paging.
    // If first page is empty, retry with page=0 once.
    if (Number(page) === 1 && list.length === 0) {
      const { data: dataZero } = await api.get('/posts', {
        params: { page: 0, limit },
      });
      const listZero = extractPostsList(dataZero);
      if (listZero.length > 0) return listZero;
    }

    return list;
  },

  /**
   * Пости одного автора (відкритий профіль).
   * Фільтрація по authorId = profileUserId — на бекенді.
   * GET /posts/users/:authorId/posts
   * Не плутати з list() (глобальна стрічка).
   */
  async listByAuthor(authorId) {
    if (!authorId) return [];
    const encodedId = encodeURIComponent(authorId);
    let lastError;
    try {
      const { data } = await api.get(`/posts/users/${encodedId}/posts`);
      return extractPostsList(data);
    } catch (e) {
      lastError = e;
    }

    // Last-resort fallback: load global feed and filter by author on frontend.
    // This prevents empty profile feed when user-specific route is unavailable.
    try {
      const all = await this.list({ page: 1, limit: 100 });
      return (Array.isArray(all) ? all : []).filter(
        (p) => String(p?.author?.id ?? '') === String(authorId)
      );
    } catch {
      // keep original route error for diagnostics
      throw lastError;
    }
  },

  /** One page of an author's posts (newest first). Errors are not hidden: 403 / 404 mean the profile is unavailable. */
  async listByAuthorPage(authorId, { page = 1, limit = 20, view } = {}) {
    const { data } = await withoutUnknownField({ page, limit, view }, 'view', (params) =>
      api.get(`/posts/users/${encodeURIComponent(authorId)}/posts`, { params }),
    );
    const items = extractPostsList(data);
    const total = Number(data?.total ?? data?.meta?.total);
    return { items, hasMore: Number.isFinite(total) ? page * limit < total : items.length >= limit };
  },

  /**
   * Пости автора + total з бекенду (`GET /posts/users/:id/posts` → { items, total }).
   */
  async listByAuthorWithMeta(authorId) {
    if (!authorId) return { items: [], total: 0 };
    const encodedId = encodeURIComponent(authorId);
    let lastError;
    try {
      const { data } = await api.get(`/posts/users/${encodedId}/posts`);
      const items = extractPostsList(data);
      return { items, total: extractPostsTotal(data, items) };
    } catch (e) {
      lastError = e;
    }

    try {
      const all = await this.list({ page: 1, limit: 100 });
      const items = (Array.isArray(all) ? all : []).filter(
        (p) => String(p?.author?.id ?? '') === String(authorId)
      );
      return { items, total: items.length };
    } catch {
      throw lastError;
    }
  },

  /**
   * Отримати один пост по ID
   * GET /posts/:id
   */
  async getById(postId) {
    if (!postId) {
      throw new Error('postId is required');
    }

    const encodedId = encodeURIComponent(postId);

    const { data } = await api.get(`/posts/${encodedId}`);

    return data;
  },

  async create({ fullText, media = [], location, originalPostId, visibility = 'PUBLIC', openToAll }) {
    const payload = {
      fullText: fullText?.trim() || '',
      media: Array.isArray(media) ? media : [],
      location: location || undefined,
      originalPostId: originalPostId || undefined,
      visibility,
      openToAll,
    };

    const { data } = await withoutUnknownField(payload, 'openToAll', (body) => api.post('/posts', body));
    return data;
  },

  /** POST /posts/:id/like */
  async like(postId) {
    const { data } = await api.post(`/posts/${encodeURIComponent(postId)}/like`);
    return data;
  },

  /** POST /posts/:id/comments — body { content: string } */
  async addComment(postId, content) {
    const { data } = await api.post(`/posts/${encodeURIComponent(postId)}/comments`, {
      content: String(content ?? '').trim(),
    });
    return data;
  },

  /** GET /posts/:id/comments — список коментарів (пагінація на бекенді) */
  async listComments(postId, { page = 1, limit = 50 } = {}) {
    const { data } = await api.get(`/posts/${encodeURIComponent(postId)}/comments`, {
      params: { page, limit },
    });
    return extractCommentsList(data);
  },

  /** DELETE /posts/comments/:commentId */
  async deleteComment(commentId) {
    const cid = encodeURIComponent(commentId);
    await api.delete(`/posts/comments/${cid}`);
  },

  /** POST /api/comments/:commentId/like */
  async likeComment(commentId) {
    const cid = encodeURIComponent(commentId);
    const { data } = await api.post(apiPath(`comments/${cid}/like`));
    return data;
  },

  /** GET /api/comments/:commentId/likes */
  async listCommentLikes(commentId, { page = 1, limit = 50 } = {}) {
    const cid = encodeURIComponent(commentId);
    const { data } = await api.get(apiPath(`comments/${cid}/likes`), {
      params: { page, limit },
    });
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.users)) return data.users;
    if (Array.isArray(data?.likes)) return data.likes;
    if (Array.isArray(data?.items)) return data.items;
    if (Array.isArray(data?.data)) return data.data;
    return [];
  },

  /** GET /posts/comments/:commentId/replies */
  async listReplies(commentId, { page = 1, limit = 50 } = {}) {
    const cid = encodeURIComponent(commentId);
    const { data } = await api.get(`/posts/comments/${cid}/replies`, {
      params: { page, limit },
    });
    return extractCommentsList(data);
  },

  /** POST /posts/comments/:commentId/replies — body { content: string } */
  async addReply(commentId, content) {
    const cid = encodeURIComponent(commentId);
    const { data } = await api.post(`/posts/comments/${cid}/replies`, {
      content: String(content ?? '').trim(),
    });
    return data;
  },

  /** POST /posts/:id/repost */
  async repost(postId, fullText = '') {
    const body = fullText ? { fullText } : {};

    const { data } = await api.post(`/posts/${encodeURIComponent(postId)}/repost`, body);
    return data;
  },

  /** Deliver shares as real chat messages, not just post-share notifications. */
  async send(postId, payload = {}) {
    const recipients = [...new Set((Array.isArray(payload.recipientUserIds) ? payload.recipientUserIds : []).filter(Boolean))];
    if (!postId || !recipients.length) throw new Error(i18n.t('posts.validation.selectRecipients'));
    const text = [String(payload.message || '').trim(), buildPostShareUrl(postId)].filter(Boolean).join('\n');
    const sentRecipientUserIds = [];
    const messages = [];
    const notificationFailedRecipientUserIds = [];
    for (const recipient of recipients) {
      try {
        const conversation = await conversationsApi.create(recipient);
        const row = conversation?.conversation || conversation?.data?.conversation || conversation?.data || conversation;
        const conversationId = row?.id || row?._id;
        if (!conversationId) throw new Error(i18n.t('posts.toast.sendFailed'));
        const response = await conversationsApi.sendMessage(conversationId, { type: 'TEXT', text });
        const message = response?.message || response?.data?.message || response?.data || response;
        const created = { type: 'TEXT', text, ...message, id: message?.id || message?._id, conversationId };
        if (!created?.id && !created?._id) throw new Error(i18n.t('posts.toast.sendFailed'));
        messages.push(created);
        sentRecipientUserIds.push(recipient);
        const cache = useMessengerCacheStore.getState();
        cache.updateThreadMessages(conversationId, previous => mergeMessageHistory(previous, [created]));
        cache.patchInboxConversations(previous => {
          const existing = previous.find(item => String(item.id) === String(conversationId));
          return [{ ...existing, ...row, id: conversationId, lastMessage: created, updatedAt: created.createdAt },
            ...previous.filter(item => String(item.id) !== String(conversationId))];
        });
        dispatchMessageCreated({ conversationId, message: created, incrementUnread: false });
        // This endpoint creates the post-share notification; chat delivery above is separate.
        try {
          await api.post(`/posts/${encodeURIComponent(postId)}/send`, {
            recipientUserIds: [recipient],
            message: String(payload.message || '').trim(),
          });
        } catch {
          notificationFailedRecipientUserIds.push(recipient);
        }
      } catch (cause) {
        const error = new Error(getApiErrorMessage(cause, 'posts.toast.sendFailed'), { cause });
        error.sentRecipientUserIds = sentRecipientUserIds;
        throw error;
      }
    }
    return { messages, sentRecipientUserIds, notificationFailedRecipientUserIds };
  },

  /** PUT /posts/:id — редагування допису (partial; omit fields you don't change) */
  async update(postId, payload = {}) {
    const body = {};
    if (payload.fullText !== undefined) {
      body.fullText = payload.fullText?.trim() ?? '';
    }
    if (payload.media !== undefined) {
      body.media = Array.isArray(payload.media) ? payload.media : [];
    }
    if (payload.imageUrl !== undefined) {
      body.imageUrl = payload.imageUrl;
    }
    if (payload.location !== undefined) {
      body.location = String(payload.location ?? '').trim();
    }
    if (payload.visibility !== undefined) {
      body.visibility = payload.visibility;
    }
    const url = `/posts/${encodeURIComponent(postId)}`;
    try {
      const { data } = await api.put(url, body);
      return data?.post ?? data?.data?.post ?? data?.data ?? data;
    } catch (error) {
      if (![404, 405].includes(error?.response?.status)) throw error;
      const { data } = await api.patch(url, body);
      return data?.post ?? data?.data?.post ?? data?.data ?? data;
    }
  },

  /** DELETE /posts/:id — лише для автора (перевірка на бекенді) */
  async deletePost(postId) {
    await api.delete(`/posts/${encodeURIComponent(postId)}`);
  },

  async save(postId) {
    const { data } = await api.post(`/posts/${encodeURIComponent(postId)}/save`);
    return data;
  },

  async unsave(postId) {
    const { data } = await api.delete(`/posts/${encodeURIComponent(postId)}/save`);
    return data;
  },

  /** POST /posts/:postId/report — { reason, details? }; the receipt never names the author or the decision. */
  async reportPost(postId, { reason, details } = {}) {
    const { data } = await api.post(
      `/posts/${encodeURIComponent(postId)}/report`,
      contentReportBody(reason, details),
    );
    return data;
  },

  /** POST /posts/comments/:commentId/report — comments and replies alike. */
  async reportComment(commentId, { reason, details } = {}) {
    const { data } = await api.post(
      `/posts/comments/${encodeURIComponent(commentId)}/report`,
      contentReportBody(reason, details),
    );
    return data;
  },
};

/** `details` only when the person wrote something: the API rejects an empty description. */
function contentReportBody(reason, details) {
  const text = typeof details === 'string' ? details.trim() : '';
  return text ? { reason, details: text } : { reason };
}
