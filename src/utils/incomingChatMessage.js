import { mergeMessageHistory } from './messageHistory';

export function normalizeIncomingChatMessage(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const payload = raw.data && typeof raw.data === 'object' ? raw.data : raw;
  const source = payload.message || (payload.id || payload._id ? payload : null);
  const conversationId = payload.conversationId || source?.conversationId || payload.conversation?.id;
  const id = source?.id || source?._id;
  if (!id || !conversationId) return null;
  return {
    ...raw,
    ...payload,
    conversationId,
    message: { ...source, id, conversationId, senderId: source.senderId || source.sender?.id },
  };
}

export function cacheIncomingChatMessage(cache, envelope, isActiveVisibleChat) {
  const { conversationId, message } = envelope;
  cache.updateThreadMessages(conversationId, previous => mergeMessageHistory(previous, [message]));
  cache.patchInboxConversations(previous => previous.map(conversation => {
    if (String(conversation.id) !== String(conversationId)) return conversation;
    const duplicate = String(conversation.lastMessage?.id) === String(message.id);
    return {
      ...conversation,
      lastMessage: message,
      updatedAt: message.createdAt || conversation.updatedAt,
      unreadCount: isActiveVisibleChat ? 0 : typeof envelope.unreadCount === 'number'
        ? envelope.unreadCount
        : (Number(conversation.unreadCount) || 0) + (!duplicate && envelope.incrementUnread !== false ? 1 : 0),
    };
  }));
}
