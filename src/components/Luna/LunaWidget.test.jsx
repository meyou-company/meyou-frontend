import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LunaWidget from './LunaWidget';
import { useLunaStore } from '../../zustand/useLunaStore';
import { useAuthStore } from '../../zustand/useAuthStore';
import { lunaApi } from '../../services/lunaApi';

vi.mock('react-i18next', async (original) => ({
  ...(await original()),
  useTranslation: () => ({ t: (key) => key, i18n: { language: 'en' } }),
}));
vi.mock('../EmojiPicker/EmojiPickerButton', () => ({ default: () => null }));
vi.mock('../../services/lunaAssistantApi', () => ({
  lunaAssistantApi: { getState: vi.fn(async () => ({ available: false, status: 'OFF', consent: null })) },
}));
vi.mock('../../services/lunaApi', () => ({
  lunaApi: { getSession: vi.fn(), getConversation: vi.fn(), sendMessage: vi.fn(), transcribe: vi.fn() },
}));

const store = () => useLunaStore.getState();
const signIn = (id) =>
  useAuthStore.setState({
    user: { id, lunaAppearance: 'MOON', profileCompleted: true, acceptedTerms: true, emailVerified: true },
    token: 't',
    isAuthed: true,
    isAuthLoading: false,
  });
const session = (text, imageUrl) => ({
  appearance: 'MOON',
  conversations: [{ id: 'c', title: text }],
  conversation: { id: 'c' },
  messages: [{ id: 'm', role: 'user', text, imageUrl }],
});

describe('LunaWidget', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    window.matchMedia = vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    store().resetSession();
    signIn('user-a');
    lunaApi.getSession.mockResolvedValue(session('of user a', 'https://x.test/a'));
  });
  const mount = () => render(<MemoryRouter initialEntries={['/profile']}><LunaWidget /></MemoryRouter>);
  const openPanel = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'luna.fabAria' }));
    await waitFor(() => expect(screen.getByRole('textbox')).toBeTruthy(), { timeout: 10000 });
    await waitFor(() => expect(store().conversationId).toBe('c'));
  };

  it('returns the focus to the button that opened Luna, after Escape and after the close button', async () => {
    mount();
    for (const close of [
      () => fireEvent.keyDown(window, { key: 'Escape' }),
      () => fireEvent.click(screen.getByRole('button', { name: 'luna.close' })),
    ]) {
      await openPanel();
      expect(document.activeElement.closest('.lunaPanel')).toBeTruthy();
      close();
      await waitFor(() => expect(document.activeElement.className).toContain('lunaFab'));
    }
  }, 20000);

  it('keeps nothing of the previous account when the user changes without signing out', async () => {
    mount();
    await openPanel();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'private draft' } });
    expect(store().readDraft().text).toBe('private draft');
    let answer;
    lunaApi.getConversation.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const renewing = store().renewPhoto('m', 'https://x.test/a');

    act(() => signIn('user-b'));
    expect(store()).toMatchObject({ isOpen: false, messages: [], conversations: [], conversationId: null, drafts: {} });
    expect(document.querySelector('.lunaPanel')).toBeNull();

    lunaApi.getSession.mockResolvedValue(session('of user b', 'https://x.test/b'));
    await openPanel();
    answer(session('of user a', 'https://x.test/a2'));
    expect(await renewing).toBe(false);
    expect(store().messages[0]).toMatchObject({ text: 'of user b', imageUrl: 'https://x.test/b' });
    expect(screen.getByRole('textbox').value).toBe('');
  }, 20000);

  it('does not reset Luna when only the profile of the same user changes', () => {
    mount();
    useLunaStore.setState({ messages: [{ id: 'm' }] });
    act(() => useAuthStore.getState().setUserPatch({ firstName: 'New' }));
    expect(store().messages).toHaveLength(1);
  });
});
