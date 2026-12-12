import { afterEach, expect, it } from 'vitest';
import { useMessagesStore } from './useMessagesStore';

afterEach(() => useMessagesStore.getState().reset());

it('counts a received shared-post message outside the active chat', () => {
  const store = useMessagesStore.getState();
  store.applyMessageCreated({ conversationId: 'chat', isActiveVisibleChat: false });
  expect(useMessagesStore.getState().totalUnreadCount).toBe(1);
});

it('does not mark an outgoing or actively viewed shared post unread', () => {
  const store = useMessagesStore.getState();
  store.applyMessageCreated({ conversationId: 'chat', incrementUnread: false });
  store.applyMessageCreated({ conversationId: 'chat', isActiveVisibleChat: true });
  expect(useMessagesStore.getState().totalUnreadCount).toBe(0);
});
