import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LunaRunner from './LunaRunner';
import { useLunaStore } from '../../zustand/useLunaStore';
import { useAuthStore } from '../../zustand/useAuthStore';
import { lunaApi } from '../../services/lunaApi';

vi.mock('../../services/lunaApi', () => ({
  lunaApi: {
    sendMessage: vi.fn(),
    streamMessage: vi.fn(),
    getSession: vi.fn(),
    createConversation: vi.fn(),
  },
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

  it.each([
    ['MOON', 'done', { ...reply, outcome: 'stopped' }, 'idle'],
    ['ROBOT', 'done', { ...reply, outcome: 'stopped' }, 'idle'],
    ['MOON', 'cancelled', {}, 'idle'],
    ['ROBOT', 'cancelled', {}, 'idle'],
    ['MOON', 'done', { ...reply, outcome: 'interrupted' }, 'idle'],
    ['ROBOT', 'done', { ...reply, outcome: 'complete' }, 'joy'],
    ['MOON', 'withdrawn', {}, 'sad'],
  ])('%s: a stream that ends with %s %j leaves the mood %s', async (appearance, event, data, mood) => {
    let finish;
    const end = new Promise((resolve) => (finish = resolve));
    lunaApi.streamMessage.mockImplementation(async function* () {
      yield { event: 'accepted', data: {} };
      yield { event: 'delta', data: { text: 'he' } };
      await end;
      yield { event, data };
    });
    useLunaStore.setState({ canStream: true, canStop: true });
    const { stage } = mount({ appearance });
    await act(async () => void useLunaStore.getState().send('hi'));
    expect(stage.dataset.mood).toBe('think');
    await act(async () => finish());
    expect(stage.dataset.mood).toBe(mood);
    runFrames(900);
    expect(frames.size).toBe(0); // at rest, nothing keeps running
  });

  it('thinks while the request is in flight and is glad about the answer', async () => {
    let answer;
    lunaApi.sendMessage.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { stage } = mount();
    expect(stage.dataset.mood).toBe('idle');
    expect(frames.size).toBe(0);

    await act(async () => void useLunaStore.getState().send('hi'));
    expect(stage.dataset.mood).toBe('think');
    runFrames(600);
    expect(stage.dataset.big).toBe('');
    expect(frames.size).toBe(1);

    await act(async () => answer(reply));
    expect(stage.dataset.mood).toBe('joy');
    runFrames(900);
    expect(stage.dataset.face).toBe('happy');
    expect(stage.dataset.big).toBeUndefined();
    expect(frames.size).toBe(0);
    expect(lunaApi.sendMessage).toHaveBeenCalledTimes(1);
    expect(lunaApi.getSession.mock.calls).toEqual([['c1']]); // titles and limits after the answer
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

  it('draws the Robot from a body, a face with eyelids and a glow; the Moon has none of them', () => {
    const { stage, unmount } = mount({ appearance: 'ROBOT' });
    for (const name of ['body', 'glow', 'disc', 'eyes', 'mouth']) {
      expect(stage.querySelector(`.lunaActor__part--${name}`)).toBeTruthy();
    }
    act(() => useLunaStore.setState({ sending: true, live: { text: 'he' } }));
    expect(stage.dataset.writing).toBe('true');
    unmount();
    expect(mount().stage.querySelector('.lunaActor__blink, .lunaActor__part--glow')).toBeNull();
  });
});
