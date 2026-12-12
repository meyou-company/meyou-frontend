import { afterEach, expect, it } from 'vitest';
import { normalizeIncomingChatMessage, cacheIncomingChatMessage } from './incomingChatMessage';
import { useMessengerCacheStore } from '../zustand/useMessengerCacheStore';

afterEach(() => useMessengerCacheStore.getState().reset());
const message = { id: 'share', conversationId: 'chat', sender: { id: 'sender' }, type: 'TEXT', text: 'https://lunmeyo.com/post/original' };

it.each([message, { message }, { data: { message } }])('normalizes an incoming share event', raw => {
  expect(normalizeIncomingChatMessage(raw)).toMatchObject({ conversationId: 'chat', message: { id: 'share', senderId: 'sender', text: message.text } });
});

it('keeps the received share in cached history and inbox while the messenger is closed', () => {
  const cache = useMessengerCacheStore.getState();
  cache.saveThread('chat', { messages: [] });
  cache.setInboxSnapshot({ conversations: [{ id: 'chat', unreadCount: 0 }] });
  const event = normalizeIncomingChatMessage({ data: { message } });
  cacheIncomingChatMessage(cache, event, false);
  cacheIncomingChatMessage(cache, event, false);
  expect(cache.getThread('chat').messages).toHaveLength(1);
  expect(cache.getInboxSnapshot().conversations[0]).toMatchObject({ lastMessage: { id: 'share' }, unreadCount: 1 });
});
