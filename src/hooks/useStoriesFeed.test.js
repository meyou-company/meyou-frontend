import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useStoriesFeed } from './useStoriesFeed';
import { useAuthStore } from '../zustand/useAuthStore';

vi.mock('../services/storiesApi', () => ({
  storiesApi: {
    getFeed: vi.fn(),
  },
}));

vi.mock('../services/subscriptionsApi', () => ({
  subscriptionsApi: {
    getFollowing: vi.fn(),
  },
}));

import { storiesApi } from '../services/storiesApi';
import { subscriptionsApi } from '../services/subscriptionsApi';

describe('useStoriesFeed', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: { id: 'viewer-1' },
      isAuthed: true,
      isAuthLoading: false,
      token: 't',
    });
    storiesApi.getFeed.mockResolvedValue([
      { author: { id: 'u1' }, stories: [{ id: 's1', createdAt: '2020-01-02' }] },
    ]);
    subscriptionsApi.getFollowing.mockImplementation(
      () => new Promise((resolve) => {
        setTimeout(() => resolve({ data: { items: [{ id: 'u1' }] } }), 50);
      }),
    );
  });

  it('shows stories before following finishes loading', async () => {
    const { result } = renderHook(() => useStoriesFeed());

    await waitFor(() => {
      expect(result.current.storiesLoading).toBe(false);
    });
    expect(result.current.storiesGroups).toHaveLength(1);
    expect(storiesApi.getFeed).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(result.current.storiesGroups[0]?.author?.amIFollowing).toBe(true);
    });
    expect(subscriptionsApi.getFollowing).toHaveBeenCalledWith({ take: 200 });
  });

  it('ignores stale following merge after a newer reload', async () => {
    let resolveFollowingSlow;
    const followingSlow = new Promise((resolve) => {
      resolveFollowingSlow = () => resolve({ data: { items: [{ id: 'u1' }] } });
    });

    storiesApi.getFeed
      .mockResolvedValueOnce([
        { author: { id: 'u1' }, stories: [{ id: 's1', createdAt: '2020-01-01' }] },
      ])
      .mockResolvedValueOnce([
        { author: { id: 'u1' }, stories: [{ id: 's1', createdAt: '2020-01-01' }] },
      ]);

    subscriptionsApi.getFollowing
      .mockImplementationOnce(() => followingSlow)
      .mockResolvedValueOnce({ data: { items: [] } });

    const { result } = renderHook(() => useStoriesFeed());

    await waitFor(() => {
      expect(result.current.storiesLoading).toBe(false);
    });

    await result.current.reloadStories();

    await waitFor(() => {
      expect(subscriptionsApi.getFollowing).toHaveBeenCalledTimes(2);
    });

    resolveFollowingSlow();

    await waitFor(() => {
      expect(result.current.storiesGroups[0]?.author?.amIFollowing).toBe(false);
    });
  });

  it('does not overwrite a local follow change with stale following data', async () => {
    let resolveFollowing;
    const followingDeferred = new Promise((resolve) => {
      resolveFollowing = () => resolve({ data: { items: [] } });
    });

    subscriptionsApi.getFollowing.mockReset();
    subscriptionsApi.getFollowing.mockReturnValue(followingDeferred);

    const { result } = renderHook(() => useStoriesFeed());

    await waitFor(() => {
      expect(result.current.storiesLoading).toBe(false);
    });

    act(() => {
      result.current.setStoriesGroups((prev) =>
        prev.map((group) => ({
          ...group,
          author: { ...group.author, amIFollowing: true },
          isFollowingAuthor: true,
        })),
      );
    });

    resolveFollowing();

    await waitFor(() => {
      expect(result.current.storiesGroups[0]?.author?.amIFollowing).toBe(true);
    });
  });

  it('keeps stories visible when following request fails', async () => {
    subscriptionsApi.getFollowing.mockReset();
    subscriptionsApi.getFollowing.mockRejectedValue(new Error('network'));

    const { result } = renderHook(() => useStoriesFeed());

    await waitFor(() => {
      expect(result.current.storiesLoading).toBe(false);
    });

    expect(result.current.storiesGroups).toHaveLength(1);
    expect(result.current.storiesGroups[0]?.author?.amIFollowing).toBeUndefined();
  });
});