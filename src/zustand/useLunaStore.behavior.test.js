import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useLunaStore } from './useLunaStore';
import { useAuthStore } from './useAuthStore';
import { lunaApi } from '../services/lunaApi';
import { bindLunaTabSync, broadcastLunaSync } from '../utils/lunaConversations';

vi.mock('../services/lunaApi', () => ({
  lunaApi: {
    getSession: vi.fn(),
    sendMessage: vi.fn(),
    searchConversation: vi.fn(),
    getConversation: vi.fn(),
    createConversation: vi.fn(),
    clearConversation: vi.fn(),
    deleteConversation: vi.fn(),
    setAppearance: vi.fn(),
  },
}));

const store = () => useLunaStore.getState();
const session = (messages = []) => ({
  appearance: 'MOON',
  conversations: [{ id: 'conv-a' }],
  conversation: { id: 'conv-a' },
  messages,
});
const turn = (text) => ({
  conversationId: 'conv-a',
  userMessage: { id: `u-${text}`, role: 'user', text },
  assistantMessage: { id: `a-${text}`, role: 'assistant', text: `re: ${text}` },
});
const apiError = (status, code, details) => ({ response: { status, data: { code, details } } });
const deferred = () => {
  const out = {};
  out.promise = new Promise((resolve, reject) => Object.assign(out, { resolve, reject }));
  return out;
};

describe('useLunaStore behaviour', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    store().resetSession();
    useAuthStore.setState({ user: { id: 'user-a' }, token: 't', isAuthed: true });
    useLunaStore.setState({
      isOpen: true,
      appearance: 'MOON',
      conversationId: 'conv-a',
      supportsConversations: true,
    });
  });

  it('retries the failed turn with the same nonce; a new message goes on without it', async () => {
    lunaApi.sendMessage.mockRejectedValue(apiError(503, 'LUNA_AI_UNAVAILABLE', { retryable: true }));
    await store().send('first');
    await store().send('second');
    const nonce = lunaApi.sendMessage.mock.calls[1][0].clientNonce;

    lunaApi.sendMessage.mockResolvedValue(turn('second'));
    await store().retry();

    expect(lunaApi.sendMessage.mock.calls[2][0]).toMatchObject({ text: 'second', clientNonce: nonce });
    expect(store().messages.map((m) => [m.text, Boolean(m.failed)])).toEqual([
      ['second', false],
      ['re: second', false],
    ]);
  });

  it('reads titles and limits again after an answer and leaves the messages alone', async () => {
    lunaApi.sendMessage.mockResolvedValue(turn('hello'));
    lunaApi.getSession.mockResolvedValue({
      ...session(),
      messages: [],
      quota: { dailyUsed: 3, dailyLimit: 30, monthlyUsed: 9, monthlyLimit: 300 },
    });
    useLunaStore.setState({ supportsConversations: true });
    await store().send('hello');
    await vi.waitFor(() => expect(store().quota).toMatchObject({ dailyUsed: 3 }));
    expect(store().messages.map((m) => m.text)).toEqual(['hello', 're: hello']);
    lunaApi.getSession.mockRejectedValue(apiError(503, 'X'));
    await store().refreshList();
    expect(store().error).toBeNull();
  });

  it('keeps a failed turn and its error when the same conversation is refreshed', async () => {
    lunaApi.sendMessage.mockRejectedValue(apiError(503, 'LUNA_AI_UNAVAILABLE', { retryable: true }));
    await store().send('important');
    lunaApi.getSession.mockResolvedValue(session());
    await store().load();
    expect(store().messages.at(-1)).toMatchObject({ text: 'important', failed: true });
    expect(store().error).toBeTruthy();
  });

  it('drops the failed turn when its conversation no longer exists', async () => {
    lunaApi.sendMessage.mockRejectedValue(apiError(404, 'LUNA_CONVERSATION_NOT_FOUND'));
    await store().send('lost');
    lunaApi.getSession
      .mockRejectedValueOnce(apiError(404, 'LUNA_CONVERSATION_NOT_FOUND'))
      .mockResolvedValue({
        ...session([{ id: 'other', role: 'user', text: 'other' }]),
        conversation: { id: 'conv-b' },
      });
    await store().load();
    expect(store()).toMatchObject({ conversationId: 'conv-b', error: null, messages: [{ id: 'other' }] });
  });

  it('keeps the loaded history when a refresh fails, and retry reloads the session', async () => {
    useLunaStore.setState({ messages: [{ id: 'm1', role: 'user', text: 'old' }] });
    lunaApi.getSession.mockRejectedValueOnce(apiError(500, 'INTERNAL_ERROR'));
    await store().load();
    expect(store()).toMatchObject({ loadFailed: true, messages: [{ id: 'm1' }] });

    lunaApi.getSession.mockResolvedValue(session([{ id: 'm2', role: 'user', text: 'new' }]));
    await store().retry();
    expect(store()).toMatchObject({ loadFailed: false, error: null, messages: [{ id: 'm2' }] });
    expect(lunaApi.sendMessage).not.toHaveBeenCalled();
  });

  it('does not write a reply into the next account after logout', async () => {
    const pending = deferred();
    lunaApi.sendMessage.mockReturnValue(pending.promise);
    const sending = store().send('secret');
    store().resetSession();
    useAuthStore.setState({ user: { id: 'user-b' } });
    pending.resolve(turn('secret'));
    await sending;
    expect(store().messages).toEqual([]);
    expect(store().conversationId).toBeNull();
    expect(sessionStorage.getItem('lunmeyo.luna.activeConversation')).toBeNull();
  });

  it('fetches the history after a message sent before the first session response', async () => {
    useLunaStore.setState({ supportsConversations: false, conversationId: null });
    sessionStorage.setItem('lunmeyo.luna.activeConversation', 'conv-a');
    lunaApi.sendMessage.mockResolvedValue(turn('early'));
    lunaApi.getSession.mockResolvedValue(session([{ id: 'old', role: 'user', text: 'old' }]));
    await store().send('early');
    expect(lunaApi.sendMessage.mock.calls[0][0].conversationId).toBe('conv-a');
    await vi.waitFor(() => expect(store().messages[0]?.id).toBe('old'));
  });

  it('does not clear or delete a conversation while a reply is pending', async () => {
    useLunaStore.setState({ sending: true });
    await store().clearConversation();
    await store().deleteConversation('conv-a');
    expect(lunaApi.clearConversation).not.toHaveBeenCalled();
    expect(lunaApi.deleteConversation).not.toHaveBeenCalled();
  });

  it('debounces search, and reports a failure separately from "nothing found"', async () => {
    vi.useFakeTimers();
    lunaApi.searchConversation.mockResolvedValue({ messages: [{ id: 'm1', text: 'abc' }] });
    void store().search('a');
    void store().search('ab');
    void store().search('abc');
    await vi.advanceTimersByTimeAsync(400);
    expect(lunaApi.searchConversation.mock.calls).toEqual([['conv-a', 'abc']]);
    expect(store().searchResults).toHaveLength(1);

    lunaApi.searchConversation.mockRejectedValue(apiError(500, 'INTERNAL_ERROR'));
    void store().search('abcd');
    await vi.advanceTimersByTimeAsync(400);
    expect(store().searchError).toBeTruthy();
    expect(store().error).toBeNull();
  });

  describe('photo links', () => {
    const photo = (id, imageUrl) => ({ id, role: 'user', text: '', imageUrl });
    beforeEach(() => useLunaStore.setState({ messages: [photo('p1', 'old1'), photo('p2', 'old2')] }));

    it('renews all expired links of the conversation with one request', async () => {
      lunaApi.getConversation.mockResolvedValue(session([photo('p1', 'new1'), photo('p2', 'new2')]));
      const renewed = await Promise.all([store().renewPhoto('p1', 'old1'), store().renewPhoto('p2', 'old2')]);
      expect(renewed).toEqual([true, true]);
      expect(store().messages.map((m) => m.imageUrl)).toEqual(['new1', 'new2']);
      expect(lunaApi.getConversation.mock.calls).toEqual([['conv-a']]);
    });

    it('does not loop when the new link fails as well; the user may still try', async () => {
      lunaApi.getConversation.mockResolvedValue(session([photo('p1', 'new1')]));
      expect(await store().renewPhoto('p1', 'old1')).toBe(true);
      expect(await store().renewPhoto('p1', 'new1')).toBe(false);
      expect(lunaApi.getConversation).toHaveBeenCalledTimes(1);
      await store().renewPhoto('p1', 'new1', { manual: true });
      expect(lunaApi.getConversation).toHaveBeenCalledTimes(2);
    });

    it('reports an API error and a removed photo as not renewed', async () => {
      lunaApi.getConversation.mockRejectedValueOnce(apiError(500, 'INTERNAL_ERROR')).mockResolvedValue(session([]));
      expect(await store().renewPhoto('p1', 'old1')).toBe(false);
      expect(await store().renewPhoto('p2', 'old2')).toBe(false);
      expect(store().messages[0].imageUrl).toBe('old1');
      expect(store().error).toBeNull();
    });

    it('never takes a photo of another conversation or account', async () => {
      const late = deferred();
      lunaApi.getConversation.mockReturnValue(late.promise);
      const renewing = store().renewPhoto('p1', 'old1');
      useLunaStore.setState({ conversationId: 'conv-b', messages: [photo('p1', 'other')] });
      late.resolve(session([photo('p1', 'new1')]));
      expect(await renewing).toBe(false);
      expect(store().messages[0].imageUrl).toBe('other');

      lunaApi.getConversation.mockResolvedValue({ ...session([photo('p1', 'x')]), conversation: { id: 'conv-z' } });
      expect(await store().renewPhoto('p1', 'other', { manual: true })).toBe(false);

      const next = deferred();
      lunaApi.getConversation.mockReturnValue(next.promise);
      const old = store().renewPhoto('p1', 'other', { manual: true });
      store().resetSession();
      useLunaStore.setState({ conversationId: 'conv-b', messages: [photo('p1', 'user-b')] });
      next.resolve({ ...session([photo('p1', 'user-a')]), conversation: { id: 'conv-b' } });
      expect(await old).toBe(false);
      expect(store().messages[0].imageUrl).toBe('user-b');
    });
  });

  describe('drafts', () => {
    it('keeps one draft per conversation and forgets all of them on logout', async () => {
      store().setDraft('for a', null);
      lunaApi.getSession.mockResolvedValue({ ...session(), conversation: { id: 'conv-b' } });
      await store().openConversation('conv-b');
      expect(store().readDraft().text).toBe('');
      store().setDraft('for b', null);
      useLunaStore.setState({ conversationId: 'conv-a' });
      expect(store().readDraft().text).toBe('for a');
      store().resetSession();
      expect(store().drafts).toEqual({});
    });

    it('never writes a draft to the browser storage', () => {
      store().setDraft('private words', null);
      expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain('private words');
    });

    it('drops the draft with its cleared conversation', async () => {
      store().setDraft('typed', null);
      lunaApi.clearConversation.mockResolvedValue(session());
      await store().clearConversation();
      expect(store().readDraft().text).toBe('');
    });
  });

  it('keeps the open conversation until the chosen one arrives, and after a failure', async () => {
    const pending = deferred();
    lunaApi.getSession.mockReturnValue(pending.promise);
    const opening = store().openConversation('conv-b');
    expect(store()).toMatchObject({ openingId: 'conv-b', conversationId: 'conv-a' });
    await store().send('too early');
    expect(lunaApi.sendMessage).not.toHaveBeenCalled();
    pending.reject(apiError(500, 'INTERNAL_ERROR'));
    await opening;
    expect(store()).toMatchObject({ openingId: null, conversationId: 'conv-a', loadFailed: true });
  });

  it('stays in the open conversation when another one is deleted from the list', async () => {
    useLunaStore.setState({ messages: [{ id: 'm1' }], sheet: 'history' });
    lunaApi.deleteConversation.mockResolvedValue({ ...session([{ id: 'z' }]), conversation: { id: 'conv-a' } });
    await store().deleteConversation('conv-b');
    expect(store()).toMatchObject({ conversationId: 'conv-a', messages: [{ id: 'm1' }], mutating: false });
    expect(store().conversations).toEqual([{ id: 'conv-a' }]);
  });

  it('ignores its own cross-tab events', async () => {
    const load = vi.fn();
    const unbind = bindLunaTabSync(() => ({ isOpen: true, sending: false, conversationId: 'c', load }));
    broadcastLunaSync({ type: 'list' });
    const other = new BroadcastChannel('lunmeyo.luna.sync');
    other.postMessage({ type: 'list', from: 'another-tab' });
    await vi.waitFor(() => expect(load).toHaveBeenCalled());
    other.close();
    unbind();
    expect(load).toHaveBeenCalledTimes(1);
  });
});
