import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { postsApi } from './postsApi';
import { api } from './api';

vi.spyOn(api, 'post');

beforeEach(() => {
  api.post.mockResolvedValue({ data: { id: 'r1', status: 'PENDING', createdAt: '2026-12-26T10:00:00Z' } });
});
afterEach(() => vi.clearAllMocks());

it('reports a post with the reason and the trimmed description', async () => {
  const res = await postsApi.reportPost('p 1', { reason: 'OTHER', details: '  Fake prize  ' });
  expect(api.post).toHaveBeenCalledWith('/posts/p%201/report', { reason: 'OTHER', details: 'Fake prize' });
  expect(res).toEqual({ id: 'r1', status: 'PENDING', createdAt: '2026-12-26T10:00:00Z' });
});

it('omits an empty description (the API rejects one)', async () => {
  await postsApi.reportPost('p1', { reason: 'SPAM', details: '   ' });
  await postsApi.reportComment('c1', { reason: 'SPAM' });
  expect(api.post.mock.calls).toEqual([
    ['/posts/p1/report', { reason: 'SPAM' }],
    ['/posts/comments/c1/report', { reason: 'SPAM' }],
  ]);
});
