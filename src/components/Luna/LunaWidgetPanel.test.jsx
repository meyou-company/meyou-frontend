import { act, fireEvent, render as renderPlain, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LunaPanel from './LunaWidgetPanel';
import { useLunaStore } from '../../zustand/useLunaStore';
import { useLunaAssistantStore } from '../../zustand/useLunaAssistantStore';
import { useAuthStore } from '../../zustand/useAuthStore';
import { lunaApi } from '../../services/lunaApi';

vi.mock('react-i18next', async (original) => ({
  ...(await original()),
  useTranslation: () => ({ t: (key) => key, i18n: { language: 'en' } }),
}));
vi.mock('../EmojiPicker/EmojiPickerButton', () => ({ default: () => null }));
vi.mock('../../services/lunaApi', () => ({
  lunaApi: { setAppearance: vi.fn(), transcribe: vi.fn(), sendMessage: vi.fn(), getSession: vi.fn() },
}));
vi.mock('../../services/lunaAssistantApi', () => ({
  lunaAssistantApi: { getState: vi.fn(async () => ({ available: false, status: 'OFF', consent: null })) },
}));

const render = (ui) => renderPlain(ui, { wrapper: MemoryRouter });
const field = () => screen.getByRole('textbox');

describe('LunaWidgetPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    window.matchMedia = vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    useLunaStore.getState().resetSession();
    useLunaAssistantStore.getState().reset();
    useAuthStore.setState({ user: { id: 'user-a' } });
    useLunaStore.setState({
      isOpen: true,
      appearance: 'ROBOT',
      conversationId: 'c1',
      supportsConversations: true,
      messages: [{ id: 'm1', role: 'user', text: 'hi' }],
    });
  });

  it('keeps the draft when Enter is pressed while Luna is replying', () => {
    useLunaStore.setState({ sending: true });
    render(<LunaPanel onClose={() => {}} />);
    fireEvent.change(field(), { target: { value: 'next question' } });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(field().value).toBe('next question');
    expect(lunaApi.sendMessage).not.toHaveBeenCalled();
  });

  it('keeps the last message in sight when the keyboard resizes the chat, unless older ones are read', () => {
    let resized;
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback) { resized = callback; }
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    window.matchMedia = vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    const { unmount } = render(<LunaPanel onClose={() => {}} />);
    expect(document.querySelectorAll('.lunaPageCover')).toHaveLength(1);
    const chat = screen.getByRole('log');
    Object.defineProperties(chat, { scrollHeight: { value: 3000 }, clientHeight: { value: 150 } });
    act(() => resized([]));
    expect(chat.scrollTop).toBe(3000);
    chat.scrollTop = 1000;
    fireEvent.scroll(chat);
    act(() => resized([]));
    expect(chat.scrollTop).toBe(1000);
    unmount();
    expect(document.querySelector('.lunaPageCover')).toBeNull();
    vi.unstubAllGlobals();
  });

  it('shows loading instead of the greeting until the history is known', () => {
    useLunaStore.setState({ messages: [], supportsConversations: false, loading: true });
    render(<LunaPanel onClose={() => {}} />);
    expect(screen.queryByText('luna.emptyHello')).toBeNull();
    expect(screen.getByText('common.loading')).toBeTruthy();
  });

  it('opens the look picker on the current character, can be cancelled and shows errors', async () => {
    render(<LunaPanel onClose={() => {}} />);
    const openPicker = () => {
      fireEvent.click(screen.getByRole('button', { name: 'luna.menu' }));
      fireEvent.click(screen.getByText('luna.changeLook'));
    };
    openPicker();
    expect(screen.getByRole('button', { name: /luna.robotTitle/ }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByText('luna.cancel'));
    expect(field()).toBeTruthy();

    openPicker();
    lunaApi.setAppearance.mockRejectedValue({ response: { status: 500, data: { code: 'INTERNAL_ERROR' } } });
    fireEvent.click(screen.getByText('luna.pickerStart'));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('can resume animations after a pause', () => {
    render(<LunaPanel onClose={() => {}} />);
    const menu = () => fireEvent.click(screen.getByRole('button', { name: 'luna.menu' }));
    menu();
    fireEvent.click(screen.getByText('luna.pauseAnimation'));
    expect(localStorage.getItem('lunmeyo.luna.pauseAnim')).toBe('1');
    menu();
    fireEvent.click(screen.getByText('luna.resumeAnimation'));
    expect(localStorage.getItem('lunmeyo.luna.pauseAnim')).toBeNull();
  });

  it('has one menu with the limits of the chat, and it leads from the assistant back to the chat', async () => {
    useLunaStore.setState({ quota: { dailyUsed: 30, dailyLimit: 30, monthlyUsed: 40, monthlyLimit: 300 } });
    render(<LunaPanel onClose={() => {}} />);
    await act(async () => useLunaAssistantStore.getState().setMode('assistant'));
    fireEvent.click(screen.getByRole('button', { name: 'luna.menu' }));
    const meters = screen.getAllByRole('meter');
    expect(meters.map((m) => m.getAttribute('aria-valuenow'))).toEqual(['30', '40']);
    expect(screen.queryByRole('menuitem', { name: 'luna.clearChat' })).toBeNull();
    fireEvent.click(screen.getByRole('menuitem', { name: 'luna.history' }));
    expect(useLunaAssistantStore.getState().mode).toBe('chat');
    expect(useLunaStore.getState().sheet).toBe('history');
    act(() => useLunaStore.getState().setSheet(null));
  });

  it('leads to the privacy settings while there is no consent', async () => {
    const onClose = vi.fn();
    render(<LunaPanel onClose={onClose} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'luna.menu' }));
    expect(screen.queryByRole('menuitem', { name: 'luna.credits' })).toBeNull();
    fireEvent.click(screen.getByRole('menuitem', { name: 'luna.permissions' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('introduces Luna before the first choice of the character', () => {
    useLunaStore.setState({ appearance: null, messages: [], conversationId: null });
    render(<LunaPanel onClose={() => {}} />);
    expect(screen.getByRole('heading', { name: 'luna.welcome.title' })).toBeTruthy();
    expect(screen.getByText('luna.welcome.privacy')).toBeTruthy();
    expect(screen.queryByText('luna.cancel')).toBeNull();
    // A refresh in the background must not swallow the tap.
    act(() => useLunaStore.setState({ loading: true }));
    lunaApi.setAppearance.mockReturnValue(new Promise(() => {}));
    const start = screen.getByText('luna.pickerStart');
    fireEvent.click(start);
    expect(lunaApi.setAppearance).toHaveBeenCalledTimes(1);
    expect(start.disabled).toBe(true);
  });

  it('says in the header that an answer is written', () => {
    render(<LunaPanel onClose={() => {}} />);
    expect(screen.getByText('luna.subtitle')).toBeTruthy();
    act(() => useLunaStore.setState({ sending: true }));
    expect(screen.getByText('luna.writing')).toBeTruthy();
  });

  it('says when the text cannot get longer', () => {
    render(<LunaPanel onClose={() => {}} />);
    expect(screen.queryByText('luna.textLimit')).toBeNull();
    fireEvent.change(field(), { target: { value: 'x'.repeat(2000) } });
    expect(screen.getByText('luna.textLimit')).toBeTruthy();
  });

  it('offers the way back to the latest message', () => {
    render(<LunaPanel onClose={() => {}} />);
    const chat = screen.getByRole('log');
    Object.defineProperties(chat, { scrollHeight: { value: 3000 }, clientHeight: { value: 300 } });
    chat.scrollTop = 200;
    fireEvent.scroll(chat);
    fireEvent.click(screen.getByRole('button', { name: 'luna.toLatest' }));
    expect(chat.scrollTop).toBe(3000);
    expect(screen.queryByRole('button', { name: 'luna.toLatest' })).toBeNull();
  });

  describe('an answer that is being written', () => {
    const live = (patch = {}) =>
      act(() =>
        useLunaStore.setState({
          sending: true,
          canStop: true,
          live: { clientNonce: 'n1', text: '', stopping: false, recovering: false, note: null, ...patch },
        }),
      );
    const stop = () => screen.getByRole('button', { name: 'luna.stopGeneration' });

    it('shows the words as Markdown and the stop button instead of sending', () => {
      const stopGeneration = vi.spyOn(useLunaStore.getState(), 'stopGeneration').mockResolvedValue();
      useLunaStore.setState({ stopGeneration });
      vi.spyOn(performance, 'now').mockReturnValue(10_000);
      render(<LunaPanel onClose={() => {}} />);
      live();
      expect(screen.getByText('luna.thinking')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'luna.send' })).toBeNull();
      fireEvent.click(stop()); // second click of the double click that sent the message
      expect(stopGeneration).not.toHaveBeenCalled();

      live({ text: 'Some **bold' });
      expect(screen.getByText('bold').tagName).toBe('STRONG');
      expect(screen.queryByText('luna.thinking')).toBeNull();
      performance.now.mockReturnValue(11_000);
      fireEvent.click(stop());
      expect(stopGeneration).toHaveBeenCalledTimes(1);
      live({ text: 'Some **bold', stopping: true });
      expect(stop().getAttribute('aria-disabled')).toBe('true');
      expect(screen.getByText('luna.stopping')).toBeTruthy();
      vi.restoreAllMocks();
    });

    it('does not send the next draft with the second click on stop', async () => {
      render(<LunaPanel onClose={() => {}} />);
      fireEvent.change(field(), { target: { value: 'next question' } });
      live();
      act(() => useLunaStore.setState({ sending: false, live: null }));
      fireEvent.click(screen.getByRole('button', { name: 'luna.send' }));
      expect(lunaApi.sendMessage).not.toHaveBeenCalled();
      expect(field().value).toBe('next question');
    });

    it('has no stop button on an older server', () => {
      useLunaStore.setState({ sending: true });
      render(<LunaPanel onClose={() => {}} />);
      expect(screen.getByRole('button', { name: 'luna.send' }).disabled).toBe(true);
      expect(screen.getByText('luna.thinking')).toBeTruthy();
    });
  });

  describe('voice input', () => {
    let track;
    beforeEach(() => {
      track = { stop: vi.fn() };
      vi.stubGlobal(
        'MediaRecorder',
        class {
          static isTypeSupported = () => false;
          state = 'inactive';
          mimeType = 'audio/mp4';
          start() {
            this.state = 'recording';
          }
          stop() {
            this.state = 'inactive';
            this.ondataavailable?.({ data: new Blob(['x']) });
            void this.onstop?.();
          }
        },
      );
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [track] })) },
      });
      return () => vi.unstubAllGlobals();
    });

    it('releases the microphone and sends nothing when the panel closes', async () => {
      const { unmount } = render(<LunaPanel onClose={() => {}} />);
      fireEvent.click(screen.getByRole('button', { name: 'luna.recordVoice' }));
      await screen.findByText('luna.cancelRecording');
      unmount();
      expect(track.stop).toHaveBeenCalled();
      expect(lunaApi.transcribe).not.toHaveBeenCalled();
    });

    it('names an mp4 recording (Safari) as mp4', async () => {
      lunaApi.transcribe.mockResolvedValue({ text: 'voice text' });
      render(<LunaPanel onClose={() => {}} />);
      fireEvent.click(screen.getByRole('button', { name: 'luna.recordVoice' }));
      const stop = await screen.findByText('luna.stopRecording');
      await act(async () => fireEvent.click(stop));
      await waitFor(() => expect(field().value).toBe('voice text'));
      expect(lunaApi.transcribe.mock.calls[0][0].audioFile.name).toBe('luna-voice.mp4');
    });
  });
});
