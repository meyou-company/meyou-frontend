import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('react-i18next', async (original) => ({
  ...(await original()),
  useTranslation: () => ({ t: (key) => key, i18n: { language: 'uk' } }),
}));
vi.mock('../../../components/Prelaunch/PrelaunchShell', () => ({ default: ({ children }) => children }));
vi.mock('../../../components/Prelaunch/PrelaunchLogo', () => ({ default: () => null }));
vi.mock('../../../components/Prelaunch/TelegramBlock', () => ({ default: () => null }));
vi.mock('../../../services/prelaunchApi', () => ({
  prelaunchApi: { status: vi.fn(), confirmEarlyAccess: vi.fn(), getRequest: vi.fn() },
}));

import { prelaunchApi } from '../../../services/prelaunchApi';
import EarlyAccessConfirmPage from './EarlyAccessConfirmPage';
import EarlyAccessManagePage from './EarlyAccessManagePage';

const open = (Page, hash = '') =>
  render(
    <MemoryRouter initialEntries={[`/auth/early-access${hash}`]}>
      <Page />
    </MemoryRouter>,
  );
const linkInvalid = { response: { status: 400, data: { code: 'EARLY_ACCESS_LINK_INVALID' } } };

describe('links of the early-access letter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prelaunchApi.status.mockResolvedValue({ telegramUrl: null });
  });

  it('confirm: a reload after success (no token) does not call the link invalid', async () => {
    prelaunchApi.confirmEarlyAccess.mockResolvedValue({ confirmed: true });
    open(EarlyAccessConfirmPage, '#token=abc');
    expect(await screen.findByText('prelaunch.confirm.doneTitle')).toBeTruthy();
    expect(prelaunchApi.confirmEarlyAccess).toHaveBeenCalledWith('abc');

    cleanup();
    prelaunchApi.confirmEarlyAccess.mockClear();
    open(EarlyAccessConfirmPage);
    expect(await screen.findByText('prelaunch.confirm.missingText')).toBeTruthy();
    expect(screen.queryByText('prelaunch.confirm.invalidTitle')).toBeNull();
    expect(screen.queryByText('prelaunch.requestAccess')).toBeNull();
    expect(prelaunchApi.confirmEarlyAccess).not.toHaveBeenCalled();
  });

  it('confirm: a link the server rejects is still shown as invalid', async () => {
    prelaunchApi.confirmEarlyAccess.mockRejectedValue(linkInvalid);
    open(EarlyAccessConfirmPage, '#token=old');
    expect(await screen.findByText('prelaunch.confirm.invalidTitle')).toBeTruthy();
    expect(screen.getByText('prelaunch.requestAccess')).toBeTruthy();
  });

  it('manage: no token and a rejected token have different texts', async () => {
    open(EarlyAccessManagePage);
    expect(await screen.findByText('prelaunch.manage.missingText')).toBeTruthy();
    expect(prelaunchApi.getRequest).not.toHaveBeenCalled();

    cleanup();
    prelaunchApi.getRequest.mockRejectedValue(linkInvalid);
    open(EarlyAccessManagePage, '#token=old');
    expect(await screen.findByText('prelaunch.confirm.invalidText')).toBeTruthy();
  });
});
