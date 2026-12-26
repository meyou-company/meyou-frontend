import { act, fireEvent, render as renderPlain, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LunaPanel from './LunaWidgetPanel';
import LunaChatConsentSettings from '../Settings/LunaChatConsentSettings';
import { lunaApi } from '../../services/lunaApi';
import { LUNA_AI_CONSENT_TEXT_VERSION as VERSION } from '../../utils/lunaAiConsent';
import { bindLunaTabSync } from '../../utils/lunaConversations';
import { useAuthStore } from '../../zustand/useAuthStore';
import { useLunaAssistantStore } from '../../zustand/useLunaAssistantStore';
import { useLunaStore } from '../../zustand/useLunaStore';

vi.mock('react-i18next', async (original) => ({
  ...(await original()),
  useTranslation: () => ({ t: (key) => key, i18n: { language: 'en' } }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));
vi.mock('../EmojiPicker/EmojiPickerButton', () => ({ default: () => null }));
vi.mock('../../services/lunaApi', () => ({
  lunaApi: {
    transcribe: vi.fn(), sendMessage: vi.fn(), getSession: vi.fn(),
    getAiConsent: vi.fn(), grantAiConsent: vi.fn(), revokeAiConsent: vi.fn(),
  },
}));
vi.mock('../../services/lunaAssistantApi', () => ({
  lunaAssistantApi: { getState: vi.fn(async () => ({ available: false, status: 'OFF', consent: null })) },
}));

const consent = (status, over = {}) => ({
  required: true, status, textVersion: VERSION, provider: 'OPENAI',
  grantedAt: status === 'OFF' ? null : '2026-12-26T10:00:00Z', ...over,
});
const session = (aiConsent, messages = []) => ({
  appearance: 'MOON', demo: false, quota: null, messages, conversations: [{ id: 'c1' }],
  conversation: { id: 'c1' }, ...(aiConsent ? { aiConsent } : {}),
});
const OLD = [{ id: 'm1', role: 'user', text: 'old message' }];
const refusal = (code, status, details) => ({ response: { status, data: { code, details } } });
const button = (key) => screen.getByRole('button', { name: `luna.aiConsent.${key}` });
const noButton = (key) => expect(screen.queryByRole('button', { name: `luna.aiConsent.${key}` })).toBeNull();
const openPanel = async (value) => {
  lunaApi.getSession.mockResolvedValue(value);
  renderPlain(<LunaPanel onClose={() => {}} />, { wrapper: MemoryRouter });
  await act(() => useLunaStore.getState().open());
  await waitFor(() => expect(useLunaStore.getState().loading).toBe(false));
};
const nothingSent = () => {
  expect(lunaApi.sendMessage).not.toHaveBeenCalled();
  expect(lunaApi.transcribe).not.toHaveBeenCalled();
};

beforeEach(() => {
  vi.resetAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  window.matchMedia = vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  act(() => {
    useLunaStore.getState().resetSession();
    useLunaAssistantStore.getState().reset();
    useAuthStore.setState({ user: { id: 'user-a' } });
  });
});

describe('Consent before the first message to Luna', () => {
  it('a new user reads the text first; nothing is accepted by itself', async () => {
    await openPanel(session(consent('OFF')));
    for (const key of ['lead', 'sentMessages', 'sentPhotos', 'sentVoice', 'why', 'keeps', 'withdraw']) {
      expect(screen.getByText(`luna.aiConsent.${key}`)).toBeTruthy();
    }
    expect(screen.getByRole('link', { name: 'luna.aiConsent.policy' }).getAttribute('href')).toBe('/legal/privacy');
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(lunaApi.grantAiConsent).not.toHaveBeenCalled();
    nothingSent();
  });

  it('accepting sends the version of the text that was read and opens the chat', async () => {
    await openPanel(session(consent('OFF')));
    lunaApi.grantAiConsent.mockResolvedValue(consent('ACTIVE'));
    fireEvent.click(button('accept'));
    expect(await screen.findByRole('textbox')).toBeTruthy();
    expect(lunaApi.grantAiConsent).toHaveBeenCalledWith(VERSION);
    nothingSent();
  });

  it('declining leaves the chat without a field, prompts and microphone; the text can be opened again', async () => {
    await openPanel(session(consent('OFF')));
    fireEvent.click(button('decline'));
    expect(screen.getByText('luna.aiConsent.bar')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByText('luna.prompts.site')).toBeNull();
    expect(screen.queryByRole('button', { name: 'luna.recordVoice' })).toBeNull();
    expect(lunaApi.grantAiConsent).not.toHaveBeenCalled();
    fireEvent.click(button('barAction'));
    expect(button('accept')).toBeTruthy();
  });

  it('an existing user still reads the history', async () => {
    await openPanel(session(consent('OFF'), OLD));
    expect(screen.getByText('old message')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(button('barAction'));
    expect(button('accept')).toBeTruthy();
  });

  it('a failed answer of the server is no consent', async () => {
    await openPanel(session(consent('OFF')));
    lunaApi.grantAiConsent.mockRejectedValue({ response: { status: 500, data: {} } });
    fireEvent.click(button('accept'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('a changed text is shown again; one this version does not have asks for a reload', async () => {
    await openPanel(session(consent('OUTDATED'), []));
    expect(screen.getByText('luna.aiConsent.outdated')).toBeTruthy();
    lunaApi.grantAiConsent.mockRejectedValue(refusal('LUNA_AI_CONSENT_OUTDATED', 409, { textVersion: 'newer' }));
    fireEvent.click(button('accept'));
    expect(await screen.findByText('lunaAssistant.consent.reload')).toBeTruthy();
    noButton('accept');
  });

  it.each([
    ['an older server', undefined],
    ['a server without an AI provider', consent('OFF', { required: false })],
    ['a given consent', consent('ACTIVE')],
  ])('does not ask with %s', async (_name, aiConsent) => {
    await openPanel(session(aiConsent));
    expect(screen.getByRole('textbox')).toBeTruthy();
    noButton('accept');
  });

  it('withdrawn on another device: the message is not lost and can be sent after agreeing again', async () => {
    await openPanel(session(consent('ACTIVE'), OLD));
    lunaApi.sendMessage.mockRejectedValueOnce(refusal('LUNA_AI_CONSENT_REQUIRED', 403));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'new question' } });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
    expect(await screen.findByText('luna.aiConsent.bar')).toBeTruthy();
    expect(screen.queryByText('new question')).toBeNull();
    expect(screen.queryByRole('button', { name: 'luna.retry' })).toBeNull();

    lunaApi.grantAiConsent.mockResolvedValue(consent('ACTIVE'));
    fireEvent.click(button('barAction'));
    fireEvent.click(button('accept'));
    expect((await screen.findByRole('textbox')).value).toBe('new question');
    expect(lunaApi.sendMessage).toHaveBeenCalledTimes(1);
  });

  it('a session requested before the decision does not bring the old state back', async () => {
    await openPanel(session(consent('OFF')));
    let answer;
    lunaApi.getSession.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    act(() => void useLunaStore.getState().load());
    lunaApi.grantAiConsent.mockResolvedValue(consent('ACTIVE'));
    await act(() => useLunaStore.getState().grantAiConsent());
    await act(async () => answer(session(consent('OFF'))));
    expect(useLunaStore.getState().aiConsent.status).toBe('ACTIVE');
  });

  it('another tab follows a decision', async () => {
    await openPanel(session(consent('ACTIVE'), OLD));
    const stop = bindLunaTabSync(() => useLunaStore.getState());
    lunaApi.getSession.mockResolvedValue(session(consent('OFF'), OLD));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', {
        key: 'lunmeyo.luna.syncEvent', newValue: JSON.stringify({ type: 'list', from: 'other', t: 1 }),
      }));
    });
    expect(await screen.findByText('luna.aiConsent.bar')).toBeTruthy();
    stop();
  });

  it('is forgotten on sign-out', () => {
    act(() => useLunaStore.setState({ aiConsent: consent('ACTIVE') }));
    act(() => useLunaStore.getState().resetSession());
    expect(useLunaStore.getState().aiConsent).toBeNull();
  });
});

describe('The chat is switched off on the server', () => {
  const off = (messages) => ({ ...session(consent('ACTIVE'), messages), chatEnabled: false });

  it('the history stays, writing is closed, nothing is asked', async () => {
    await openPanel(off(OLD));
    expect(screen.getByText('old message')).toBeTruthy();
    expect(screen.getByText('luna.chatOff')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'luna.recordVoice' })).toBeNull();
    nothingSent();
  });

  it('comes before the consent and hides the prompts', async () => {
    await openPanel({ ...session(consent('OFF')), chatEnabled: false });
    expect(screen.getByText('luna.chatOff')).toBeTruthy();
    expect(screen.queryByText('luna.prompts.site')).toBeNull();
    noButton('accept');
    noButton('barAction');
  });

  it('switched off while writing: the message is kept and there again when the chat is back', async () => {
    await openPanel(session(consent('ACTIVE'), OLD));
    lunaApi.sendMessage.mockRejectedValueOnce(refusal('LUNA_CHAT_DISABLED', 503));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'new question' } });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
    expect(await screen.findByText('luna.chatOff')).toBeTruthy();
    expect(screen.queryByText('new question')).toBeNull();
    expect(screen.queryByRole('button', { name: 'luna.retry' })).toBeNull();
    await act(() => useLunaStore.getState().load());
    expect((await screen.findByRole('textbox')).value).toBe('new question');
    expect(lunaApi.sendMessage).toHaveBeenCalledTimes(1);
  });
});

describe('Consent of the chat in the privacy settings', () => {
  it('shows, withdraws after a question, and gives again only with the full text', async () => {
    lunaApi.getAiConsent.mockResolvedValue(consent('ACTIVE'));
    lunaApi.revokeAiConsent.mockResolvedValue(consent('OFF'));
    lunaApi.grantAiConsent.mockResolvedValue(consent('ACTIVE'));
    renderPlain(<LunaChatConsentSettings />);
    expect(await screen.findByText('luna.aiConsent.on')).toBeTruthy();
    fireEvent.click(button('revoke'));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog.textContent).toContain('luna.aiConsent.revokeStays');
    expect(lunaApi.revokeAiConsent).not.toHaveBeenCalled();
    fireEvent.click(dialog.querySelector('.lunaConsentSettings__confirm'));
    expect(await screen.findByText('luna.aiConsent.off')).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();

    fireEvent.click(button('read'));
    expect(screen.getByText('luna.aiConsent.sentMessages')).toBeTruthy();
    expect(lunaApi.grantAiConsent).not.toHaveBeenCalled();
    fireEvent.click(button('accept'));
    expect(await screen.findByText('luna.aiConsent.on')).toBeTruthy();
  });

  it('keeps the consent when withdrawing fails, and says so', async () => {
    lunaApi.getAiConsent.mockResolvedValue(consent('ACTIVE'));
    lunaApi.revokeAiConsent.mockRejectedValue({ message: 'Network Error' });
    renderPlain(<LunaChatConsentSettings />);
    await screen.findByText('luna.aiConsent.on');
    fireEvent.click(button('revoke'));
    fireEvent.click(document.querySelector('.lunaConsentSettings__confirm'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('luna.aiConsent.on')).toBeTruthy();
  });

  it('is hidden with an older server and without an AI provider', async () => {
    lunaApi.getAiConsent.mockRejectedValue({ response: { status: 404, data: {} } });
    const { container, unmount } = renderPlain(<LunaChatConsentSettings />);
    await act(async () => {});
    expect(container.innerHTML).toBe('');
    unmount();
    lunaApi.getAiConsent.mockResolvedValue(consent('OFF', { required: false }));
    const demo = renderPlain(<LunaChatConsentSettings />);
    await waitFor(() => expect(useLunaStore.getState().aiConsent).toBeTruthy());
    expect(demo.container.innerHTML).toBe('');
  });
});
