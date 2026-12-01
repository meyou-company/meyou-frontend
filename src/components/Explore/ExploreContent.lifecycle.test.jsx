import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ExploreContent from './ExploreContent';

const meDeferred = vi.fn();
const followingDeferred = vi.fn();

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key) => key }),
}));

vi.mock('../../services/auth', () => ({
  authApi: { me: (...args) => meDeferred(...args) },
}));

vi.mock('../../services/subscriptionsApi', () => ({
  subscriptionsApi: { getFollowing: (...args) => followingDeferred(...args) },
}));

vi.mock('../../services/usersApi', () => ({
  usersApi: { search: vi.fn(() => Promise.resolve({ data: { users: [] } })) },
}));

vi.mock('../../zustand/usePresenceStore', () => ({
  usePresenceStore: {
    getState: () => ({ hydrateMany: vi.fn() }),
  },
}));

vi.mock('./SearchFilterModal', () => ({
  default: () => null,
}));

/**
 * API responses are deferred and resolved by the test (not by real timers), so no
 * timer or pending request outlives the test: late responses after unmount are
 * delivered explicitly and the rest are settled in afterEach.
 */
const pendingResponses = [];
const deferredResponse = (value) =>
  new Promise((resolve) => {
    pendingResponses.push(() => resolve(value));
  });
const resolvePendingResponses = async () => {
  pendingResponses.splice(0).forEach((resolve) => resolve());
  await new Promise((r) => setTimeout(r, 0));
};

describe('ExploreContent lifecycle (015)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    meDeferred.mockImplementation(() => deferredResponse({ data: { id: 'me', city: 'Kyiv' } }));
    followingDeferred.mockImplementation(() => deferredResponse({ data: { items: [{ id: 'u1' }] } }));
  });

  afterEach(async () => {
    cleanup();
    await resolvePendingResponses();
  });

  it('does not throw after unmount when loadCurrentUser resolves late', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { unmount } = render(
      <MemoryRouter>
        <ExploreContent />
      </MemoryRouter>,
    );

    unmount();

    await expect(resolvePendingResponses()).resolves.toBeUndefined();

    expect(meDeferred).toHaveBeenCalledTimes(1);
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('loads following list on mount', async () => {
    render(
      <MemoryRouter>
        <ExploreContent />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(followingDeferred).toHaveBeenCalledTimes(1);
    });
  });
});