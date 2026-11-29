import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useStoriesFeed } from './useStoriesFeed';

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
});