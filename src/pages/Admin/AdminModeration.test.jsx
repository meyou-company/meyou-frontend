import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const adminApi = vi.hoisted(() => ({
  listUserReports: vi.fn(),
  getUserReport: vi.fn(),
  listContentReports: vi.fn(),
  getContentReport: vi.fn(),
  updateContentReportStatus: vi.fn(),
  actOnContentReport: vi.fn(),
  listMusicTracks: vi.fn(),
  moderateMusicTrack: vi.fn(),
  listUsers: vi.fn(),
  getUsersStats: vi.fn(),
}));
const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

// A stable `t`, like react-i18next (a new function per render would reload the lists).
const t = vi.hoisted(() => (key, opts) => (opts && opts.title ? `${key} ${opts.title}` : key));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t, i18n: { language: 'en' } }),
}));
vi.mock('sonner', () => ({ toast: toastMock }));
vi.mock('../../services/adminApi', () => ({ adminApi }));

import AdminReportsPage from './AdminReportsPage';
import AdminMusicModerationPage from './AdminMusicModerationPage';
import AdminUsersPage from './AdminUsersPage';

const user = (id, username) => ({ id, username, firstName: username, lastName: null });

const storyReport = {
  id: 'r-story',
  kind: 'STORY',
  reason: 'offensive',
  status: 'PENDING',
  createdAt: '2026-12-20T10:00:00Z',
  reporter: user('u1', 'olena'),
  author: user('u2', 'taras'),
  content: {
    id: 's1',
    state: 'EXPIRED',
    mediaType: 'IMAGE',
    mediaRemoved: true,
    text: 'story caption',
    visibility: 'FRIENDS',
    createdAt: '2026-12-19T10:00:00Z',
    expiresAt: '2026-12-20T10:00:00Z',
  },
};

const messageReport = {
  id: 'r-msg',
  kind: 'MESSAGE',
  reason: 'abusive',
  status: 'PENDING',
  createdAt: '2026-12-20T10:00:00Z',
  reporter: user('u1', 'olena'),
  author: null,
  content: { id: null, state: 'UNAVAILABLE' },
};

function renderReports(entry) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/admin/reports" element={<AdminReportsPage />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  adminApi.listUserReports.mockResolvedValue({ items: [], total: 0 });
});

describe('Admin reports: Stories and messages', () => {
  it('the Stories tab lists story reports with the content state, and the user tab is not loaded', async () => {
    adminApi.listContentReports.mockResolvedValue({
      items: [storyReport],
      total: 1,
      page: 1,
      limit: 20,
    });
    renderReports('/admin/reports?kind=stories&userId=u2');

    expect(await screen.findByText('story caption')).toBeTruthy();
    expect(screen.getByText('admin.contentReports.state.EXPIRED')).toBeTruthy();
    expect(adminApi.listContentReports).toHaveBeenCalledWith('stories', {
      status: 'PENDING',
      userId: 'u2',
      page: 1,
      limit: 20,
    });
    expect(adminApi.listUserReports).not.toHaveBeenCalled();
  });

  it('opens a story report, shows that the media is gone, and dismisses only after a second click', async () => {
    adminApi.listContentReports.mockResolvedValue({ items: [storyReport], total: 1 });
    adminApi.getContentReport.mockResolvedValue(storyReport);
    adminApi.updateContentReportStatus.mockResolvedValue({ ...storyReport, status: 'DISMISSED' });
    renderReports('/admin/reports?kind=stories');

    fireEvent.click(await screen.findByText('story caption'));
    const dialog = await screen.findByRole('dialog');
    expect(adminApi.getContentReport).toHaveBeenCalledWith('stories', 'r-story');
    expect(within(dialog).getByText(/admin\.contentReports\.mediaRemoved/)).toBeTruthy();

    fireEvent.click(within(dialog).getByText('admin.contentReports.dismiss'));
    expect(adminApi.updateContentReportStatus).not.toHaveBeenCalled();
    expect(within(dialog).getByText('admin.contentReports.confirmDismiss')).toBeTruthy();

    fireEvent.click(within(dialog).getByText('admin.contentReports.dismiss'));
    await waitFor(() =>
      expect(adminApi.updateContentReportStatus).toHaveBeenCalledWith(
        'stories',
        'r-story',
        'DISMISSED'
      )
    );
  });

  it('STAGE-02 G API: actions with a reason replace the old dismiss; the list reloads after an action', async () => {
    const withActions = {
      ...storyReport,
      content: {
        ...storyReport.content,
        state: 'ACTIVE',
        moderation: { state: 'VISIBLE', hiddenUntil: null },
      },
      actions: ['HIDE', 'DELETE', 'DISMISS'],
      deleteBlocked: null,
    };
    const hidden = {
      ...withActions,
      status: 'REVIEWED',
      content: { ...withActions.content, moderation: { state: 'HIDDEN', hiddenUntil: null } },
      actions: ['RESTORE', 'DELETE'],
    };
    adminApi.listContentReports.mockResolvedValue({ items: [withActions], total: 1 });
    adminApi.getContentReport.mockResolvedValue(withActions);
    adminApi.actOnContentReport.mockResolvedValue(hidden);
    renderReports('/admin/reports?kind=stories');

    fireEvent.click(await screen.findByText('story caption'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByText('admin.contentReports.dismiss')).toBeNull();
    fireEvent.click(within(dialog).getByText('admin.contentActions.action.HIDE'));
    fireEvent.change(within(dialog).getByRole('textbox'), {
      target: { value: 'hate speech in the caption' },
    });
    const loads = adminApi.listContentReports.mock.calls.length;
    fireEvent.click(within(dialog).getByText('admin.contentActions.submit.HIDE'));
    await waitFor(() =>
      expect(within(dialog).getByText('admin.contentActions.action.RESTORE')).toBeTruthy()
    );
    expect(adminApi.actOnContentReport).toHaveBeenCalledWith('stories', 'r-story', {
      action: 'HIDE',
      reason: 'hate speech in the caption',
      hideDays: null,
    });
    await waitFor(() =>
      expect(adminApi.listContentReports.mock.calls.length).toBeGreaterThan(loads)
    );
  });

  it('a message that no longer exists is shown as unavailable, without an author link', async () => {
    adminApi.listContentReports.mockResolvedValue({ items: [messageReport], total: 1 });
    adminApi.getContentReport.mockResolvedValue(messageReport);
    renderReports('/admin/reports?kind=messages');

    fireEvent.click(await screen.findByText('admin.contentReports.state.UNAVAILABLE'));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getAllByText('admin.contentReports.state.UNAVAILABLE').length
    ).toBeGreaterThan(0);
    expect(within(dialog).queryByText('uiText.view_profile')).toBeNull();
    fireEvent.click(within(dialog).getByText('admin.contentReports.markReviewed'));
    await waitFor(() =>
      expect(adminApi.updateContentReportStatus).toHaveBeenCalledWith(
        'messages',
        'r-msg',
        'REVIEWED'
      )
    );
  });

  it('a message deleted by an admin is named so, not «deleted by the author»', async () => {
    const removed = {
      ...messageReport,
      id: 'r-removed',
      status: 'REVIEWED',
      author: user('u2', 'taras'),
      content: {
        id: 'm1',
        state: 'DELETED_FOR_EVERYONE',
        text: null,
        moderation: { state: 'REMOVED', hiddenUntil: null },
      },
    };
    adminApi.listContentReports.mockResolvedValue({ items: [removed], total: 1 });
    adminApi.getContentReport.mockResolvedValue(removed);
    renderReports('/admin/reports?kind=messages');

    fireEvent.click(await screen.findByText('admin.contentActions.state.REMOVED'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getAllByText('admin.contentActions.state.REMOVED').length).toBeGreaterThan(0);
    expect(screen.queryByText('admin.contentReports.state.DELETED_FOR_EVERYONE')).toBeNull();
  });

  it('a failed reload keeps the rows already shown', async () => {
    adminApi.listContentReports
      .mockResolvedValueOnce({ items: [storyReport], total: 1 })
      .mockRejectedValueOnce(new Error('Network Error'));
    renderReports('/admin/reports?kind=stories');
    expect(await screen.findByText('story caption')).toBeTruthy();

    fireEvent.click(screen.getByText('admin.contentReports.status.REVIEWED'));
    await waitFor(() => expect(toastMock.error).toHaveBeenCalled());
    expect(screen.getByText('story caption')).toBeTruthy();
  });
});

describe('Admin music moderation', () => {
  const track = (i, moderationStatus = 'PENDING_REVIEW') => ({
    id: `t${i}`,
    title: `Track ${i}`,
    artistName: 'QA',
    moderationStatus,
    rightsStatus: 'OWNED',
    owner: { username: 'taras' },
  });

  it('pages through the list with the server total', async () => {
    adminApi.listMusicTracks
      .mockResolvedValueOnce({ items: [track(1)], total: 31, page: 1, limit: 30 })
      .mockResolvedValue({ items: [track(31)], total: 31, page: 2, limit: 30 });
    render(<AdminMusicModerationPage />);

    expect(await screen.findByText('Track 1')).toBeTruthy();
    expect(adminApi.listMusicTracks).toHaveBeenLastCalledWith({
      status: 'PENDING_REVIEW',
      q: undefined,
      page: 1,
      limit: 30,
    });
    fireEvent.click(screen.getByText('uiText.next'));
    expect(await screen.findByText('Track 31')).toBeTruthy();
    expect(adminApi.listMusicTracks).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
  });

  it('block asks for confirmation and a reason of at least 3 characters', async () => {
    adminApi.listMusicTracks.mockResolvedValue({ items: [track(1)], total: 1 });
    adminApi.moderateMusicTrack.mockResolvedValue({});
    render(<AdminMusicModerationPage />);

    fireEvent.click(await screen.findByText('admin.music.block'));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('admin.music.confirmBlock Track 1')).toBeTruthy();

    const textarea = dialog.querySelector('textarea');
    fireEvent.change(textarea, { target: { value: 'no' } });
    await act(async () => {
      fireEvent.submit(dialog);
    });
    expect(adminApi.moderateMusicTrack).not.toHaveBeenCalled();
    expect(within(dialog).getByText('admin.music.reasonTooShort')).toBeTruthy();

    fireEvent.change(textarea, { target: { value: '  copyright claim ' } });
    await act(async () => {
      fireEvent.submit(dialog);
    });
    expect(adminApi.moderateMusicTrack).toHaveBeenCalledWith('t1', 'BLOCK', 'copyright claim');
  });

  it('approve needs no reason but is still confirmed', async () => {
    adminApi.listMusicTracks.mockResolvedValue({ items: [track(1)], total: 1 });
    adminApi.moderateMusicTrack.mockResolvedValue({});
    render(<AdminMusicModerationPage />);

    fireEvent.click(await screen.findByText('admin.music.approve'));
    expect(adminApi.moderateMusicTrack).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    expect(dialog.querySelector('textarea')).toBeNull();
    await act(async () => {
      fireEvent.submit(dialog);
    });
    expect(adminApi.moderateMusicTrack).toHaveBeenCalledWith('t1', 'APPROVE', undefined);
  });

  it('a blocked track has no Block button', async () => {
    adminApi.listMusicTracks.mockResolvedValue({ items: [track(1, 'BLOCKED')], total: 1 });
    render(<AdminMusicModerationPage />);
    expect(await screen.findByText('Track 1')).toBeTruthy();
    expect(screen.queryByText('admin.music.block')).toBeNull();
  });
});

describe('Admin users: account status filter', () => {
  it('«pending» sends the server value PENDING_VERIFICATION and rows show its label', async () => {
    adminApi.getUsersStats.mockResolvedValue({});
    adminApi.listUsers.mockResolvedValue({
      items: [{ ...user('u9', 'newbie'), role: 'USER', accountStatus: 'PENDING_VERIFICATION' }],
      total: 1,
    });
    render(
      <MemoryRouter>
        <AdminUsersPage />
      </MemoryRouter>
    );
    await waitFor(() => expect(adminApi.listUsers).toHaveBeenCalled());

    const select = screen.getByLabelText('admin.users.filters.status');
    expect([...select.options].map((o) => o.value)).toEqual([
      'ALL',
      'ACTIVE',
      'SUSPENDED',
      'PENDING_VERIFICATION',
      'DELETED',
    ]);
    fireEvent.change(select, { target: { value: 'PENDING_VERIFICATION' } });
    await waitFor(() =>
      expect(adminApi.listUsers).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: 'PENDING_VERIFICATION' })
      )
    );
    expect(
      (await screen.findAllByText('admin.users.accountStatus.PENDING')).length
    ).toBeGreaterThan(0);
    expect(screen.queryByText('PENDING_VERIFICATION')).toBeNull();
  });
});

describe('Conflict of interest: another administrator needed', () => {
  it('a story report the admin is a party to: badge in the queue, notice instead of the decision buttons', async () => {
    const mine = { ...storyReport, conflictOfInterest: true };
    adminApi.listContentReports.mockResolvedValue({ items: [mine], total: 1 });
    adminApi.getContentReport.mockResolvedValue(mine);
    renderReports('/admin/reports?kind=stories');

    expect(await screen.findByTestId('admin-conflict-badge')).toBeTruthy();
    fireEvent.click(await screen.findByText('story caption'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('admin-conflict-notice').textContent).toBe(
      'admin.conflict.notice'
    );
    expect(within(dialog).queryByText('admin.contentReports.dismiss')).toBeNull();
    expect(within(dialog).queryByText('admin.contentReports.markReviewed')).toBeNull();
    expect(adminApi.updateContentReportStatus).not.toHaveBeenCalled();
  });

  it('a user report the admin is a party to: no review or close buttons', async () => {
    const mine = {
      id: 'r-user',
      reason: 'spam',
      status: 'OPEN',
      createdAt: '2026-12-20T10:00:00Z',
      reporter: user('u1', 'olena'),
      reportedUser: user('u2', 'taras'),
      reviewedBy: null,
      conflictOfInterest: true,
    };
    adminApi.listUserReports.mockResolvedValue({ items: [mine], total: 1 });
    adminApi.getUserReport.mockResolvedValue(mine);
    renderReports('/admin/reports');

    expect(await screen.findByTestId('admin-conflict-badge')).toBeTruthy();
    fireEvent.click(await screen.findByText('spam'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('admin-conflict-notice')).toBeTruthy();
    expect(within(dialog).queryByText('uiText.mark_reviewed')).toBeNull();
    expect(within(dialog).queryByText('uiText.close_report')).toBeNull();
  });

  it('own music track: no approve, reject or block', async () => {
    adminApi.listMusicTracks.mockResolvedValue({
      items: [
        {
          id: 't1',
          title: 'Mine',
          artistName: 'Me',
          moderationStatus: 'PENDING_REVIEW',
          rightsStatus: 'OWNED',
          owner: { username: 'boss' },
          conflictOfInterest: true,
        },
      ],
      total: 1,
    });
    render(<AdminMusicModerationPage />);
    expect(await screen.findByText('Mine')).toBeTruthy();
    expect(screen.getByText('admin.conflict.musicNotice')).toBeTruthy();
    expect(screen.queryByText('admin.music.approve')).toBeNull();
    expect(screen.queryByText('admin.music.block')).toBeNull();
  });
});
