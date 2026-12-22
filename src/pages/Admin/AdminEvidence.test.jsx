import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const adminApi = vi.hoisted(() => ({
  getEvidence: vi.fn(),
  openEvidenceMedia: vi.fn(),
  setEvidenceHold: vi.fn(),
}));
const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
const t = vi.hoisted(() => (key) => key);
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t, i18n: { language: 'en' } }) }));
vi.mock('sonner', () => ({ toast: toastMock }));
vi.mock('../../services/adminApi', () => ({ adminApi }));

import AdminEvidence from './AdminEvidence';

const summary = {
  id: 'ev1',
  status: 'PARTIAL',
  capturedAt: '2026-12-22T10:00:00Z',
  retainUntil: '2027-12-22T10:00:00Z',
  holdUntil: null,
  failureCode: null,
  media: [
    { kind: 'IMAGE', status: 'COPIED' },
    { kind: 'VIDEO', status: 'UNAVAILABLE' },
  ],
};

const full = {
  ...summary,
  keptUntil: '2027-12-22T10:00:00Z',
  text: 'the reported text',
  textState: 'KEPT',
  media: [
    {
      id: 'm1',
      kind: 'IMAGE',
      status: 'COPIED',
      viewable: true,
      reason: null,
      size: 2000,
      preview: { url: 'https://api.test/api/moderation-evidence/media/m1?t=x', expiresAt: '' },
    },
    { id: 'm2', kind: 'VIDEO', status: 'COPIED', viewable: true, reason: null, preview: null },
    { id: 'm3', kind: 'AUDIO', status: 'UNAVAILABLE', viewable: false, reason: 'ORIGINAL_GONE', preview: null },
    { id: 'm4', kind: 'FILE', status: 'COPIED', viewable: false, reason: 'DOCUMENT', mimeType: 'application/pdf', size: 4096, preview: null },
  ],
};

const renderIt = (props = {}) =>
  render(
    <MemoryRouter>
      <AdminEvidence summary={summary} {...props} />
    </MemoryRouter>,
  );

describe('AdminEvidence', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows status, dates and file statuses without loading the content', () => {
    renderIt();
    expect(screen.getByTestId('evidence-status').textContent).toBe('admin.evidence.status.PARTIAL');
    expect(screen.getByText('admin.evidence.statusHint.PARTIAL')).toBeTruthy();
    expect(screen.getByText('admin.evidence.keptUntil')).toBeTruthy();
    expect(screen.getByText('admin.evidence.logged')).toBeTruthy();
    expect(adminApi.getEvidence).not.toHaveBeenCalled();
    expect(screen.queryByText('the reported text')).toBeNull();
  });

  it('opens on demand: text, blurred photo, play for video, reasons for unavailable files; no download', async () => {
    adminApi.getEvidence.mockResolvedValue(full);
    adminApi.openEvidenceMedia.mockResolvedValue({ url: 'https://api.test/api/moderation-evidence/media/m1?t=y' });
    const { container } = renderIt();
    fireEvent.click(screen.getByText('admin.evidence.open'));
    await screen.findByText('the reported text');
    const img = container.querySelector('img');
    expect(img.className).toContain('is-blurred');
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(screen.getByText('admin.evidence.reason.ORIGINAL_GONE')).toBeTruthy();
    expect(screen.getByText('admin.evidence.reason.DOCUMENT')).toBeTruthy();
    expect(container.querySelector('video')).toBeNull();
    expect(container.querySelector('a[download]')).toBeNull();

    fireEvent.click(screen.getByText('admin.evidence.show'));
    await waitFor(() => expect(container.querySelector('img').className).not.toContain('is-blurred'));
    expect(adminApi.openEvidenceMedia).toHaveBeenCalledWith('ev1', 'm1');

    adminApi.openEvidenceMedia.mockResolvedValue({ url: 'https://api.test/api/moderation-evidence/media/m2?t=z' });
    fireEvent.click(screen.getByText('admin.evidence.play'));
    await waitFor(() => expect(container.querySelector('video')).not.toBeNull());
    expect(container.querySelector('video').getAttribute('controlslist')).toContain('nodownload');
  });

  it('an expired link offers to open again', async () => {
    adminApi.getEvidence.mockResolvedValue(full);
    const { container } = renderIt();
    fireEvent.click(screen.getByText('admin.evidence.open'));
    await screen.findByText('the reported text');
    fireEvent.error(container.querySelector('img'));
    expect(await screen.findByText('admin.evidence.linkExpired')).toBeTruthy();
    expect(screen.getByText('admin.evidence.reload')).toBeTruthy();
  });

  it('without 2FA shows the 2FA notice, not the content', async () => {
    adminApi.getEvidence.mockRejectedValue({ response: { data: { code: 'EVIDENCE_MFA_REQUIRED' } } });
    renderIt();
    fireEvent.click(screen.getByText('admin.evidence.open'));
    expect(await screen.findByTestId('evidence-mfa')).toBeTruthy();
    expect(toastMock.error).not.toHaveBeenCalled();
  });

  it('conflict of interest: no open button', () => {
    renderIt({ conflictOfInterest: true });
    expect(screen.queryByText('admin.evidence.open')).toBeNull();
  });

  it('extension needs a reason of 10+ characters', async () => {
    adminApi.getEvidence.mockResolvedValue(full);
    adminApi.setEvidenceHold.mockResolvedValue({ id: 'ev1', holdUntil: '2027-03-22T10:00:00Z', capped: false });
    renderIt();
    fireEvent.click(screen.getByText('admin.evidence.open'));
    await screen.findByText('the reported text');
    const save = screen.getByText('admin.evidence.hold.save');
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText('admin.evidence.hold.reasonHint'), {
      target: { value: 'police request 2026/77' },
    });
    fireEvent.click(save);
    await waitFor(() =>
      expect(adminApi.setEvidenceHold).toHaveBeenCalledWith('ev1', { days: 90, reason: 'police request 2026/77' }),
    );
  });

  it('no evidence kept: says so', () => {
    render(
      <MemoryRouter>
        <AdminEvidence summary={null} />
      </MemoryRouter>,
    );
    expect(screen.getByText('admin.evidence.none')).toBeTruthy();
  });
});
