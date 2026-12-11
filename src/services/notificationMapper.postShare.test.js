import { expect, it } from 'vitest';
import { mapNotification } from './notificationMapper';

it.each(['SHARE', 'SHARED_TO_USER'])('keeps the original post target for %s metadata', type => {
  const result = mapNotification({ id: 'notification', type, metadata: { postId: 'original-post' }, actor: {} });
  expect(result.target).toMatchObject({ type: 'post', postId: 'original-post' });
});
