import profileIcons from '../constants/profileIcons';

const notificationTypeMap = {
  FOLLOW: 'newFollower',
  LIKE: 'postLike',
  COMMENT: 'postComment',
  COMMENT_REPLY: 'postCommentReply',
  MENTION: 'mention',
  POST: 'newPost',
  SHARE: 'postShare',
  SHARED_TO_USER: 'postSharedToUser',
  MESSAGE: 'message',
  LIVE: 'liveStarted',
  LIVE_STARTED: 'liveStarted',
  LIVE_STREAM_STARTED: 'liveStarted',
  LIVE_STREAM_TAGGED: 'liveTagged',
  SYSTEM: 'system',
  GIFT_RECEIVED: 'giftReceived',
  FEEDBACK_REPLY: 'feedbackReply',
  GROUP_CALL_STARTED: 'groupCallStarted',
};

export function mapType(type, metadata = {}) {
  const rawType = String(type || '').toUpperCase();
  const eventType = String(
    metadata.eventType || metadata.type || metadata.notificationType || metadata.event || ''
  ).toUpperCase();
  const isLiveStarted = [rawType, eventType].some(
    (value) => value.includes('LIVE') && (value.includes('START') || value === 'LIVE')
  );

  return isLiveStarted ? 'liveStarted' : notificationTypeMap[rawType] || 'system';
}

/** Notices from LunMeYo itself: the staff member behind them is never shown, whatever the server sent. */
const OFFICIAL_TYPES = new Set(['SYSTEM', 'FEEDBACK_REPLY']);

/** For a server that does not send `messageKey` yet: the same rules as its `notification-i18n.ts`. */
function deriveMessageKey(type, metadata) {
  if (type === 'FOLLOW' && metadata.actorVip === true) return 'newFollowerVip';
  if (type === 'GROUP_CALL_STARTED' && metadata.mediaType === 'AUDIO') return 'groupAudioStarted';
  if (type === 'SYSTEM') {
    if (metadata.security === 'refresh_reuse_detected') return 'securityRefreshReuse';
    if (metadata.message && metadata.moderation === 'warn') return 'moderationWarn';
    if (metadata.message && metadata.moderation === 'suspend') {
      return metadata.until ? 'moderationSuspendUntil' : 'moderationSuspend';
    }
    return null;
  }
  const kind = mapType(type, metadata);
  return kind === 'system' ? null : kind;
}

/**
 * Socket events carry an envelope; `notification` is `null` in it for `refresh: true` and `notification.read_all`.
 * A bare notification (no envelope) is accepted too.
 */
export function unwrapRealtimeNotificationEnvelope(envelope) {
  if (!envelope || typeof envelope !== 'object') return { notification: null };
  const { notification, notificationId, unreadCountApprox, userId, at } = envelope;
  return {
    notification:
      notification && typeof notification === 'object'
        ? notification
        : envelope.id && envelope.type
          ? envelope
          : null,
    notificationId: notificationId ?? notification?.id ?? envelope.id,
    unreadCountApprox,
    refresh: envelope.refresh === true,
    userId,
    at,
  };
}

export function mapNotification(n) {
  const metadata = n.metadata || {};
  const official = OFFICIAL_TYPES.has(n.type);
  const actor = official ? null : n.actor;
  const post = { ...n.post, id: n.post?.id || metadata.postId || n.postId || n.target?.postId };
  const actorName = actor
    ? [actor.firstName, actor.lastName].filter(Boolean).join(' ') || actor.username || ''
    : '';
  const messageKey = n.messageKey || deriveMessageKey(n.type, metadata);

  return {
    id: n.id,

    type: mapType(n.type, metadata),

    rawType: n.type,

    messageKey,
    messageParams: {
      ...(actorName ? { name: actorName } : {}),
      ...(metadata.moderation
        ? {
            ...(metadata.message ? { reason: metadata.message } : {}),
            ...(metadata.until ? { until: metadata.until } : {}),
            ...(metadata.profile ? { profile: metadata.profile } : {}),
          }
        : {}),
      ...n.messageParams,
    },

    title: n.title || null,

    body: n.body || null,

    createdAt: n.createdAt,

    updatedAt: n.updatedAt,

    eventAt: n.eventAt || n.createdAt,

    readAt: n.readAt,
    isRead: Boolean(n.readAt),

    /** `null`: hidden by the server, or a notice of the administration. */
    actor: actor
      ? {
          id: actor.id,
          name: actorName,
          username: actor.username,
          avatar: typeof actor.avatarUrl === 'string' ? actor.avatarUrl : profileIcons.user,
        }
      : null,

    post: {
      id: post.id,
      authorId: post.authorId,
      media: post.media || [],
    },

    target: buildTarget(n, post, metadata, actor),
    metadata,
    previewText: getPreviewText(n),
    previewImage: getPreviewImage(post, n),
  };
}

function buildTarget(n, post, metadata, actor) {
  const liveStreamId =
    metadata.liveStreamId || metadata.streamId || metadata.liveId || n.liveStreamId;
  if (liveStreamId) {
    return {
      type: 'live',
      liveStreamId,
    };
  }

  switch (n.type) {
    case 'SHARED_TO_USER':
      return {
        type: 'post',
        postId: post.id,
        authorId: post.authorId,
      };

    case 'SHARE':
      return {
        type: 'post',
        postId: post.id,
      };

    case 'COMMENT_REPLY':
      return {
        type: 'comment',
        postId: post.id,
        commentId: metadata.commentId,
        parentCommentId: metadata.parentCommentId,
      };

    case 'COMMENT':
      return {
        type: 'comment',
        postId: post.id,
        commentId: metadata.commentId,
      };

    case 'LIKE':
      return {
        type: 'post',
        postId: post.id,
      };

    case 'FOLLOW':
      return {
        type: 'profile',
        userId: actor?.id,
        username: actor?.username,
      };

    case 'MESSAGE':
      return {
        type: 'conversation',
        conversationId: metadata.conversationId,
      };

    case 'GIFT_RECEIVED':
      return {
        type: 'gifts',
        giftSendId: metadata.giftSendId,
      };

    case 'FEEDBACK_REPLY':
      return {
        type: 'feedback',
        feedbackId: metadata.feedbackId,
      };

    case 'SYSTEM':
      return { type: metadata.vipAccessId ? 'vipAccess' : 'notifications' };

    case 'GROUP_CALL_STARTED':
      return {
        type: 'conversation',
        conversationId: metadata.conversationId,
      };

    default:
      return {
        type: 'notifications',
      };
  }
}

function getPreviewText(n) {
  if (n.type === 'COMMENT' || n.type === 'COMMENT_REPLY' || n.type === 'MESSAGE') {
    return n.metadata?.previewText || null;
  }

  return null; //  не показуємо текст поста для лайків
}

function getPreviewImage(post, n) {
  if (n?.type === 'GIFT_RECEIVED') {
    return n.metadata?.image || null;
  }

  if (post?.imageUrl) return post.imageUrl;

  if (Array.isArray(post?.media) && post.media.length > 0) {
    return post.media[0]?.url || null;
  }

  return null;
}
