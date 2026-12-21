import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from './api';
import { lunaApi } from './lunaApi';

const encode = (text) => new TextEncoder().encode(text);
const message = { text: 'hi', clientNonce: 'nonce-12345', conversationId: 'c1' };

/** A response body that the test feeds by hand. */
function body() {
  let controller;
  const stream = new ReadableStream({ start: (c) => (controller = c) });
  return { stream, push: (text) => controller.enqueue(encode(text)), close: () => controller.close() };
}

async function collect(signal = new AbortController().signal, request = message) {
  const events = [];
  for await (const event of lunaApi.streamMessage(request, signal)) events.push(event.event);
  return events;
}

describe('lunaApi.streamMessage', () => {
  beforeEach(() => {
    vi.spyOn(api, 'post');
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('yields the events and ends after the last one', async () => {
    const { stream, push } = body();
    api.post.mockResolvedValue({ data: stream });
    push(': ok\n\nevent: accepted\ndata: {}\n\nevent: delta\ndata: {"text":"a"}\n\n');
    push('event: done\ndata: {}\n\n');
    expect(await collect()).toEqual(['accepted', 'delta', 'done']);
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post.mock.calls[0]).toMatchObject([
      expect.stringContaining('luna/messages/stream'),
      message,
      { adapter: 'fetch', responseType: 'stream', timeout: 0 },
    ]);
  });

  it('sends a photo as a form', async () => {
    const { stream, push } = body();
    api.post.mockResolvedValue({ data: stream });
    push('event: done\ndata: {}\n\n');
    await collect(undefined, { ...message, imageFile: new File(['x'], 'a.png', { type: 'image/png' }) });
    const form = api.post.mock.calls[0][1];
    expect(form.get('clientNonce')).toBe('nonce-12345');
    expect(form.get('image').name).toBe('a.png');
  });

  it('gives the error of the API when the answer has not started', async () => {
    const { stream, push, close } = body();
    push('{"code":"LUNA_DAILY_LIMIT","details":{"retryable":false}}');
    close();
    api.post.mockRejectedValue({ response: { status: 429, data: stream } });
    await expect(collect()).rejects.toMatchObject({
      response: { status: 429, data: { code: 'LUNA_DAILY_LIMIT' } },
    });
  });

  it('reports a connection that closes before the last event', async () => {
    const { stream, push, close } = body();
    api.post.mockResolvedValue({ data: stream });
    push('event: accepted\ndata: {}\n\n');
    close();
    await expect(collect()).rejects.toMatchObject({ code: 'ERR_NETWORK', streamLost: true });
  });

  it('gives up a silent connection after 25 seconds, heartbeats keep it', async () => {
    vi.useFakeTimers();
    const { stream, push } = body();
    api.post.mockImplementation(async (_url, _data, { signal }) => ({
      data: stream.pipeThrough(new TransformStream(), { signal }),
    }));
    let error = null;
    const reading = collect().catch((e) => (error = e));
    for (let i = 0; i < 4; i += 1) {
      push(': ok\n\n');
      await vi.advanceTimersByTimeAsync(20_000);
    }
    expect(error).toBeNull();
    await vi.advanceTimersByTimeAsync(6_000);
    await reading;
    expect(error).toMatchObject({ streamLost: true });
  });
});
