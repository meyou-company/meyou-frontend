import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const adminApi = vi.hoisted(() => ({ actOnContentReport: vi.fn() }));
const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
const t = vi.hoisted(() => (key, values) => (values?.date ? `${key}:${values.date}` : key));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t, i18n: { language: 'en' } }) }));
vi.mock('sonner', () => ({ toast: toastMock }));
vi.mock('../../services/adminApi', () => ({ adminApi }));

import AdminContentActions from './AdminContentActions';

const report = (over = {}) => ({
  id: 'r1',
  status: 'PENDING',
  conflictOfInterest: false,
  actions: ['HIDE', 'DELETE', 'DISMISS'],
  deleteBlocked: null,
  content: { state: 'ACTIVE', moderation: { state: 'VISIBLE', hiddenUntil: null } },
  ...over,
});

const renderIt = (r = report(), props = {}) =>
  render(
    <MemoryRouter>
      <AdminContentActions kind="messages" report={r} {...props} />
    </MemoryRouter>
  );

const typeReason = (text) =>
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });

const apiError = (code) => Object.assign(new Error(code), { response: { data: { code } } });

describe('AdminContentActions', () => {
  beforeEach(() => vi.clearAllMocks());

  it('offers only what the server allows, shows the state', () => {
    renderIt();
    expect(screen.getByTestId('moderation-state').textContent).toBe(
      'admin.contentActions.state.VISIBLE'
    );
    expect(screen.getByText('admin.contentActions.action.HIDE')).toBeTruthy();
    expect(screen.getByText('admin.contentActions.action.DELETE')).toBeTruthy();
    expect(screen.getByText('admin.contentActions.action.DISMISS')).toBeTruthy();
    expect(screen.queryByText('admin.contentActions.action.RESTORE')).toBeNull();
  });

  it('hide: confirmation, period choice, reason required; then the updated report goes up', async () => {
    const updated = report({ status: 'REVIEWED', actions: ['RESTORE', 'DELETE'] });
    adminApi.actOnContentReport.mockResolvedValue(updated);
    const onUpdated = vi.fn();
    renderIt(report(), { onUpdated });
    fireEvent.click(screen.getByText('admin.contentActions.action.HIDE'));
    expect(screen.getByText('admin.contentActions.confirm.HIDE')).toBeTruthy();
    const submit = screen.getByText('admin.contentActions.submit.HIDE');
    expect(submit.disabled).toBe(true);
    typeReason('   short  ');
    expect(submit.disabled).toBe(true);
    // Periods 1/3/7/30 days and «until restored».
    const select = screen.getByRole('combobox');
    expect([...select.options].map((o) => o.value)).toEqual(['1', '3', '7', '30', '']);
    fireEvent.change(select, { target: { value: '7' } });
    typeReason('  threat against a member  ');
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(updated));
    expect(adminApi.actOnContentReport).toHaveBeenCalledWith('messages', 'r1', {
      action: 'HIDE',
      reason: 'threat against a member',
      hideDays: 7,
    });
    expect(toastMock.success).toHaveBeenCalledWith('admin.contentActions.done.HIDE');
  });

  it('hidden content: state with the date, restore offered', () => {
    renderIt(
      report({
        actions: ['RESTORE', 'DELETE'],
        content: { moderation: { state: 'HIDDEN', hiddenUntil: '2027-01-02T10:00:00Z' } },
      })
    );
    expect(screen.getByTestId('moderation-state').textContent).toMatch(
      /^admin\.contentActions\.state\.hiddenUntil:/
    );
    expect(screen.getByText('admin.contentActions.action.RESTORE')).toBeTruthy();
  });

  it('delete warns that it cannot be undone; cancel sends nothing', () => {
    renderIt();
    fireEvent.click(screen.getByText('admin.contentActions.action.DELETE'));
    expect(screen.getByRole('alert').textContent).toBe('admin.contentActions.explain.DELETE');
    expect(screen.queryByRole('combobox')).toBeNull();
    fireEvent.click(screen.getByText('common.cancel'));
    expect(adminApi.actOnContentReport).not.toHaveBeenCalled();
    expect(screen.getByText('admin.contentActions.action.DELETE')).toBeTruthy();
  });

  it('delete not offered while the evidence is not saved: says why', () => {
    renderIt(report({ actions: ['HIDE', 'DISMISS'], deleteBlocked: 'EVIDENCE_NOT_READY' }));
    expect(screen.queryByText('admin.contentActions.action.DELETE')).toBeNull();
    expect(screen.getByTestId('delete-blocked').textContent).toBe(
      'admin.contentActions.deleteBlocked.EVIDENCE_NOT_READY'
    );
  });

  it('dismiss sends no period', async () => {
    adminApi.actOnContentReport.mockResolvedValue(report({ status: 'DISMISSED' }));
    renderIt();
    fireEvent.click(screen.getByText('admin.contentActions.action.DISMISS'));
    typeReason('no rule was broken');
    fireEvent.click(screen.getByText('admin.contentActions.submit.DISMISS'));
    await waitFor(() =>
      expect(adminApi.actOnContentReport).toHaveBeenCalledWith('messages', 'r1', {
        action: 'DISMISS',
        reason: 'no rule was broken',
      })
    );
  });

  it('a changed report (409) asks for a reload; 2FA missing shows the way to settings', async () => {
    const onStale = vi.fn();
    adminApi.actOnContentReport.mockRejectedValueOnce(apiError('CONTENT_ACTION_CONFLICT'));
    renderIt(report(), { onStale });
    fireEvent.click(screen.getByText('admin.contentActions.action.HIDE'));
    typeReason('threat against a member');
    fireEvent.click(screen.getByText('admin.contentActions.submit.HIDE'));
    await waitFor(() => expect(onStale).toHaveBeenCalled());
    expect(toastMock.error).toHaveBeenCalled();

    adminApi.actOnContentReport.mockRejectedValueOnce(apiError('CONTENT_ACTION_MFA_REQUIRED'));
    fireEvent.click(screen.getByText('admin.contentActions.submit.HIDE'));
    await screen.findByTestId('content-actions-mfa');
  });

  it('conflict of interest: no actions and no «nothing to do» line', () => {
    renderIt(report({ actions: [], conflictOfInterest: true }));
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryByText('admin.contentActions.none')).toBeNull();
  });
});
