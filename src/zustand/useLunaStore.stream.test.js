import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLunaStore } from './useLunaStore';
import { useAuthStore } from './useAuthStore';
import { lunaApi } from '../services/lunaApi';
import { applyLunaSession } from '../utils/lunaConversations';
import { getApiErrorCode, isLunaRetryAllowed } from '../utils/getApiErrorMessage';

vi.mock('../services/lunaApi', () => ({
  lunaApi: {
    getSession: vi.fn(),
    sendMessage: vi.fn(),
    streamMessage: vi.fn(),
    cancelMessage: vi.fn(),
    getConversation: vi.fn(),
    createConversation: vi.fn(),
    setAppearance: vi.fn(),
  },
}));

const store = () => useLunaStore.getState();
const user = { id: 'u1', role: 'user', text: 'hi' };
const answer = { id: 'a1', role: 'assistant', text: 'Hello there' };
const accepted = { event: 'accepted', data: { demo: false, conversationId: 'conv-a', userMessage: user } };
const delta = (text) => ({ event: 'delta', data: { text } });
const done = (outcome = 'complete', text = answer.text) => ({
  event: 'done',
  data: { demo: false, conversationId: 'conv-a', userMessage: user, assistantMessage: { ...answer, text }, outcome },
});
const lost = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK', streamLost: true });

/** The stream of the next message, fed by the test. */
function nextStream() {
  const queue = [];
  let wake = () => {};
  const put = async (item) => {
    queue.push(item);
    wake();
    await vi.advanceTimersByTimeAsync(0);
  };
  const stream = { signal: null, put, fail: (error) => put(error) };
  lunaApi.streamMessage.mockImplementationOnce(async function* (_message, signal) {
    stream.signal = signal;
    for (;;) {
      while (!queue.length) await new Promise((resolve) => (wake = resolve));
      const item = queue.shift();
      if (item instanceof Error || item.response) throw item;
      yield item;
    }
  });
  return stream;
}
const nonceOf = (call) => lunaApi.streamMessage.mock.calls[call][0].clientNonce;
const texts = () => store().messages.map((m) => m.text);

describe('streamed Luna answers', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    store().resetSession();
    useAuthStore.setState({ user: { id: 'user-a' }, isAuthed: true });
    useLunaStore.setState({
      isOpen: true,
      conversationId: 'conv-a',
      supportsConversations: true,
      canStream: true,
      canStop: true,
    });
  });
  afterEach(() => vi.useRealTimers());

  it('grows the text and replaces it by the saved answer', async () => {
    const stream = nextStream();
    const sending = store().send('hi');
    await stream.put(accepted);
    await stream.put(delta('Hel'));
    expect(store().live.text).toBe('Hel');
    await stream.put(delta('lo'));
    await stream.put(delta(' there'));
    await vi.advanceTimersByTimeAsync(60);
    expect(store()).toMatchObject({ sending: true, live: { text: 'Hello there' } });
    await stream.put(done());
    await sending;
    expect(store()).toMatchObject({ sending: false, live: null, error: null });
    expect(texts()).toEqual(['hi', 'Hello there']);
    expect(lunaApi.sendMessage).not.toHaveBeenCalled();
  });

  it('ignores a second send while an answer is being written', async () => {
    const stream = nextStream();
    const sending = store().send('hi');
    await store().send('again');
    await store().retry();
    expect(lunaApi.streamMessage).toHaveBeenCalledTimes(1);
    await stream.put(done());
    await sending;
  });

  it('stops before the first word: nothing stays, and trying again uses a new key', async () => {
    const stream = nextStream();
    lunaApi.cancelMessage.mockResolvedValue({ status: 'stopping' });
    const sending = store().send('hi');
    await stream.put(accepted);
    await Promise.all([store().stopGeneration(), store().stopGeneration()]);
    expect(lunaApi.cancelMessage).toHaveBeenCalledTimes(1);
    expect(lunaApi.cancelMessage).toHaveBeenCalledWith(nonceOf(0));
    expect(store().live.stopping).toBe(true);
    await stream.put({ event: 'cancelled', data: {} });
    await sending;
    expect(store()).toMatchObject({ sending: false, live: null, errorMeta: { quotaRestored: true } });
    expect(getApiErrorCode(store().error)).toBe('LUNA_STOPPED');
    expect(isLunaRetryAllowed(store().error)).toBe(true);
    expect(lunaApi.streamMessage).toHaveBeenCalledTimes(1);

    const again = nextStream();
    const retrying = store().retry();
    expect(nonceOf(1)).not.toBe(nonceOf(0));
    await again.put(done());
    await retrying;
    expect(texts()).toEqual(['hi', 'Hello there']);
  });

  it('keeps the saved part of an answer that was stopped', async () => {
    const stream = nextStream();
    lunaApi.cancelMessage.mockResolvedValue({ status: 'stopping' });
    const sending = store().send('hi');
    await stream.put(accepted);
    await stream.put(delta('Hello'));
    await store().stopGeneration();
    await stream.put(done('stopped', 'Hello…'));
    await sending;
    expect(store().messages.at(-1)).toMatchObject({ text: 'Hello…', outcome: 'stopped' });
    expect(store().error).toBeNull();
  });

  it('takes the finished answer when it ends while being stopped', async () => {
    const stream = nextStream();
    lunaApi.cancelMessage.mockResolvedValue({ status: 'finished' });
    const sending = store().send('hi');
    await stream.put(accepted);
    const stopping = store().stopGeneration();
    await stream.put(done());
    await Promise.all([sending, stopping]);
    expect(store()).toMatchObject({ sending: false, live: null, error: null });
    expect(texts()).toEqual(['hi', 'Hello there']);
  });

  it('says when a stop is not confirmed or failed, and lets the user press again', async () => {
    const stream = nextStream();
    const sending = store().send('hi');
    await stream.put(accepted);
    lunaApi.cancelMessage.mockResolvedValueOnce({ status: 'unconfirmed' });
    await store().stopGeneration();
    expect(store().live).toMatchObject({ stopping: false, note: 'luna.stopUnconfirmed' });
    lunaApi.cancelMessage.mockRejectedValueOnce(new Error('Network Error'));
    await store().stopGeneration();
    expect(store().live).toMatchObject({ stopping: false, note: 'luna.stopFailed' });
    await stream.put(done());
    await sending;
  });

  it('removes the text of a withdrawn answer', async () => {
    const stream = nextStream();
    const sending = store().send('hi');
    await stream.put(accepted);
    await stream.put(delta('bad words'));
    await stream.put({ event: 'withdrawn', data: { reason: 'content_filter' } });
    await sending;
    expect(store().live).toBeNull();
    await vi.advanceTimersByTimeAsync(1000);
    expect(JSON.stringify(store())).not.toContain('bad words');
    expect(JSON.stringify([{ ...sessionStorage }, { ...localStorage }])).not.toContain('bad words');
    expect(getApiErrorCode(store().error)).toBe('LUNA_WITHDRAWN');
    expect(isLunaRetryAllowed(store().error)).toBe(false);
    expect(store().errorMeta.quotaRestored).toBe(true);
  });

  it('removes the text of a failed answer; trying again keeps the key', async () => {
    const stream = nextStream();
    const sending = store().send('hi');
    await stream.put(accepted);
    await stream.put(delta('Hel'));
    const data = { statusCode: 503, code: 'LUNA_AI_UNAVAILABLE', details: { retryable: true } };
    await stream.put({ event: 'error', data });
    await sending;
    expect(store()).toMatchObject({ live: null, sending: false });
    expect(isLunaRetryAllowed(store().error)).toBe(true);
    const again = nextStream();
    const retrying = store().retry();
    expect(nonceOf(1)).toBe(nonceOf(0));
    await again.put(done('saved'));
    await retrying;
    expect(texts()).toEqual(['hi', 'Hello there']);
  });

  it('gets the answer back after the connection broke, only by reading', async () => {
    const stream = nextStream();
    const sending = store().send('hi');
    await stream.put(accepted);
    await stream.put(delta('Hel'));
    lunaApi.getConversation
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockResolvedValueOnce({ messages: [user] })
      .mockResolvedValueOnce({ messages: [user, answer] });
    await stream.fail(lost());
    expect(store().live).toMatchObject({ recovering: true, text: 'Hel' });
    await vi.advanceTimersByTimeAsync(10_000);
    await sending;
    expect(texts()).toEqual(['hi', 'Hello there']);
    expect(lunaApi.getConversation).toHaveBeenCalledTimes(3);
    expect(lunaApi.streamMessage).toHaveBeenCalledTimes(1);
    expect(lunaApi.sendMessage).not.toHaveBeenCalled();
  });

  it('stops asking after 80 seconds, keeps the text and starts nothing by itself', async () => {
    const stream = nextStream();
    const sending = store().send('hi');
    await stream.put(accepted);
    await stream.put(delta('Hel'));
    lunaApi.getConversation.mockResolvedValue({ messages: [user] });
    await stream.fail(lost());
    await vi.advanceTimersByTimeAsync(90_000);
    await sending;
    expect(store()).toMatchObject({ sending: false, live: { text: 'Hel', recovering: false } });
    expect(isLunaRetryAllowed(store().error)).toBe(true);
    const calls = lunaApi.getConversation.mock.calls.length;
    expect(calls).toBeLessThan(22);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(lunaApi.getConversation).toHaveBeenCalledTimes(calls);
    expect(lunaApi.streamMessage).toHaveBeenCalledTimes(1);
  });

  it('understands a stop that finished while the connection was broken', async () => {
    const stream = nextStream();
    const sending = store().send('hi');
    await stream.put(accepted);
    await stream.fail(lost());
    lunaApi.cancelMessage.mockResolvedValue({ status: 'stopping' });
    lunaApi.getConversation.mockResolvedValue({ messages: [] });
    await store().stopGeneration();
    await vi.advanceTimersByTimeAsync(1000);
    await sending;
    expect(getApiErrorCode(store().error)).toBe('LUNA_STOPPED');
  });

  it('does not guess when the message may not have arrived', async () => {
    const stream = nextStream();
    const sending = store().send('hi');
    await stream.fail(Object.assign(lost(), { streamLost: false }));
    await sending;
    expect(store()).toMatchObject({ sending: false, live: null });
    expect(isLunaRetryAllowed(store().error)).toBe(true);
    expect(lunaApi.streamMessage).toHaveBeenCalledTimes(1);
    expect(lunaApi.getConversation).not.toHaveBeenCalled();
  });

  it('drops the answer and the connection when the account changes', async () => {
    const stream = nextStream();
    const sending = store().send('secret');
    await stream.put(accepted);
    await stream.put(delta('private'));
    store().resetSession();
    expect(stream.signal.aborted).toBe(true);
    await stream.put(delta(' words'));
    await stream.put(done());
    await sending;
    await vi.advanceTimersByTimeAsync(100);
    expect(store()).toMatchObject({ messages: [], live: null, sending: false, conversationId: null, error: null });
  });

  it('never mixes a late answer of one account into the answer of the next one', async () => {
    const first = nextStream();
    const sendingA = store().send('secret');
    await first.put(accepted);
    await first.put(delta('private'));
    store().resetSession();
    useAuthStore.setState({ user: { id: 'user-b' } });
    useLunaStore.setState({ conversationId: 'conv-b', supportsConversations: true, canStream: true, canStop: true });
    const second = nextStream();
    const sendingB = store().send('mine');
    await second.put(delta('for B'));
    await first.put(delta(' words'));
    await first.put(done('complete', 'private words'));
    await sendingA;
    await vi.advanceTimersByTimeAsync(100);
    expect(store()).toMatchObject({ sending: true, conversationId: 'conv-b', live: { text: 'for B' } });
    expect(JSON.stringify(store())).not.toContain('private');
    await store().stopGeneration();
    expect(lunaApi.cancelMessage).toHaveBeenCalledWith(nonceOf(1));
    store().resetSession();
    await second.put(done());
    await sendingB;
  });

  it('sends nothing again when the panel is closed and opened', async () => {
    const stream = nextStream();
    const sending = store().send('hi');
    await stream.put(accepted);
    store().close();
    await stream.put(delta('Hello there'));
    store().open();
    await stream.put(done());
    await sending;
    expect(texts()).toEqual(['hi', 'Hello there']);
    expect(lunaApi.streamMessage).toHaveBeenCalledTimes(1);
    expect(lunaApi.sendMessage).not.toHaveBeenCalled();
  });

  it('does not try again into a conversation that is being replaced', async () => {
    const stream = nextStream();
    const sending = store().send('hi');
    await stream.put({ event: 'cancelled', data: {} });
    await sending;
    lunaApi.createConversation.mockReturnValue(new Promise(() => {}));
    void store().createConversation();
    await store().retry();
    useLunaStore.setState({ mutating: false, openingId: 'conv-b' });
    await store().retry();
    expect(lunaApi.streamMessage).toHaveBeenCalledTimes(1);
  });

  it('changes only the look while an answer is being written', async () => {
    const stream = nextStream();
    const sending = store().send('hi');
    await stream.put(accepted);
    await stream.put(delta('Hel'));
    lunaApi.setAppearance.mockResolvedValue({
      appearance: 'ROBOT',
      conversations: [],
      conversation: { id: 'conv-b' },
      messages: [{ id: 'x', role: 'user', text: 'other' }],
    });
    await store().chooseAppearance('ROBOT');
    expect(store()).toMatchObject({ appearance: 'ROBOT', conversationId: 'conv-a', live: { text: 'Hel' } });
    await stream.put(done());
    await sending;
    expect(texts()).toEqual(['hi', 'Hello there']);
  });

  it('replaces the local photo by the protected link of the server', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:local');
    URL.revokeObjectURL = vi.fn();
    const stream = nextStream();
    const photo = new File(['x'], 'a.png', { type: 'image/png' });
    const sending = store().send('', photo);
    expect(lunaApi.streamMessage.mock.calls[0][0].imageFile).toBe(photo);
    const imageUrl = 'https://api.test/api/luna/media/u1?token=t';
    const turn = done();
    turn.data.userMessage = { ...user, imageUrl };
    await stream.put(turn);
    await sending;
    expect(store().messages[0].imageUrl).toBe(imageUrl);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:local');
  });

  it('opens another conversation only after the answer', async () => {
    const stream = nextStream();
    const sending = store().send('hi');
    await stream.put(accepted);
    await store().openConversation('conv-b');
    expect(lunaApi.getSession).not.toHaveBeenCalled();
    await stream.put(done());
    await sending;
    lunaApi.getSession.mockResolvedValue({ conversations: [], conversation: { id: 'conv-b' }, messages: [] });
    await store().openConversation('conv-b');
    expect(store()).toMatchObject({ conversationId: 'conv-b', messages: [], live: null });
  });

  describe('older server', () => {
    it('uses the old route when streaming is not offered', async () => {
      useLunaStore.setState(applyLunaSession({ conversations: [], conversation: { id: 'conv-a' }, features: {} }));
      expect(store()).toMatchObject({ canStream: false, canStop: false });
      lunaApi.sendMessage.mockResolvedValue(done().data);
      await store().send('hi');
      await store().stopGeneration();
      expect(lunaApi.streamMessage).not.toHaveBeenCalled();
      expect(lunaApi.cancelMessage).not.toHaveBeenCalled();
      expect(texts()).toEqual(['hi', 'Hello there']);
    });

    it('goes back to the old route when the server was rolled back', async () => {
      const stream = nextStream();
      lunaApi.sendMessage.mockResolvedValue(done().data);
      const sending = store().send('hi');
      await stream.fail({ response: { status: 404, data: { code: 'NOT_FOUND' } } });
      await sending;
      expect(lunaApi.sendMessage.mock.calls[0][0].clientNonce).toBe(nonceOf(0));
      expect(store()).toMatchObject({ canStream: false, canStop: false, error: null });
      expect(texts()).toEqual(['hi', 'Hello there']);
    });
  });

  it('reads the features of the server', () => {
    const features = { streaming: true, stopGeneration: true };
    expect(applyLunaSession({ conversations: [], features })).toMatchObject({ canStream: true, canStop: true });
  });
});
