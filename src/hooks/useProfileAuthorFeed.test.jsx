import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { postsApi } from '../services/postsApi';
import { useAuthStore } from '../zustand/useAuthStore';
import { useProfileAuthorFeed } from './useProfileAuthorFeed';

const KEY = 'profile-feed-cache:o';
const post = (id, visibility) => ({
  id,
  visibility,
  text: id,
  authorId: 'o',
  author: { id: 'o', username: 'ana' },
  createdAt: '2027-01-01T10:00:00Z',
});
const cached = () => (JSON.parse(localStorage.getItem(KEY)) ?? []).map((p) => p.id);
const shown = (r) => r.result.current.feedPosts.map((p) => p.id);

beforeEach(() => {
  localStorage.clear();
  useAuthStore.setState({ user: { id: 'me' } });
});

it('only public posts of someone else stay in the browser; VIP ones are still shown', async () => {
  const items = [post('vip', 'VIP'), post('followers', 'FOLLOWERS'), post('public', 'PUBLIC')];
  vi.spyOn(postsApi, 'listByAuthorWithMeta').mockResolvedValue({ items, total: 3 });
  const r = renderHook(() => useProfileAuthorFeed('o'));
  await waitFor(() => expect(shown(r)).toHaveLength(3));
  expect(cached()).toEqual(['public']);
});

it('VIP posts kept by an older version are never shown again, also when the server refuses', async () => {
  localStorage.setItem(KEY, JSON.stringify([post('vip', 'VIP'), post('public', 'PUBLIC')]));
  vi.spyOn(postsApi, 'listByAuthorWithMeta').mockRejectedValue(new Error('403'));
  const r = renderHook(() => useProfileAuthorFeed('o'));
  await waitFor(() => expect(r.result.current.feedError).not.toBe(''));
  expect(shown(r)).toEqual(['public']);
  expect(cached()).toEqual(['public']);
});

it('my own posts are kept as before', async () => {
  useAuthStore.setState({ user: { id: 'o' } });
  vi.spyOn(postsApi, 'listByAuthorWithMeta').mockResolvedValue({ items: [post('vip', 'VIP')], total: 1 });
  const r = renderHook(() => useProfileAuthorFeed('o'));
  await waitFor(() => expect(shown(r)).toEqual(['vip']));
  expect(cached()).toEqual(['vip']);
});
