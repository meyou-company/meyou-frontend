import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useLunaStore } from './useLunaStore';
import { useAuthStore } from './useAuthStore';
import { lunaApi } from '../services/lunaApi';

vi.mock('../services/lunaApi', () => ({
  lunaApi: {
    getSession: vi.fn(),
    getConversation: vi.fn(),
    sendMessage: vi.fn(),
    renameConversation: vi.fn(),
    searchAll: vi.fn(),
    messagesAround: vi.fn(),
  },
}));

const store = () => useLunaStore.getState();
const msg = (id, imageUrl) => ({ id, role: 'user', text: id, imageUrl });
const session = (id, messages = [], title = id) => ({
  appearance: 'MOON',
  features: { renameConversation: true, globalSearch: true },
  conversations: [{ id: 'a', title: id === 'a' ? title : 'a' }, { id: 'b', title: id === 'b' ? title : 'b' }],
  conversation: { id },
  messages,
});
const hit = (messageId, conversationId = 'b') => ({ conversationId, conversationTitle: 't', messageId, snippet: 's' });
const apiError = (status, code) => ({ response: { status, data: { code } } });
const deferred = () => {
  const out = {};
  out.promise = new Promise((resolve, reject) => Object.assign(out, { resolve, reject }));
  return out;
};
const pastDebounce = () => vi.advanceTimersByTimeAsync(400);

beforeEach(async () => {
  vi.useRealTimers();
  vi.resetAllMocks();
  store().resetSession();
  useAuthStore.setState({ user: { id: 'user-a' }, token: 't', isAuthed: true });
  lunaApi.getSession.mockResolvedValue(session('a', [msg('a1')]));
  useLunaStore.setState({ isOpen: true });
  await store().load();
});

describe('features of the server', () => {
  it('are off when an older server does not list them', async () => {
    expect(store()).toMatchObject({ canRename: true, canSearchAll: true });
    const { features: _none, ...old } = session('a');
    lunaApi.getSession.mockResolvedValue(old);
    await store().load();
    expect(store()).toMatchObject({ canRename: false, canSearchAll: false, supportsConversations: true });
    store().requestRename('a');
    expect(store().confirm).toBeNull();
  });
});

describe('rename', () => {
  it('changes only the title and keeps the order and the open conversation', async () => {
    lunaApi.renameConversation.mockResolvedValue({ conversation: { id: 'b', title: 'New 🌙' } });
    await store().renameConversation('b', 'New 🌙');
    expect(store().conversations.map((c) => [c.id, c.title])).toEqual([['a', 'a'], ['b', 'New 🌙']]);
    expect(store().conversationId).toBe('a');
    expect(store().messages.map((m) => m.id)).toEqual(['a1']);
  });

  it('is not undone by a list that was requested before it', async () => {
    const late = deferred();
    lunaApi.getSession.mockReturnValueOnce(late.promise);
    const loading = store().load('a');
    lunaApi.renameConversation.mockResolvedValue({ conversation: { id: 'a', title: 'New' } });
    lunaApi.getSession.mockResolvedValue(session('a', [], 'New'));
    await store().renameConversation('a', 'New');
    late.resolve(session('a', [], 'Old'));
    await loading;
    await vi.waitFor(() => expect(store().loading).toBe(false));
    expect(store().conversations[0].title).toBe('New');
  });

  it('rejects and saves nothing when the server refuses', async () => {
    lunaApi.renameConversation.mockRejectedValue(new Error('offline'));
    await expect(store().renameConversation('a', 'New')).rejects.toThrow('offline');
    expect(store().conversations[0].title).toBe('a');
    expect(store().canRename).toBe(true);
    lunaApi.renameConversation.mockRejectedValue(apiError(404, 'NOT_FOUND'));
    await expect(store().renameConversation('a', 'New')).rejects.toBeTruthy();
    expect(store().canRename).toBe(false);
  });

  it('does not reach the next account', async () => {
    const late = deferred();
    lunaApi.renameConversation.mockReturnValue(late.promise);
    const renaming = store().renameConversation('a', 'New');
    store().resetSession();
    useLunaStore.setState({ conversations: [{ id: 'a', title: 'of user b' }] });
    late.resolve({ conversation: { id: 'a', title: 'New' } });
    await renaming;
    expect(store().conversations[0].title).toBe('of user b');
  });
});

describe('search in all conversations', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    store().setSheet('searchAll');
  });

  it('sends one request for fast typing and cancels the one before', async () => {
    const first = deferred();
    lunaApi.searchAll.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ items: [hit('new')], nextCursor: null });
    for (const q of ['k', 'ki', 'kit']) void store().runSearchAll(q);
    await pastDebounce();
    expect(lunaApi.searchAll).toHaveBeenCalledTimes(1);
    expect(lunaApi.searchAll.mock.calls[0][0].q).toBe('kit');
    void store().runSearchAll('cat');
    expect(lunaApi.searchAll.mock.calls[0][0].signal.aborted).toBe(true);
    await pastDebounce();
    first.resolve({ items: [hit('old')], nextCursor: null });
    await pastDebounce();
    expect(store().searchAll).toMatchObject({ query: 'cat', searching: false });
    expect(store().searchAll.items.map((i) => i.messageId)).toEqual(['new']);
  });

  it('asks nothing for an empty or one-letter query', async () => {
    for (const q of ['', ' ', 'k', ' k ']) {
      void store().runSearchAll(q);
      await pastDebounce();
    }
    expect(lunaApi.searchAll).not.toHaveBeenCalled();
    expect(store().searchAll).toMatchObject({ query: ' k ', searching: false, items: [] });
  });

  it('adds the next page without repeats, and continues after a failed page', async () => {
    lunaApi.searchAll.mockResolvedValueOnce({ items: [hit('1'), hit('2')], nextCursor: 'c1' });
    void store().runSearchAll('kit');
    await pastDebounce();
    lunaApi.searchAll.mockRejectedValueOnce(new Error('offline'));
    await store().runSearchAll(null, { more: true });
    expect(store().searchAll).toMatchObject({ nextCursor: 'c1', loadingMore: false });
    expect(store().searchAll.error).toBeTruthy();
    expect(store().searchAll.items).toHaveLength(2);
    lunaApi.searchAll.mockResolvedValueOnce({ items: [hit('2'), hit('3')], nextCursor: null });
    void store().runSearchAll(null, { more: true });
    void store().runSearchAll(null, { more: true });
    await pastDebounce();
    expect(lunaApi.searchAll).toHaveBeenCalledTimes(3);
    expect(lunaApi.searchAll.mock.calls[2][0]).toMatchObject({ q: 'kit', cursor: 'c1' });
    expect(store().searchAll.items.map((i) => i.messageId)).toEqual(['1', '2', '3']);
    expect(store().searchAll.error).toBeNull();
  });

  it('shows nothing of the previous account, also when its answer is late', async () => {
    const late = deferred();
    lunaApi.searchAll.mockReturnValue(late.promise);
    void store().runSearchAll('secret');
    await pastDebounce();
    store().resetSession();
    late.resolve({ items: [hit('secret')], nextCursor: null });
    await pastDebounce();
    expect(store().searchAll).toMatchObject({ query: '', items: [], searching: false });
  });

  it('reports a failure once and does not ask again by itself', async () => {
    lunaApi.searchAll.mockRejectedValue(apiError(404, 'NOT_FOUND'));
    void store().runSearchAll('kit');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(lunaApi.searchAll).toHaveBeenCalledTimes(1);
    expect(store().searchAll.error).toBeTruthy();
    expect(store().canSearchAll).toBe(false);
  });
});

describe('opening a found message', () => {
  it('that is among the latest ones marks it in the whole conversation', async () => {
    lunaApi.getSession.mockResolvedValue(session('b', [msg('b1'), msg('b2')]));
    lunaApi.messagesAround.mockResolvedValue({ messages: [msg('b1'), msg('b2')] });
    await store().openFound(hit('b1'));
    expect(store()).toMatchObject({ conversationId: 'b', highlightMessageId: 'b1', found: null, sheet: null, openingId: null });
  });

  it('that is old shows its part, and the latest messages again on demand', async () => {
    lunaApi.messagesAround.mockResolvedValue({ messages: [msg('old0'), msg('old')] });
    await store().openFound(hit('old', 'a'));
    expect(store().found).toMatchObject({ conversationId: 'a', messageId: 'old' });
    expect(store().highlightMessageId).toBe('old');
    expect(store().messages.map((m) => m.id)).toEqual(['a1']);
    store().showLatest();
    expect(store().found).toBeNull();
  });

  it('returns to the latest messages before sending', async () => {
    lunaApi.messagesAround.mockResolvedValue({ messages: [msg('old')] });
    await store().openFound(hit('old', 'a'));
    lunaApi.sendMessage.mockResolvedValue({ conversationId: 'a', userMessage: msg('u'), assistantMessage: msg('r') });
    await store().send('hi');
    expect(store().found).toBeNull();
    expect(store().messages.map((m) => m.id)).toEqual(['a1', 'u', 'r']);
  });

  it('opens the conversation and says so when only the message was deleted', async () => {
    lunaApi.getSession.mockResolvedValue(session('b', [msg('b1')]));
    lunaApi.messagesAround.mockRejectedValue(apiError(404, 'NOT_FOUND'));
    await store().openFound(hit('gone'));
    expect(store()).toMatchObject({ conversationId: 'b', found: null, highlightMessageId: null, openingId: null });
    expect(store().error).toBeTruthy();
  });

  it('stays in the present conversation when the found one was deleted', async () => {
    lunaApi.getSession.mockRejectedValue(apiError(404, 'LUNA_CONVERSATION_NOT_FOUND'));
    lunaApi.messagesAround.mockRejectedValue(apiError(404, 'LUNA_CONVERSATION_NOT_FOUND'));
    await store().openFound(hit('gone'));
    expect(store()).toMatchObject({ conversationId: 'a', openingId: null, loading: false });
    expect(store().conversations.map((c) => c.id)).toEqual(['a']);
  });

  it('is dropped when the account or the choice changes meanwhile', async () => {
    const late = deferred();
    lunaApi.messagesAround.mockReturnValue(late.promise);
    const first = store().openFound(hit('old', 'a'));
    await store().openConversation('a');
    late.resolve({ messages: [msg('old')] });
    await first;
    expect(store().found).toBeNull();

    const other = deferred();
    lunaApi.messagesAround.mockReturnValue(other.promise);
    const second = store().openFound(hit('old', 'a'));
    store().resetSession();
    other.resolve({ messages: [msg('old')] });
    await second;
    expect(store()).toMatchObject({ found: null, messages: [], conversationId: null });
  });

  it('renews the photos of an old part from the same part', async () => {
    lunaApi.messagesAround.mockResolvedValueOnce({ messages: [msg('old', 'https://x.test/1')] });
    await store().openFound(hit('old', 'a'));
    lunaApi.messagesAround.mockResolvedValueOnce({ messages: [msg('old', 'https://x.test/2')] });
    expect(await store().renewPhoto('old', 'https://x.test/1')).toBe(true);
    expect(store().found.messages[0].imageUrl).toBe('https://x.test/2');
    expect(lunaApi.getConversation).not.toHaveBeenCalled();
  });
});
