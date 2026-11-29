import { describe, expect, it, vi, beforeEach } from 'vitest';
import { useLunaStore } from './useLunaStore';
import { useAuthStore } from './useAuthStore';
import { lunaApi } from '../services/lunaApi';

vi.mock('../services/lunaApi', () => ({
  lunaApi: {
    getSession: vi.fn(),
  },
}));

describe('useLunaStore.resetSession', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useLunaStore.getState().resetSession();
    useAuthStore.setState({
      user: { id: 'user-a', lunaAppearance: 'MOON' },
      token: 'token-a',
      isAuthed: true,
      isAuthLoading: false,
    });
    useLunaStore.setState({
      isOpen: true,
      messages: [{ id: 'm1', role: 'user', text: 'secret' }],
      conversationId: 'conv-a',
    });
  });

  it('clears persisted Luna state on logout reset', () => {
    useLunaStore.getState().resetSession();
    const state = useLunaStore.getState();
    expect(state.messages).toEqual([]);
    expect(state.conversationId).toBeNull();
    expect(state.isOpen).toBe(false);
  });

  it('does not apply a stale load for the previous user', async () => {
    let resolveSession;
    lunaApi.getSession.mockReturnValue(
      new Promise((resolve) => {
        resolveSession = () =>
          resolve({
            appearance: 'MOON',
            messages: [{ id: 'leaked', role: 'assistant', text: 'from A' }],
            conversation: { id: 'conv-a' },
          });
      }),
    );

    const loadPromise = useLunaStore.getState().load();
    useLunaStore.getState().resetSession();
    useAuthStore.setState({
      user: { id: 'user-b', lunaAppearance: 'ROBOT' },
      token: 'token-b',
      isAuthed: true,
    });

    resolveSession();
    await loadPromise;

    expect(useLunaStore.getState().messages).toEqual([]);
    expect(lunaApi.getSession).toHaveBeenCalled();
  });
});