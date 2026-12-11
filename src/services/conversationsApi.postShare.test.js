import { afterEach, expect, it, vi } from 'vitest';
import { api } from './api';
import { conversationsApi } from './conversationsApi';

vi.mock('./api', () => ({ api: { get: vi.fn(), post: vi.fn() }, apiPath: path => path }));
afterEach(() => vi.resetAllMocks());

it.each([
  { messages: [{ id: 'shared', text: 'https://lunmeyo.com/post/original' }] },
  { data: { items: [{ id: 'shared', text: 'https://lunmeyo.com/post/original' }] } },
  { items: [{ id: 'shared', text: 'https://lunmeyo.com/post/original' }] },
])('keeps shared-post messages in chat history across response envelopes', async payload => {
  api.get.mockResolvedValue({ data: payload });
  const history = await conversationsApi.getMessages('chat');
  expect(history.items).toEqual([{ id: 'shared', text: 'https://lunmeyo.com/post/original' }]);
});
