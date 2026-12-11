import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { postsApi } from './postsApi';
import { conversationsApi } from './conversationsApi';
import { useMessengerCacheStore } from '../zustand/useMessengerCacheStore';
import { MESSAGE_CREATED_EVENT } from '../constants/messageEvents';
import { api } from './api';

vi.spyOn(api, 'post');

vi.mock('./conversationsApi', () => ({ conversationsApi: { create: vi.fn(), sendMessage: vi.fn() } }));
beforeEach(() => {
  api.post.mockResolvedValue({ data: { success: true } });
  conversationsApi.create.mockImplementation(async id => ({ id: `chat-${id}` }));
  conversationsApi.sendMessage.mockImplementation(async (id, payload) => ({ id: `message-${id}`, conversationId: id, ...payload, createdAt: '2026-12-11T12:00:00Z' }));
});
afterEach(() => { vi.resetAllMocks(); useMessengerCacheStore.getState().reset(); });

it('delivers the post link and comment through the messenger API to every unique recipient', async () => {
  await postsApi.send('post-id', { recipientUserIds: ['a', 'b', 'a'], message: ' Look at this ' });
  expect(conversationsApi.create.mock.calls).toEqual([['a'], ['b']]);
  expect(conversationsApi.sendMessage).toHaveBeenCalledWith('chat-a', { type: 'TEXT', text: expect.stringMatching(/^Look at this\nhttps?:\/\/[^\n]+\/post\/post-id$/) });
  expect(useMessengerCacheStore.getState().getInboxSnapshot().conversations).toHaveLength(2);
  expect(api.post.mock.calls).toEqual([
    ['/posts/post-id/send', { recipientUserIds: ['a'], message: 'Look at this' }],
    ['/posts/post-id/send', { recipientUserIds: ['b'], message: 'Look at this' }],
  ]);
  expect(conversationsApi.sendMessage.mock.invocationCallOrder[0]).toBeLessThan(api.post.mock.invocationCallOrder[0]);
});
it('includes the link when no optional comment was entered and updates a cached thread', async () => {
  useMessengerCacheStore.getState().saveThread('chat-a', { messages: [], hasMoreOlder: false });
  await postsApi.send('post-id', { recipientUserIds: ['a'] });
  const thread = useMessengerCacheStore.getState().getThread('chat-a');
  expect(thread.messages[0].text).toMatch(/\/post\/post-id$/);
});
it('updates an open sender chat after an enveloped message acknowledgement', async () => {
  const listener = vi.fn();
  window.addEventListener(MESSAGE_CREATED_EVENT, listener);
  try {
    conversationsApi.sendMessage.mockResolvedValueOnce({ message: { _id: 'saved-message', senderId: 'sender' } });
    await postsApi.send('post-id', { recipientUserIds: ['a'] });
    expect(listener).toHaveBeenCalledOnce();
    expect(listener.mock.calls[0][0].detail).toMatchObject({ conversationId: 'chat-a', message: { id: 'saved-message', senderId: 'sender' }, incrementUnread: false });
  } finally { window.removeEventListener(MESSAGE_CREATED_EVENT, listener); }
});
it('reports partial delivery so retry can exclude recipients who already received the post', async () => {
  conversationsApi.sendMessage.mockRejectedValueOnce(new Error('blocked'));
  await expect(postsApi.send('post-id', { recipientUserIds: ['a', 'b'] })).rejects.toMatchObject({ sentRecipientUserIds: [] });
  conversationsApi.sendMessage.mockResolvedValueOnce({ id: 'sent-a' }).mockRejectedValueOnce(new Error('offline'));
  await expect(postsApi.send('post-id', { recipientUserIds: ['a', 'b'] })).rejects.toMatchObject({ sentRecipientUserIds: ['a'] });
});
it('does not report success without a conversation and persisted message acknowledgement', async () => {
  conversationsApi.create.mockResolvedValueOnce({});
  await expect(postsApi.send('post-id', { recipientUserIds: ['a'] })).rejects.toBeTruthy();
  expect(conversationsApi.sendMessage).not.toHaveBeenCalled();
  conversationsApi.sendMessage.mockResolvedValueOnce({});
  await expect(postsApi.send('post-id', { recipientUserIds: ['a'] })).rejects.toBeTruthy();
  expect(api.post).not.toHaveBeenCalled();
});

it('reports notification failure separately without retrying the delivered chat message', async () => {
  api.post.mockRejectedValueOnce(new Error('notification unavailable'));
  const result = await postsApi.send('post-id', { recipientUserIds: ['a'] });
  expect(result).toMatchObject({ sentRecipientUserIds: ['a'], notificationFailedRecipientUserIds: ['a'] });
  expect(conversationsApi.sendMessage).toHaveBeenCalledOnce();
});
