import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const adminApi = vi.hoisted(() => ({
  listUserReports: vi.fn(),
  listContentReports: vi.fn(),
  getContentReport: vi.fn(),
  updateContentReportStatus: vi.fn(),
  actOnContentReport: vi.fn(),
  listAuditLog: vi.fn(),
  getEvidence: vi.fn(),
  getReportsOverview: vi.fn(),
  getFeedbackOverview: vi.fn(),
}));
const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
const t = vi.hoisted(() => (key) => key);
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t, i18n: { language: 'en' } }) }));
vi.mock('sonner', () => ({ toast: toastMock }));
vi.mock('../../services/adminApi', () => ({ adminApi }));

import AdminReportsPage from './AdminReportsPage';
import AdminEvidence from './AdminEvidence';
import AdminDashboardPage from './AdminDashboardPage';

const user = (id, username) => ({ id, username, firstName: username, lastName: null });

const evidence = {
  id: 'ev-post',
  status: 'READY',
  capturedAt: '2026-12-25T10:00:00Z',
  retainUntil: '2027-12-25T10:00:00Z',
  holdUntil: null,
  failureCode: null,
  media: [{ kind: 'IMAGE', status: 'COPIED' }],
};

const postReport = {
  id: 'r-post',
  kind: 'POST',
  reason: 'HATE_SPEECH',
  details: 'Insults a group of people',
  status: 'PENDING',
  createdAt: '2026-12-25T10:00:00Z',
  reporter: user('u1', 'olena'),
  author: user('u2', 'taras'),
  conflictOfInterest: false,
  actions: ['HIDE', 'DELETE', 'DISMISS'],
  deleteBlocked: null,
  evidence,
  content: {
    id: 'post-1',
    state: 'ACTIVE',
    text: 'the reported post',
    visibility: 'FOLLOWERS',
    isRepost: true,
    media: [{ kind: 'IMAGE' }, { kind: 'VIDEO' }],
    hasMusic: true,
    createdAt: '2026-12-24T10:00:00Z',
    edited: true,
    moderation: { state: 'VISIBLE', hiddenUntil: null },
  },
};

const commentReport = {
  id: 'r-comment',
  kind: 'COMMENT',
  reason: 'OTHER',
  details: null,
  status: 'REVIEWED',
  createdAt: '2026-12-25T11:00:00Z',
  reporter: user('u1', 'olena'),
  author: user('u3', 'ivan'),
  conflictOfInterest: false,
  actions: [],
  deleteBlocked: null,
  evidence: null,
  content: { id: 'comment-1', state: 'REMOVED' },
};

const audit = (id, action, targetType, targetId, extra = {}) => ({
  id,
  action,
  targetType,
  targetId,
  createdAt: extra.createdAt ?? '2026-12-25T12:00:00Z',
  actor: user('a1', 'admin'),
  actorRole: 'ADMIN',
  result: 'SUCCESS',
  reason: extra.reason ?? null,
  changes: extra.changes ?? null,
});

function renderReports(entry) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/admin/reports" element={<AdminReportsPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  adminApi.listUserReports.mockResolvedValue({ items: [], total: 0 });
  adminApi.listAuditLog.mockResolvedValue({ items: [], total: 0 });
});

describe('Admin reports: posts and comments', () => {
  it('shows the Posts and Comments tabs; the Posts queue lists the localized reason', async () => {
    adminApi.listContentReports.mockResolvedValue({ items: [postReport], total: 1 });
    renderReports('/admin/reports?kind=posts');

    expect(screen.getByRole('tab', { name: 'admin.contentReports.tabs.posts' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'admin.contentReports.tabs.comments' })).toBeTruthy();
    expect(await screen.findByText('the reported post')).toBeTruthy();
    expect(screen.getByText('posts.report.reasons.HATE_SPEECH')).toBeTruthy();
    expect(screen.getByText('admin.contentReports.postsSubtitle')).toBeTruthy();
    expect(adminApi.listContentReports).toHaveBeenCalledWith('posts', {
      status: 'PENDING',
      userId: undefined,
      page: 1,
      limit: 20,
    });
    expect(adminApi.listUserReports).not.toHaveBeenCalled();
  });

  it('post detail: description, content facts, evidence, history from the audit log, and the hide action', async () => {
    adminApi.listContentReports.mockResolvedValue({ items: [postReport], total: 1 });
    adminApi.getContentReport.mockResolvedValue(postReport);
    adminApi.listAuditLog.mockImplementation(async ({ targetType }) => ({
      items:
        targetType === 'POST_REPORT'
          ? [
              audit('a-old', 'REPORT_STATUS_CHANGED', 'POST_REPORT', 'r-post', {
                createdAt: '2026-12-25T11:00:00Z',
                changes: { from: 'PENDING', to: 'REVIEWED' },
              }),
            ]
          : [
              audit('a-new', 'CONTENT_HIDDEN', 'POST', 'post-1', {
                reason: 'hate speech against a group',
                changes: { from: 'VISIBLE', to: 'HIDDEN', relatedReportId: 'r-post' },
              }),
            ],
      total: 1,
    }));
    const hidden = {
      ...postReport,
      status: 'REVIEWED',
      actions: ['RESTORE', 'DELETE'],
      content: { ...postReport.content, moderation: { state: 'HIDDEN', hiddenUntil: null } },
    };
    adminApi.actOnContentReport.mockResolvedValue(hidden);
    renderReports('/admin/reports?kind=posts');

    fireEvent.click(await screen.findByText('the reported post'));
    const dialog = await screen.findByRole('dialog');
    expect(adminApi.getContentReport).toHaveBeenCalledWith('posts', 'r-post');
    expect(within(dialog).getByText('Insults a group of people')).toBeTruthy();
    const content = within(dialog).getByTestId('report-content-post');
    expect(content.textContent).toContain('admin.contentReports.visibility.FOLLOWERS');
    expect(content.textContent).toContain('admin.contentReports.mediaType.IMAGE, admin.contentReports.mediaType.VIDEO');
    expect(content.textContent).toContain('admin.contentReports.flags.repost');
    expect(content.textContent).toContain('admin.contentReports.flags.edited');
    expect(content.textContent).toContain('admin.contentReports.flags.music');
    expect(within(dialog).getByTestId('admin-evidence')).toBeTruthy();

    await waitFor(() => expect(adminApi.listAuditLog).toHaveBeenCalledTimes(2));
    expect(adminApi.listAuditLog).toHaveBeenCalledWith({ targetType: 'POST_REPORT', targetId: 'r-post', page: 1, limit: 50 });
    expect(adminApi.listAuditLog).toHaveBeenCalledWith({ targetType: 'POST', targetId: 'post-1', page: 1, limit: 50 });
    const history = within(dialog).getByTestId('report-history');
    const rows = await within(history).findAllByRole('listitem');
    // Newest first, both sources merged.
    expect(rows.map((r) => r.getAttribute('data-testid'))).toEqual(['report-history-a-new', 'report-history-a-old']);
    expect(rows[0].textContent).toContain('admin.audit.actions.CONTENT_HIDDEN');
    expect(rows[0].textContent).toContain('hate speech against a group');

    fireEvent.click(within(dialog).getByText('admin.contentActions.action.HIDE'));
    fireEvent.change(within(dialog).getByPlaceholderText('admin.contentActions.reasonHint'), {
      target: { value: 'hate speech against a group' },
    });
    fireEvent.click(within(dialog).getByText('admin.contentActions.submit.HIDE'));
    await waitFor(() =>
      expect(adminApi.actOnContentReport).toHaveBeenCalledWith('posts', 'r-post', {
        action: 'HIDE',
        reason: 'hate speech against a group',
        hideDays: null,
      }),
    );
    // The history is read again after the decision.
    await waitFor(() => expect(adminApi.listAuditLog).toHaveBeenCalledTimes(4));
  });

  it('answer of Luna: the AI is the author, only the answer is shown, the status is the only decision', async () => {
    const report = {
      id: 'r-luna',
      kind: 'LUNA_MESSAGE',
      reason: 'SELF_HARM',
      details: null,
      status: 'PENDING',
      createdAt: '2026-12-26T10:00:00Z',
      reporter: user('u1', 'olena'),
      author: null,
      conflictOfInterest: false,
      evidence: null,
      content: { id: 'm-1', state: 'ACTIVE', text: 'the reported answer', createdAt: '2026-12-26T09:00:00Z' },
    };
    const gone = { ...report, content: { id: 'm-1', state: 'DELETED' } };
    adminApi.listContentReports.mockResolvedValue({ items: [report], total: 1 });
    adminApi.getContentReport.mockResolvedValue(report);
    adminApi.updateContentReportStatus.mockResolvedValue({ ...gone, status: 'REVIEWED' });
    renderReports('/admin/reports?kind=luna-messages');

    fireEvent.click(await screen.findByText('the reported answer'));
    const dialog = await screen.findByRole('dialog');
    expect(adminApi.getContentReport).toHaveBeenCalledWith('luna-messages', 'r-luna');
    expect(within(dialog).getByText('admin.contentReports.lunaAuthor')).toBeTruthy();
    expect(within(dialog).getByText('posts.report.reasons.SELF_HARM')).toBeTruthy();
    expect(within(dialog).queryByText('uiText.view_profile')).toBeNull();
    expect(within(dialog).queryByText('admin.contentActions.action.HIDE')).toBeNull();
    await waitFor(() => expect(adminApi.listAuditLog).toHaveBeenCalledTimes(1));
    expect(adminApi.listAuditLog).toHaveBeenCalledWith({
      targetType: 'LUNA_MESSAGE_REPORT',
      targetId: 'r-luna',
      page: 1,
      limit: 50,
    });
    fireEvent.click(within(dialog).getByText('admin.contentReports.markReviewed'));
    await waitFor(() =>
      expect(adminApi.updateContentReportStatus).toHaveBeenCalledWith('luna-messages', 'r-luna', 'REVIEWED'),
    );
    expect(await within(dialog).findByText('admin.contentReports.lunaGone')).toBeTruthy();
  });

  it('comment removed by an admin: only its state, no actions, history; status buttons hit the comments queue', async () => {
    adminApi.listContentReports.mockResolvedValue({ items: [commentReport], total: 1 });
    adminApi.getContentReport.mockResolvedValue(commentReport);
    adminApi.updateContentReportStatus.mockResolvedValue({ ...commentReport, status: 'PENDING' });
    renderReports('/admin/reports?kind=comments');

    const cell = await screen.findByText('admin.contentActions.state.REMOVED');
    expect(screen.getByText('posts.report.reasons.OTHER')).toBeTruthy();
    fireEvent.click(cell);
    const dialog = await screen.findByRole('dialog');
    expect(adminApi.getContentReport).toHaveBeenCalledWith('comments', 'r-comment');
    expect(within(dialog).getByText('admin.contentActions.none')).toBeTruthy();
    expect(within(dialog).getByText('admin.evidence.none')).toBeTruthy();
    expect(await within(dialog).findByText('admin.contentReports.history.empty')).toBeTruthy();
    expect(adminApi.listAuditLog).toHaveBeenCalledWith({
      targetType: 'COMMENT_REPORT',
      targetId: 'r-comment',
      page: 1,
      limit: 50,
    });
    expect(adminApi.listAuditLog).toHaveBeenCalledWith({ targetType: 'COMMENT', targetId: 'comment-1', page: 1, limit: 50 });

    fireEvent.click(within(dialog).getByText('admin.contentReports.reopen'));
    await waitFor(() =>
      expect(adminApi.updateContentReportStatus).toHaveBeenCalledWith('comments', 'r-comment', 'PENDING'),
    );
  });

  it('a comment detail shows the reply flag; a failed history load says so', async () => {
    const reply = {
      ...commentReport,
      status: 'PENDING',
      details: 'calls me names',
      actions: ['HIDE', 'DELETE', 'DISMISS'],
      content: {
        id: 'comment-2',
        state: 'ACTIVE',
        text: 'a rude reply',
        isReply: true,
        postId: 'post-1',
        createdAt: '2026-12-25T09:00:00Z',
        moderation: { state: 'VISIBLE', hiddenUntil: null },
      },
    };
    adminApi.listContentReports.mockResolvedValue({ items: [reply], total: 1 });
    adminApi.getContentReport.mockResolvedValue(reply);
    adminApi.listAuditLog.mockRejectedValue(new Error('down'));
    renderReports('/admin/reports?kind=comments');

    fireEvent.click(await screen.findByText('a rude reply'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTestId('report-content-comment').textContent).toContain(
      'admin.contentReports.flags.reply',
    );
    expect(within(dialog).getByText('calls me names')).toBeTruthy();
    expect(await within(dialog).findByText('admin.contentReports.history.loadError')).toBeTruthy();
  });
});

describe('Evidence of a post or comment', () => {
  it('shows the saved facts of a post, never its location', async () => {
    adminApi.getEvidence.mockResolvedValue({
      ...evidence,
      contentType: 'POST',
      keptUntil: '2027-12-25T10:00:00Z',
      text: 'saved post text',
      textState: 'KEPT',
      facts: { visibility: 'PUBLIC', isRepost: false, edited: true, media: 1, hasMusic: false, hasLocation: true },
      media: [],
    });
    render(
      <MemoryRouter>
        <AdminEvidence summary={evidence} conflictOfInterest={false} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByText('admin.evidence.open'));
    expect((await screen.findByTestId('evidence-text')).textContent).toBe('saved post text');
    const facts = screen.getByTestId('evidence-facts').textContent;
    expect(facts).toContain('admin.contentReports.visibility.PUBLIC');
    expect(facts).toContain('admin.evidence.facts.media: 1');
    expect(facts).toContain('admin.evidence.facts.location: admin.evidence.facts.yes');
  });

  it('story / message evidence shows no facts block (unchanged)', async () => {
    adminApi.getEvidence.mockResolvedValue({
      ...evidence,
      contentType: 'MESSAGE',
      text: 'msg',
      textState: 'KEPT',
      facts: { type: 'TEXT' },
      media: [],
    });
    render(
      <MemoryRouter>
        <AdminEvidence summary={evidence} conflictOfInterest={false} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByText('admin.evidence.open'));
    await screen.findByTestId('evidence-text');
    expect(screen.queryByTestId('evidence-facts')).toBeNull();
  });
});

describe('Admin dashboard', () => {
  it('shows pending post and comment reports next to stories and messages', async () => {
    adminApi.getReportsOverview.mockResolvedValue({
      userReports: { open: 1, reviewed: 0, closed: 0 },
      storyReports: { pending: 2 },
      messageReports: { pending: 3 },
      postReports: { total: 9, pending: 4, reviewed: 5, dismissed: 0 },
      commentReports: { total: 6, pending: 6, reviewed: 0, dismissed: 0 },
      lunaMessageReports: { total: 7, pending: 7, reviewed: 0, dismissed: 0 },
    });
    adminApi.getFeedbackOverview.mockResolvedValue({ new: 0 });
    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>,
    );
    const post = await screen.findByText('uiText.post_reports_pending');
    expect(post.previousSibling.textContent).toBe('4');
    expect(screen.getByText('uiText.comment_reports_pending').previousSibling.textContent).toBe('6');
    expect(screen.getByText('uiText.luna_reports_pending').previousSibling.textContent).toBe('7');
  });
});
