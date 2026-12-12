import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const navigate = vi.hoisted(() => vi.fn());
const clearSession = vi.hoisted(() => vi.fn());
const resetNotifications = vi.hoisted(() => vi.fn());
const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
const modalProps = vi.hoisted(() => ({ current: null }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key, opts) => (opts ? `${key} ${JSON.stringify(opts)}` : key),
    i18n: { language: 'en' },
  }),
}));
vi.mock('sonner', () => ({ toast: toastMock }));
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigate,
}));
vi.mock('../../zustand/useAuthStore', () => ({
  useAuthStore: (selector) => selector({ clearSession, logout: vi.fn() }),
}));
vi.mock('../../zustand/useNotificationsStore', () => ({
  useNotificationsStore: { getState: () => ({ reset: resetNotifications }) },
}));
vi.mock('../../services/auth', () => ({ authApi: { logoutAll: vi.fn() } }));
vi.mock('../../components/Settings/ActiveSessionsPanel', () => ({ default: () => null }));
vi.mock('../../components/Settings/SecurityEventLogPanel', () => ({ default: () => null }));
vi.mock('../../components/Settings/SettingsPageShell', () => ({
  default: ({ children }) => <div className="settings-page">{children}</div>,
}));
vi.mock('../../components/Settings/AccountLifecycleModal', () => ({
  default: (props) => {
    modalProps.current = props;
    return props.isOpen ? <div role="alertdialog">{props.operation}</div> : null;
  },
}));

import SecuritySettingsPage from './SecuritySettingsPage';

const P = 'settings.security.accountManagement';

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="search">{location.search}</span>;
}

function renderPage(entry = '/settings/security') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route
          path="/settings/security"
          element={
            <>
              <SecuritySettingsPage />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  modalProps.current = null;
});

describe('SecuritySettingsPage — account management', () => {
  it('replaces the old irreversible "danger zone" with deactivation and deletion', () => {
    renderPage();
    expect(screen.getByText(`${P}.title`)).toBeTruthy();
    expect(screen.getByRole('button', { name: new RegExp(`${P}.deactivate.title`) })).toBeTruthy();
    expect(screen.getByRole('button', { name: new RegExp(`${P}.deletion.title`) })).toBeTruthy();
    expect(screen.queryByText(/dangerZone/)).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it.each([
    ['deactivate.title', 'DEACTIVATE'],
    ['deletion.title', 'REQUEST_DELETION'],
  ])('%s opens the matching confirmation dialog', (label, operation) => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`${P}.${label}`) }));
    expect(screen.getByRole('alertdialog').textContent).toBe(operation);
  });

  it('after a confirmed deactivation: local session cleared, success shown, sent to sign in', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`${P}.deactivate.title`) }));
    modalProps.current.onCompleted('DEACTIVATE', { lifecycleState: 'DEACTIVATED' });
    expect(clearSession).toHaveBeenCalledTimes(1);
    expect(resetNotifications).toHaveBeenCalledTimes(1);
    expect(toastMock.success).toHaveBeenCalledWith(`${P}.deactivate.success`, expect.any(Object));
    expect(navigate).toHaveBeenCalledWith('/auth/login', { replace: true });
  });

  it('after a confirmed deletion request: the final date is shown', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`${P}.deletion.title`) }));
    modalProps.current.onCompleted('REQUEST_DELETION', {
      lifecycleState: 'PENDING_DELETION',
      scheduledDeletionAt: '2027-01-05T10:00:00.000Z',
    });
    expect(clearSession).toHaveBeenCalledTimes(1);
    expect(toastMock.success.mock.calls[0][0]).toMatch(new RegExp(`^${P}.deletion.success .*2027`));
    expect(navigate).toHaveBeenCalledWith('/auth/login', { replace: true });
  });

  it('closing the dialog keeps the session', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`${P}.deletion.title`) }));
    modalProps.current.onClose();
    expect(clearSession).not.toHaveBeenCalled();
    expect(toastMock.success).not.toHaveBeenCalled();
  });

  it('?manage=delete (from the public deletion page) opens the deletion dialog and drops the param', async () => {
    renderPage('/settings/security?manage=delete');
    expect((await screen.findByRole('alertdialog')).textContent).toBe('REQUEST_DELETION');
    expect(screen.getByTestId('search').textContent).toBe('');
  });

  it('an unknown ?manage value opens nothing', () => {
    renderPage('/settings/security?manage=wipe');
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});
