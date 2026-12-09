import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const navigate = vi.hoisted(() => vi.fn());
const authState = vi.hoisted(() => ({ isAuthed: false }));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: { language: 'en' } }) }));
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navigate,
}));
vi.mock('../layout', () => ({ default: ({ children }) => <main>{children}</main> }));
vi.mock('../LegalDocumentView', () => ({ default: () => <p>document</p> }));
vi.mock('../../../i18n/legal', () => ({
  getLegalUi: () => ({ deleteAccountAction: 'Delete my account' }),
}));
vi.mock('../../../zustand/useAuthStore', () => ({
  useAuthStore: (selector) => selector(authState),
}));

import LegalDeleteAccountPage from './page';

function renderPage() {
  return render(
    <MemoryRouter>
      <LegalDeleteAccountPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  authState.isAuthed = false;
});

describe('public account deletion page', () => {
  it('guest: only the document, no action', () => {
    renderPage();
    expect(screen.getByText('document')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('signed in: leads to the confirmed deletion flow in settings (no immediate delete request)', () => {
    authState.isAuthed = true;
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    expect(navigate).toHaveBeenCalledWith('/settings/security?manage=delete');
  });
});
