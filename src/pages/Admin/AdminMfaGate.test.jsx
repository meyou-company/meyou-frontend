import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getTotpStatus = vi.hoisted(() => vi.fn());
const logout = vi.hoisted(() => vi.fn());
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key) => key, i18n: { language: 'en' } }),
}));
vi.mock('../../services/auth', () => ({ authApi: { getTotpStatus } }));
vi.mock('../../zustand/useAuthStore', () => ({
  useAuthStore: (select) => select({ logout }),
}));

import AdminMfaGate from './AdminMfaGate';

function Where() {
  const { pathname, state } = useLocation();
  return <p>{`${pathname} ${state?.redirectTo ?? ''}`.trim()}</p>;
}

const open = () =>
  render(
    <MemoryRouter initialEntries={['/admin']}>
      <Routes>
        <Route
          path="/admin"
          element={
            <AdminMfaGate>
              <p>panel</p>
            </AdminMfaGate>
          }
        />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  logout.mockResolvedValue(undefined);
});
afterEach(cleanup);

describe('AdminMfaGate', () => {
  it('without 2FA: explains and leads to the settings, the panel is not rendered', async () => {
    getTotpStatus.mockResolvedValue({ enabled: false, privilegedAccess: 'MFA_SETUP_REQUIRED' });
    open();
    await screen.findByText('errors.PRIVILEGED_MFA_SETUP_REQUIRED');
    expect(screen.queryByText('panel')).toBeNull();
    fireEvent.click(screen.getByText('admin.mfa.setup'));
    expect(screen.getByText('/settings/security/two-factor')).toBeTruthy();
    expect(logout).not.toHaveBeenCalled();
  });

  it('session older than 2FA: signs out and returns to the panel after sign-in', async () => {
    getTotpStatus.mockResolvedValue({ enabled: true, privilegedAccess: 'MFA_SIGN_IN_REQUIRED' });
    logout.mockRejectedValue(new Error('offline'));
    open();
    fireEvent.click(await screen.findByText('admin.mfa.signIn'));
    await screen.findByText('/auth/login /admin');
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['access granted', () => Promise.resolve({ privilegedAccess: 'GRANTED' })],
    ['an API without the field', () => Promise.resolve({ enabled: false })],
    ['status unavailable', () => Promise.reject(new Error('500'))],
  ])('%s: the panel opens', async (_name, answer) => {
    getTotpStatus.mockImplementation(answer);
    open();
    await waitFor(() => expect(screen.getByText('panel')).toBeTruthy());
  });
});
