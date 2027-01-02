import { expect, it } from 'vitest';
import { mapNotification } from '../services/notificationMapper';
import { notificationLink } from './notificationLink';

const actor = { id: 'u', firstName: 'Ana', username: 'ana' };
const link = (n) => notificationLink(mapNotification({ id: '1', actor, ...n }));

it.each([
  [
    { type: 'COMMENT', postId: 'p', metadata: { commentId: 'c' } },
    '/post/p?focus=comments&comment=c',
  ],
  [
    { type: 'COMMENT_REPLY', postId: 'p', metadata: { commentId: 'c', parentCommentId: 'r' } },
    '/post/p?focus=comments&comment=c&parentComment=r',
  ],
  [{ type: 'COMMENT', postId: 'p' }, '/post/p?focus=comments'],
  [{ type: 'LIKE', postId: 'p' }, '/post/p'],
  [{ type: 'LIKE' }, null],
  [{ type: 'FOLLOW' }, '/profile/ana'],
  [{ type: 'FOLLOW', actor: null }, null],
  [{ type: 'LIVE_STREAM_STARTED', metadata: { liveStreamId: 'l' } }, '/live/l'],
  [{ type: 'LIVE_STREAM_TAGGED', metadata: { liveStreamId: 'l' } }, '/live/l'],
  // `/live` without an id is the page that starts one's own stream.
  [{ type: 'LIVE_STREAM_STARTED' }, null],
  [{ type: 'GROUP_CALL_STARTED', metadata: { conversationId: 'g' } }, '/messages/g'],
  [{ type: 'GIFT_RECEIVED' }, '/my-gifts'],
  [
    { type: 'FEEDBACK_REPLY', actor: null, metadata: { feedbackId: 'f' } },
    '/first-page?feedback=f',
  ],
  [{ type: 'SYSTEM', actor: null }, null],
  [
    { type: 'SYSTEM', actor: null, metadata: { moderation: 'vip_ended', vipAccessId: 'a' } },
    '/settings/vip-subscriptions',
  ],
])('%j → %s', (n, expected) => {
  expect(link(n)).toBe(expected);
  expect(String(link(n))).not.toContain('undefined');
});
