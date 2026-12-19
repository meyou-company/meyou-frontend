import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { lunaAssistantApi as api } from '../../services/lunaAssistantApi';
import { useAuthStore } from '../../zustand/useAuthStore';
import { useLunaAssistantStore } from '../../zustand/useLunaAssistantStore';
import LunaConsentSettings from './LunaConsentSettings';

vi.mock('../../services/lunaAssistantApi', () => ({
  lunaAssistantApi: { getState: vi.fn(), grant: vi.fn(), withdraw: vi.fn(), withdrawAll: vi.fn() },
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));
vi.mock('react-i18next', () => ({
  initReactI18next: { type: '3rdParty', init: () => {} },
  useTranslation: () => ({
    t: (key, options) => (options?.name ? `${key} ${options.name}` : key),
    i18n: { language: 'uk' },
  }),
}));

const state = (scopes, over = {}) => ({
  available: false,
  status: scopes.length ? 'ACTIVE' : 'OFF',
  consent: scopes.length ? { scopes, restrictedContent: false, grantedAt: '2026-12-19T10:00:00Z' } : null,
  ...over,
});
const lost = { message: 'Network Error' };
const row = (scope) => screen.queryByText(`lunaAssistant.scopes.${scope}`);
const withdrawButton = (scope) =>
  screen.getByRole('button', { name: `lunaAssistant.withdraw.confirm: lunaAssistant.scopes.${scope}` });
const confirm = () => fireEvent.click(screen.getByRole('button', { name: 'lunaAssistant.withdraw.confirm' }));

beforeEach(() => {
  vi.resetAllMocks();
  act(() => {
    useLunaAssistantStore.getState().reset();
    useAuthStore.setState({ user: { id: 'a' } });
  });
});

describe('Luna permissions in the privacy settings', () => {
  it('shows and withdraws one permission while the assistant is switched off', async () => {
    api.getState.mockResolvedValue(state(['POSTS', 'AUDIENCE']));
    api.withdraw.mockResolvedValue(state(['AUDIENCE']));
    render(<LunaConsentSettings />);
    expect(await screen.findByText('lunaAssistant.settings.off')).toBeTruthy();

    fireEvent.click(withdrawButton('POSTS'));
    expect(screen.getByRole('alertdialog').textContent).toContain('lunaAssistant.withdraw.scopeDeleted');
    expect(api.withdraw).not.toHaveBeenCalled();
    confirm();
    await waitFor(() => expect(row('POSTS')).toBeNull());
    expect(api.withdraw).toHaveBeenCalledWith('POSTS');
    expect(row('AUDIENCE')).toBeTruthy();
    // Looking at the permissions never switches the assistant on and never gives one.
    expect(useLunaAssistantStore.getState().mode).toBe('chat');
    expect(api.grant).not.toHaveBeenCalled();
  });

  it('withdraws everything and says that nothing is left', async () => {
    api.getState.mockResolvedValue(state(['POSTS'], { status: 'OUTDATED' }));
    api.withdrawAll.mockResolvedValue(state([]));
    render(<LunaConsentSettings />);
    fireEvent.click(await screen.findByText('lunaAssistant.permissions.withdrawAll'));
    confirm();
    expect(await screen.findByText('lunaAssistant.settings.none')).toBeTruthy();
    expect(api.withdrawAll).toHaveBeenCalledTimes(1);
  });

  it('stays out of the way without a permission, also with an old backend', async () => {
    api.getState.mockResolvedValue(state([]));
    const { container, unmount } = render(<LunaConsentSettings />);
    await waitFor(() => expect(useLunaAssistantStore.getState().assistant).toBeTruthy());
    expect(container.innerHTML).toBe('');
    unmount();
    act(() => useLunaAssistantStore.getState().reset());
    api.getState.mockRejectedValue({ response: { status: 404, data: {} } });
    const old = render(<LunaConsentSettings />);
    await waitFor(() => expect(useLunaAssistantStore.getState().assistant).toBeTruthy());
    expect(old.container.innerHTML).toBe('');
  });

  it('does not hide a failed load', async () => {
    api.getState.mockRejectedValueOnce(lost).mockResolvedValue(state(['POSTS']));
    render(<LunaConsentSettings />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    fireEvent.click(screen.getByText('luna.retry'));
    await waitFor(() => expect(row('POSTS')).toBeTruthy());
  });

  it('keeps the permission on an error, and believes the server after a lost answer', async () => {
    api.getState.mockResolvedValue(state(['POSTS', 'VIDEOS']));
    api.withdraw.mockRejectedValue({ response: { status: 429, data: { code: 'RATE_LIMITED' } } });
    render(<LunaConsentSettings />);
    await screen.findByText('lunaAssistant.settings.off');
    fireEvent.click(withdrawButton('POSTS'));
    confirm();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(row('POSTS')).toBeTruthy();

    api.withdraw.mockRejectedValue(lost);
    api.getState.mockResolvedValue(state(['VIDEOS']));
    fireEvent.click(withdrawButton('POSTS'));
    confirm();
    await waitFor(() => expect(row('POSTS')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('never shows the permissions of another account', async () => {
    api.getState.mockResolvedValue(state(['POSTS']));
    render(<LunaConsentSettings />);
    fireEvent.click(await screen.findByText('lunaAssistant.permissions.withdrawAll'));
    api.getState.mockResolvedValue(state(['AUDIENCE']));
    act(() => useAuthStore.setState({ user: { id: 'b' } }));
    expect(row('POSTS')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await waitFor(() => expect(row('AUDIENCE')).toBeTruthy());
  });
});
