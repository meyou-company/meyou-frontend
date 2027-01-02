const segment = (value) => encodeURIComponent(value);

/** Where a notification leads; `null` when there is nothing to open (notice, hidden actor, missing id). */
export function notificationLink(item) {
  const target = item?.target ?? {};
  switch (target.type) {
    case 'post':
      return target.postId ? `/post/${segment(target.postId)}` : null;

    case 'comment': {
      if (!target.postId) return null;
      const params = new URLSearchParams({ focus: 'comments' });
      if (target.commentId) params.set('comment', target.commentId);
      if (target.parentCommentId) params.set('parentComment', target.parentCommentId);
      return `/post/${segment(target.postId)}?${params}`;
    }

    case 'profile':
      return target.username ? `/profile/${segment(target.username)}` : null;

    case 'conversation':
      return target.conversationId ? `/messages/${segment(target.conversationId)}` : '/messages';

    case 'live':
      return `/live/${segment(target.liveStreamId)}`;

    case 'gifts':
      return '/my-gifts';

    case 'vipAccess':
      return '/settings/vip-subscriptions';

    case 'feedback':
      return target.feedbackId
        ? `/first-page?feedback=${segment(target.feedbackId)}`
        : '/first-page';

    default:
      return null;
  }
}
