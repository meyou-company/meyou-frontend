import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
vi.mock('../../services/lunaApi', () => ({
  lunaApi: {
    getSession: vi.fn(),
    renameConversation: vi.fn(),
    searchAll: vi.fn(),
    messagesAround: vi.fn(),
  },
}));

const store = () => useLunaStore.getState();
const session = (features = { renameConversation: true, globalSearch: true }) => ({
  appearance: 'MOON',
  features,
  conversations: [
    { id: 'a', title: 'First', updatedAt: '2026-01-02T00:00:00Z' },
    { id: 'b', title: 'Second', updatedAt: '2026-01-01T00:00:00Z' },
  ],
  conversation: { id: 'a' },
  messages: [{ id: 'm', role: 'user', text: 'latest' }],
});

describe('Luna history', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    window.matchMedia = vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    Element.prototype.scrollIntoView = vi.fn();
    store().resetSession();
    useAuthStore.setState({
      user: { id: 'u', lunaAppearance: 'MOON', profileCompleted: true, acceptedTerms: true, emailVerified: true },
      token: 't',
      isAuthed: true,
      isAuthLoading: false,
    });
    lunaApi.getSession.mockResolvedValue(session());
  });

  const openSheet = async (sheet) => {
    render(<MemoryRouter initialEntries={['/profile']}><LunaWidget /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'luna.fabAria' }));
    await waitFor(() => expect(store().conversationId).toBe('a'));
    await waitFor(() => expect(document.querySelector('.lunaComposer')).toBeTruthy(), { timeout: 10000 });
    act(() => store().setSheet(sheet));
    await waitFor(() => expect(store().loading).toBe(false));
  };
  const openRename = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'luna.chatActions: Second' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'luna.renameChat' }));
    return screen.findByRole('textbox', { name: 'luna.renameChatLabel' });
  };

  it('renames with Enter, keeps the chat open and returns the focus to the row', async () => {
    await openSheet('history');
    const input = await openRename();
    expect(input.value).toBe('Second');
    expect(document.activeElement).toBe(input);
    lunaApi.renameConversation.mockResolvedValue({ conversation: { id: 'b', title: 'Нова 🌙' } });
    fireEvent.change(input, { target: { value: '  Нова   🌙 ' } });
    fireEvent.submit(input.closest('form'));
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'luna.renameChatLabel' })).toBeNull());
    expect(lunaApi.renameConversation).toHaveBeenCalledExactlyOnceWith('b', 'Нова 🌙');
    const row = screen.getByRole('button', { name: 'luna.chatActions: Нова 🌙' });
    expect(document.activeElement).toBe(row);
    expect(store()).toMatchObject({ conversationId: 'a', sheet: 'history' });
  }, 20000);

  it('closes layers with Escape one by one and saves nothing', async () => {
    await openSheet('history');
    await openRename();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(store()).toMatchObject({ confirm: null, sheet: 'history', isOpen: true });
    fireEvent.click(screen.getByRole('button', { name: 'luna.chatActions: Second' }));
    expect(screen.getByRole('menu')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(store().sheet).toBe('history');
    expect(lunaApi.renameConversation).not.toHaveBeenCalled();
  }, 20000);

  it('keeps the typed title and shows why it was not saved', async () => {
    await openSheet('history');
    const input = await openRename();
    const save = screen.getByRole('button', { name: 'common.save' });
    fireEvent.change(input, { target: { value: '   ' } });
    expect(save.disabled).toBe(true);
    fireEvent.change(input, { target: { value: '🌙'.repeat(81) } });
    expect(save.disabled).toBe(true);
    fireEvent.change(input, { target: { value: '🌙'.repeat(80) } });
    expect(save.disabled).toBe(false);
    lunaApi.renameConversation.mockRejectedValue(new Error('offline'));
    fireEvent.click(save);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(input.value).toBe('🌙'.repeat(80));
    expect(store().conversations[1].title).toBe('Second');
  }, 20000);

  it('deletes from the same menu after a confirmation', async () => {
    await openSheet('history');
    fireEvent.click(screen.getByRole('button', { name: 'luna.chatActions: Second' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'luna.deleteChatConfirm' }));
    expect(store().confirm).toEqual({ kind: 'delete', conversationId: 'b' });
    expect(screen.getByRole('alertdialog')).toBeTruthy();
  }, 20000);

  it('offers only deleting and no search in all chats with an older server', async () => {
    lunaApi.getSession.mockResolvedValue(session(null));
    await openSheet('history');
    expect(screen.getByRole('button', { name: 'luna.deleteChat: Second' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'luna.chatActions: Second' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'luna.searchAll' })).toBeNull();
  }, 20000);

  it('searches in all chats, marks the words and opens an old message', async () => {
    await openSheet('searchAll');
    const sheet = within(screen.getByRole('dialog', { name: 'luna.searchAll' }));
    lunaApi.searchAll.mockResolvedValue({
      items: [
        { conversationId: 'b', conversationTitle: 'Second', messageId: 'old', role: 'assistant', snippet: '…the **Treasure** is here', date: '2025-01-01T00:00:00Z' },
      ],
      nextCursor: null,
    });
    fireEvent.change(sheet.getByRole('searchbox'), { target: { value: 'treasure' } });
    const result = await sheet.findByRole('button', { name: /Second/ });
    expect(result.querySelector('mark').textContent).toBe('Treasure');
    lunaApi.getSession.mockResolvedValue({ ...session(), conversation: { id: 'b' } });
    lunaApi.messagesAround.mockResolvedValue({ messages: [{ id: 'old', role: 'assistant', text: 'the Treasure is here' }] });
    fireEvent.click(result);
    await waitFor(() => expect(document.querySelector('.lunaTurn.is-highlight')?.dataset.lunaMsg).toBe('old'));
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'luna.toLatest' }));
    expect(document.querySelector('[data-luna-msg="m"]')).toBeTruthy();
    expect(document.querySelector('[data-luna-msg="old"]')).toBeNull();
  }, 20000);

  it('offers to go on when the server has read only a part of a long history', async () => {
    await openSheet('searchAll');
    lunaApi.searchAll.mockResolvedValueOnce({ items: [], nextCursor: 'c1' });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'rare' } });
    const more = await screen.findByRole('button', { name: 'luna.showMore' });
    expect(screen.queryByText('luna.searchEmpty')).toBeNull();
    lunaApi.searchAll.mockResolvedValueOnce({ items: [], nextCursor: null });
    fireEvent.click(more);
    await waitFor(() => expect(screen.getByText('luna.searchEmpty')).toBeTruthy());
    expect(lunaApi.searchAll).toHaveBeenCalledTimes(2);
  }, 20000);

  it('clears the query and says when nothing was found', async () => {
    await openSheet('searchAll');
    const field = screen.getByRole('searchbox');
    lunaApi.searchAll.mockResolvedValue({ items: [], nextCursor: null });
    fireEvent.change(field, { target: { value: 'nothing' } });
    await waitFor(() => expect(screen.getByText('luna.searchEmpty')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'luna.clearSearch' }));
    expect(field.value).toBe('');
    expect(document.activeElement).toBe(field);
    expect(screen.getByText('luna.searchAllHint')).toBeTruthy();
  }, 20000);
});
