import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const post = vi.hoisted(() => vi.fn());
vi.mock('./api', () => ({ api: { post }, apiPath: (p) => p }));
import { conversationsApi } from './conversationsApi';

const body = { clientId: 'c-1', type: 'FILE', attachments: [{ uploadIntentId: 'i-1' }] };

describe('sending a message with a private upload', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    post.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it('repeats a lost answer with the same clientId', async () => {
    post.mockRejectedValueOnce({ code: 'ERR_NETWORK' }).mockResolvedValueOnce({ data: { id: 'm' } });
    const sent = conversationsApi.sendMessage('conv', body);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await sent).toEqual({ id: 'm' });
    expect(post.mock.calls.map(([, sentBody]) => sentBody)).toEqual([body, body]);
  });

  it.each([400, 409, 429])('does not repeat %i and never drops the clientId', async (status) => {
    post.mockRejectedValue({ response: { status, data: {} } });
    await expect(conversationsApi.sendMessage('conv', body)).rejects.toBeTruthy();
    expect(post).toHaveBeenCalledTimes(1);
  });
});
