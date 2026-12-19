import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LunaRunner from './LunaRunner';
import { useLunaStore } from '../../zustand/useLunaStore';
import { useAuthStore } from '../../zustand/useAuthStore';
import { lunaApi } from '../../services/lunaApi';

vi.mock('../../services/lunaApi', () => ({
  lunaApi: { sendMessage: vi.fn(), getSession: vi.fn(), createConversation: vi.fn() },
}));

const reply = {
  conversationId: 'c1',
  userMessage: { id: 'u1', role: 'user', text: 'hi' },
  assistantMessage: { id: 'a1', role: 'assistant', text: 'hello' },
};

describe('LunaRunner', () => {
  let frames;
  let now;
  let reduced;
  let notifyReduced;

  beforeEach(() => {
    vi.clearAllMocks();
    frames = new Map();
    now = 1000;
    reduced = false;
    notifyReduced = null;
    let nextId = 0;
    vi.stubGlobal('requestAnimationFrame', (cb) => {
      nextId += 1;
      frames.set(nextId, cb);
      return nextId;
    });
    vi.stubGlobal('cancelAnimationFrame', (id) => frames.delete(id));
    window.matchMedia = vi.fn(() => ({
      get matches() {
        return reduced;
      },
      addEventListener: (_type, cb) => {
        notifyReduced = cb;
      },
      removeEventListener: vi.fn(),
    }));
    useLunaStore.getState().resetSession();
    useAuthStore.setState({ user: { id: 'user-a' } });
    useLunaStore.setState({
      isOpen: true,
      appearance: 'MOON',
      conversationId: 'c1',
      supportsConversations: true,
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const runFrames = (count) =>
    act(() => {
      for (let i = 0; i < count; i += 1) {
        const batch = [...frames.values()];
        frames.clear();
        now += 1000 / 60;
        batch.forEach((cb) => cb(now));
      }
    });
  const mount = (props) => {
    const view = render(<LunaRunner appearance="MOON" paused={false} {...props} />);
    return { ...view, stage: view.container.querySelector('.lunaStage') };
  };

  it('thinks while the request is in flight and is glad about the answer, without extra requests', async () => {
    let answer;
    lunaApi.sendMessage.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { stage } = mount();
    expect(stage.dataset.mood).toBe('idle');
    expect(frames.size).toBe(0);

    await act(async () => void useLunaStore.getState().send('hi'));
    expect(stage.dataset.mood).toBe('think');
    runFrames(600);
    expect(frames.size).toBe(1);

    await act(async () => answer(reply));
    expect(stage.dataset.mood).toBe('joy');
    runFrames(900);
    expect(stage.dataset.face).toBe('happy');
    expect(frames.size).toBe(0);
    expect(lunaApi.sendMessage).toHaveBeenCalledTimes(1);
    expect(lunaApi.getSession).not.toHaveBeenCalled();
  });

  it('gets sad and stops on an error, then thinks again on retry', async () => {
    lunaApi.sendMessage.mockRejectedValueOnce({ response: { status: 502, data: { code: 'LUNA_AI_UNAVAILABLE' } } });
    const { stage } = mount();
    await act(async () => useLunaStore.getState().send('hi'));
    expect(stage.dataset.mood).toBe('sad');
    runFrames(900);
    expect(stage.dataset.face).toBe('sad');
    expect(frames.size).toBe(0);

    lunaApi.sendMessage.mockReturnValue(new Promise(() => {}));
    await act(async () => void useLunaStore.getState().retry());
    expect(stage.dataset.mood).toBe('think');
  });

  it('calms down when another conversation opens', async () => {
    lunaApi.sendMessage.mockResolvedValue(reply);
    const { stage } = mount();
    await act(async () => useLunaStore.getState().send('hi'));
    expect(stage.dataset.mood).toBe('joy');
    lunaApi.getSession.mockResolvedValue({
      appearance: 'MOON',
      conversation: { id: 'c2' },
      conversations: [{ id: 'c2' }],
      messages: [],
    });
    await act(async () => useLunaStore.getState().openConversation('c2'));
    expect(stage.dataset.mood).toBe('idle');
  });

  it('leaves no animation frame behind on close and on logout', async () => {
    lunaApi.sendMessage.mockReturnValue(new Promise(() => {}));
    const { stage, unmount } = mount();
    await act(async () => void useLunaStore.getState().send('hi'));
    expect(frames.size).toBe(1);
    act(() => useLunaStore.getState().resetSession());
    expect(stage.dataset.mood).toBe('idle');
    unmount();
    expect(frames.size).toBe(0);
  });

  it('does not animate when switched off or with reduced motion, but still shows the emotion', async () => {
    lunaApi.sendMessage.mockReturnValue(new Promise(() => {}));
    const { stage, rerender } = mount({ paused: true });
    await act(async () => void useLunaStore.getState().send('hi'));
    expect(stage.dataset.face).toBe('think');
    expect(frames.size).toBe(0);

    rerender(<LunaRunner appearance="MOON" paused={false} />);
    expect(frames.size).toBe(1);
    reduced = true;
    act(() => notifyReduced());
    expect(stage.dataset.still).toBe('true');
    expect(frames.size).toBe(0);
  });

  it('shows the chosen character', () => {
    const { stage, container } = mount({ appearance: 'ROBOT' });
    expect(stage.className).toContain('lunaStage--robot');
    expect(container.querySelector('.lunaActor').style.getPropertyValue('--sprite')).toContain('/luna/robot/');
    expect(container.querySelector('.lunaActor__part--armL')).toBeNull();
  });
});
