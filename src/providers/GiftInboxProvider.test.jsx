import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../services/giftsPagination', () => ({
  fetchPendingReceivedGifts: vi.fn(),
}));

const authState = {
  isAuthed: true,
  isAuthLoading: false,
  user: { id: 'user-1' },
};

vi.mock('../zustand/useAuthStore', () => ({
  useAuthStore: Object.assign(
    (selector) => selector(authState),
    { getState: () => authState },
  ),
}));

const hydratePending = vi.fn();
const pruneOpened = vi.fn();
const clear = vi.fn();

vi.mock('../zustand/useGiftInboxStore', () => ({
  useGiftInboxStore: (selector) =>
    selector({
      hydratePending,
      pruneOpened,
      clear,
    }),
}));

vi.mock('../components/Gifts/GiftBoxOverlay', () => ({
  default: () => null,
}));

import { fetchPendingReceivedGifts } from '../services/giftsPagination';
import { GiftInboxProvider } from './GiftInboxProvider';

describe('GiftInboxProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchPendingReceivedGifts.mockResolvedValue([
      { id: 'g1', status: 'PENDING' },
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('hydrates pending gifts immediately on /my-gifts', async () => {
    render(
      <MemoryRouter initialEntries={['/my-gifts']}>
        <GiftInboxProvider />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(fetchPendingReceivedGifts).toHaveBeenCalledTimes(1);
    });
    expect(hydratePending).toHaveBeenCalledWith([{ id: 'g1', status: 'PENDING' }]);
  });

  it('defers pending hydrate off the critical path on other routes', async () => {
    vi.useFakeTimers();
    const originalRic = window.requestIdleCallback;
    const originalCancel = window.cancelIdleCallback;
    window.requestIdleCallback = (cb) => window.setTimeout(cb, 100);
    window.cancelIdleCallback = (id) => window.clearTimeout(id);

    render(
      <MemoryRouter initialEntries={['/first-page']}>
        <GiftInboxProvider />
      </MemoryRouter>,
    );

    expect(fetchPendingReceivedGifts).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });

    expect(fetchPendingReceivedGifts).toHaveBeenCalledTimes(1);

    window.requestIdleCallback = originalRic;
    window.cancelIdleCallback = originalCancel;
    vi.useRealTimers();
  });

  it('does not hydrate when the authed user changed before the response', async () => {
    let resolveFetch;
    fetchPendingReceivedGifts.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = () => resolve([{ id: 'stale', status: 'PENDING' }]);
        }),
    );

    render(
      <MemoryRouter initialEntries={['/my-gifts']}>
        <GiftInboxProvider />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(fetchPendingReceivedGifts).toHaveBeenCalled();
    });

    authState.user = { id: 'user-2' };
    resolveFetch();

    await waitFor(() => {
      expect(fetchPendingReceivedGifts).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(hydratePending).not.toHaveBeenCalled();
    });

    authState.user = { id: 'user-1' };
  });
});