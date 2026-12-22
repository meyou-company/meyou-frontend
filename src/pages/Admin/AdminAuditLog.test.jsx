import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const adminApi = vi.hoisted(() => ({
  listAuditLog: vi.fn(),
  getAuditIntegrity: vi.fn(),
}));
const t = vi.hoisted(() => (key, opts) => {
  if (!opts) return key;
  const extra = Object.entries(opts)
    .filter(([k]) => k !== 'defaultValue')
    .map(([k, v]) => `${k}=${v}`);
  return extra.length ? `${key} ${extra.join(' ')}` : key;
});
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t, i18n: { language: 'en' } }),
}));
vi.mock('../../services/adminApi', () => ({ adminApi }));

import AdminAuditLogPage from './AdminAuditLogPage';

const row = (over = {}) => ({
  id: 'a1',
  seq: '1',
  createdAt: '2026-12-22T10:00:00.000Z',
  actorId: 'u1',
  actor: { id: 'u1', username: 'olena', firstName: 'Olena', lastName: null },
  actorRole: 'ADMIN',
  action: 'REPORT_STATUS_CHANGED',
  targetType: 'USER_REPORT',
  targetId: '11111111-1111-4111-8111-111111111111',
  reason: null,
  result: 'SUCCESS',
  changes: { from: 'OPEN', to: 'REVIEWED' },
  ...over,
});

describe('AdminAuditLogPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows who, what, the object and the change; has no edit or delete controls', async () => {
    adminApi.listAuditLog.mockResolvedValue({
      items: [
        row(),
        row({
          id: 'a2',
          action: 'ACTION_DENIED',
          result: 'DENIED',
          changes: { denied: 'SUBJECT', attempted: 'REPORT_STATUS_CHANGED' },
          reason: null,
        }),
        row({
          id: 'a3',
          action: 'USER_SUSPENDED',
          targetType: 'USER',
          reason: 'repeated spam',
          changes: { from: 'ACTIVE', to: 'SUSPENDED', until: '2026-12-25T10:00:00.000Z' },
        }),
      ],
      page: 1,
      limit: 30,
      total: 3,
      enabled: true,
    });
    render(<AdminAuditLogPage />);
    const first = await screen.findByTestId('admin-audit-row-a1');
    expect(first.textContent).toContain('@olena');
    expect(first.textContent).toContain('admin.audit.actions.REPORT_STATUS_CHANGED');
    expect(first.textContent).toContain('admin.audit.targets.USER_REPORT');
    expect(first.textContent).toContain('OPEN → REVIEWED');

    const denied = screen.getByTestId('admin-audit-row-a2');
    expect(denied.textContent).toContain('admin.audit.resultDenied');
    expect(denied.textContent).toContain('admin.audit.denied.SUBJECT');

    const suspended = screen.getByTestId('admin-audit-row-a3');
    expect(suspended.textContent).toContain('repeated spam');
    expect(suspended.textContent).toContain('admin.audit.until');

    // The filter names past actions ("… DELETED"); controls are what must not exist.
    expect(screen.queryByText(/delete|edit/i, { ignore: 'option' })).toBeNull();
    expect(screen.queryByTestId('admin-audit-disabled')).toBeNull();
  });

  it('filters by action and goes back to page 1', async () => {
    adminApi.listAuditLog.mockResolvedValue({ items: [], page: 1, limit: 30, total: 0, enabled: true });
    render(<AdminAuditLogPage />);
    await screen.findByText('admin.audit.empty');
    fireEvent.change(screen.getByLabelText('admin.audit.filterAction'), {
      target: { value: 'MUSIC_BLOCKED' },
    });
    await waitFor(() =>
      expect(adminApi.listAuditLog).toHaveBeenLastCalledWith(
        expect.objectContaining({ action: 'MUSIC_BLOCKED', page: 1, limit: 30 }),
      ),
    );
  });

  it('says when the log is off on the server', async () => {
    adminApi.listAuditLog.mockResolvedValue({ items: [], page: 1, limit: 30, total: 0, enabled: false });
    render(<AdminAuditLogPage />);
    expect(await screen.findByTestId('admin-audit-disabled')).toBeTruthy();
  });

  it('shows the integrity result, including a broken chain', async () => {
    adminApi.listAuditLog.mockResolvedValue({ items: [], page: 1, limit: 30, total: 0, enabled: true });
    adminApi.getAuditIntegrity.mockResolvedValueOnce({ ok: true, checked: 12 });
    render(<AdminAuditLogPage />);
    fireEvent.click(await screen.findByTestId('admin-audit-integrity'));
    expect((await screen.findByTestId('admin-audit-integrity-result')).textContent).toBe(
      'admin.audit.integrityOk count=12',
    );
    adminApi.getAuditIntegrity.mockResolvedValueOnce({
      ok: false,
      problem: 'HASH_MISMATCH',
      atSeq: '7',
    });
    fireEvent.click(screen.getByTestId('admin-audit-integrity'));
    await waitFor(() =>
      expect(screen.getByTestId('admin-audit-integrity-result').textContent).toBe(
        'admin.audit.integrityBroken seq=7',
      ),
    );
  });

  it('keeps the rows on a failed reload', async () => {
    adminApi.listAuditLog
      .mockResolvedValueOnce({ items: [row()], page: 1, limit: 30, total: 1, enabled: true })
      .mockRejectedValueOnce(new Error('network'));
    render(<AdminAuditLogPage />);
    await screen.findByTestId('admin-audit-row-a1');
    fireEvent.change(screen.getByLabelText('admin.audit.filterTarget'), {
      target: { value: 'USER' },
    });
    await waitFor(() => expect(adminApi.listAuditLog).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('admin-audit-row-a1')).toBeTruthy();
  });
});
