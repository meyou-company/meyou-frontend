import { readFileSync } from 'node:fs';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LunaPanel from './LunaWidgetPanel';
import { lunaApi } from '../../services/lunaApi';
import { useAuthStore } from '../../zustand/useAuthStore';
import { useLunaStore } from '../../zustand/useLunaStore';

vi.mock('react-i18next', async (original) => ({
  ...(await original()),
  useTranslation: () => ({ t: (key) => key, i18n: { language: 'en' } }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));
vi.mock('../EmojiPicker/EmojiPickerButton', () => ({ default: () => null }));
vi.mock('../../services/lunaApi', () => ({ lunaApi: { getSession: vi.fn(), reportAnswer: vi.fn() } }));
vi.mock('../../services/lunaAssistantApi', () => ({
  lunaAssistantApi: { getState: vi.fn(async () => ({ available: false, status: 'OFF', consent: null })) },
}));

const session = (features) => ({
  appearance: 'MOON', demo: false, quota: null, conversations: [{ id: 'c1' }], conversation: { id: 'c1' }, features,
  messages: [
    { id: 'q1', role: 'user', text: 'private question' },
    { id: 'a1', role: 'assistant', text: 'bad answer' },
    { id: 'a2', role: 'assistant', text: 'good answer' },
  ],
});
const openPanel = async (features = { reportAnswer: true }) => {
  lunaApi.getSession.mockResolvedValue(session(features));
  render(<LunaPanel onClose={() => {}} />, { wrapper: MemoryRouter });
  await act(() => useLunaStore.getState().open());
  await waitFor(() => expect(useLunaStore.getState().loading).toBe(false));
};
const reportButtons = () => screen.queryAllByRole('button', { name: 'luna.reportAria' });

beforeEach(() => {
  vi.resetAllMocks();
  window.matchMedia = vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  act(() => {
    useLunaStore.getState().resetSession();
    useAuthStore.setState({ user: { id: 'user-a' } });
  });
});

describe('Report of an answer of Luna', () => {
  it('only answers can be reported; says what the moderators get; sends this answer only', async () => {
    await openPanel();
    expect(reportButtons()).toHaveLength(2);
    fireEvent.click(reportButtons()[0]);
    const dialog = screen.getByRole('dialog', { name: 'posts.report.titleLuna' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(screen.getByText('posts.report.privacyLuna')).toBeTruthy();
    expect(lunaApi.reportAnswer).not.toHaveBeenCalled();
    lunaApi.reportAnswer.mockResolvedValue({ id: 'r1' });
    fireEvent.click(screen.getByRole('radio', { name: 'posts.report.reasons.SELF_HARM' }));
    fireEvent.click(screen.getByRole('button', { name: 'posts.report.submit' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'posts.report.titleLuna' })).toBeNull());
    expect(lunaApi.reportAnswer).toHaveBeenCalledExactlyOnceWith('a1', { reason: 'SELF_HARM', details: '' });
    expect(document.activeElement).toBe(reportButtons()[0]);
  });

  it('an error stays in the form', async () => {
    await openPanel();
    fireEvent.click(reportButtons()[1]);
    lunaApi.reportAnswer.mockRejectedValue({ response: { status: 409, data: { code: 'DUPLICATE_REPORT' } } });
    fireEvent.click(screen.getByRole('radio', { name: 'posts.report.reasons.SPAM' }));
    fireEvent.click(screen.getByRole('button', { name: 'posts.report.submit' }));
    expect((await screen.findByRole('alert')).textContent).toBe('posts.report.errors.duplicate');
  });

  it('an older server cannot take reports: no button', async () => {
    await openPanel({ streaming: false });
    expect(screen.getByText('bad answer')).toBeTruthy();
    expect(reportButtons()).toHaveLength(0);
  });

  it('the note about mistakes is always there and is not a dialog', async () => {
    await openPanel();
    expect(screen.getByText('luna.mistakesNote')).toBeTruthy();
  });

  it('signing out closes the form', async () => {
    await openPanel();
    fireEvent.click(reportButtons()[0]);
    act(() => useLunaStore.getState().resetSession());
    expect(screen.queryByRole('dialog', { name: 'posts.report.titleLuna' })).toBeNull();
  });
});

it('the form lies above the panel of Luna', () => {
  const zIndex = (file, selector) => {
    const scss = readFileSync(`src/components/${file}`, 'utf8');
    return Number(scss.match(new RegExp(`\\n\\${selector} \\{[^}]*?z-index: (\\d+)`))[1]);
  };
  expect(zIndex('PostFeed/ReportContentModal.scss', '.reportContentOverlay--luna')).toBeGreaterThan(zIndex('Luna/LunaWidget.scss', '.lunaOverlay'));
});
