import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const postsApi = vi.hoisted(() => ({ reportPost: vi.fn(), reportComment: vi.fn() }));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key) => key }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../../services/postsApi', () => ({ postsApi }));
vi.mock('../EmojiPicker/EmojiPickerButton', () => ({ default: () => null }));

import PostCardHeader from './PostCardHeader';
import PostCommentsSection from './PostCommentsSection';
import { useAuthStore } from '../../zustand/useAuthStore';
import {
  canReportComment,
  resolvePostMenuPermissions,
} from '../../utils/postMenuPermissions';

const ME = 'me-1';
const author = (id) => ({ id, username: `user-${id}`, firstName: id, lastName: '' });

function openMenu(name) {
  fireEvent.click(screen.getByRole('button', { name }));
  return screen.getByRole('menu');
}

beforeEach(() => {
  useAuthStore.setState({ user: { id: ME } });
  postsApi.reportPost.mockResolvedValue({ id: 'r', status: 'PENDING' });
  postsApi.reportComment.mockResolvedValue({ id: 'r', status: 'PENDING' });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  useAuthStore.setState({ user: null });
});

describe('post menu permissions', () => {
  it('Report only on posts of other people, never on one’s own post or repost', () => {
    const own = { id: 'p1', author: author(ME) };
    const other = { id: 'p2', author: author('u2') };
    const myRepost = { id: 'p3', author: author(ME), originalPostId: 'p2', originalPost: other };
    const theirRepost = { id: 'p4', author: author('u3'), originalPostId: 'p1', originalPost: own };

    expect(resolvePostMenuPermissions(own, ME)).toMatchObject({ canShowMenu: true, canEdit: true, canReport: false });
    expect(resolvePostMenuPermissions(myRepost, ME)).toMatchObject({ canRemoveFromFeed: true, canReport: false });
    expect(resolvePostMenuPermissions(other, ME)).toMatchObject({ canShowMenu: false, canReport: true });
    expect(resolvePostMenuPermissions(theirRepost, ME)).toMatchObject({ canReport: true });
    // Not signed in, or the author is unknown: no report.
    expect(resolvePostMenuPermissions(other, null).canReport).toBe(false);
    expect(resolvePostMenuPermissions({ id: 'p5' }, ME).canReport).toBe(false);
  });

  it('comments: Report for other people’s saved comments only', () => {
    expect(canReportComment({ id: 'c1', author: author('u2') }, ME)).toBe(true);
    expect(canReportComment({ id: 'c1', author: author(ME) }, ME)).toBe(false);
    expect(canReportComment({ id: 'local-1', author: author('u2') }, ME)).toBe(false);
    expect(canReportComment({ id: 'c1', author: author('u2') }, null)).toBe(false);
  });
});

describe('PostCardHeader menu', () => {
  it('the owner menu stays as it was, without Report', () => {
    render(<PostCardHeader authorName="Me" canShowMenu canEdit canDelete />);
    const menu = openMenu('posts.menu.actionsAria');
    expect(within(menu).getByText('posts.menu.edit')).toBeTruthy();
    expect(within(menu).getByText('posts.menu.delete')).toBeTruthy();
    expect(within(menu).queryByText('posts.menu.report')).toBeNull();
  });

  it('no menu at all on someone else’s post that cannot be reported', () => {
    render(<PostCardHeader authorName="Other" />);
    expect(screen.queryByRole('button', { name: 'posts.menu.actionsAria' })).toBeNull();
  });

  it('someone else’s post: only Report, which opens the dialog and reports the card’s post id', async () => {
    render(<PostCardHeader authorName="Other" reportPostId="repost-7" />);
    const menu = openMenu('posts.menu.actionsAria');
    expect(within(menu).queryByText('posts.menu.edit')).toBeNull();
    expect(within(menu).queryByText('posts.menu.delete')).toBeNull();
    fireEvent.click(within(menu).getByText('posts.menu.report'));

    const dialog = screen.getByRole('dialog', { name: 'posts.report.titlePost' });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'posts.report.reasons.SPAM' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'posts.report.submit' }));
    await waitFor(() =>
      expect(postsApi.reportPost).toHaveBeenCalledWith('repost-7', { reason: 'SPAM', details: '' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('comment menu', () => {
  const post = { id: 'p1', author: author('u2') };
  const comments = [
    {
      id: 'c-own',
      content: 'my comment',
      author: author(ME),
      replies: [],
      repliesLoaded: true,
    },
    {
      id: 'c-other',
      content: 'their comment',
      author: author('u2'),
      repliesCount: 1,
      repliesLoaded: true,
      replies: [{ id: 'r-other', content: 'their reply', author: author('u3') }],
    },
  ];

  function renderSection() {
    return render(
      <MemoryRouter>
        <PostCommentsSection post={post} comments={comments} commentDraft="" />
      </MemoryRouter>,
    );
  }

  it('own comment keeps edit and delete; comments and replies of others offer only Report', () => {
    renderSection();
    const buttons = screen.getAllByRole('button', { name: 'comments.menu.actionsAria' });
    expect(buttons).toHaveLength(3);

    fireEvent.click(buttons[0]);
    let menu = screen.getByRole('menu');
    expect(within(menu).getByText('comments.menu.edit')).toBeTruthy();
    expect(within(menu).getByText('comments.menu.delete')).toBeTruthy();
    expect(within(menu).queryByText('comments.menu.report')).toBeNull();
    fireEvent.click(buttons[0]);

    fireEvent.click(buttons[1]);
    menu = screen.getByRole('menu');
    expect(within(menu).queryByText('comments.menu.edit')).toBeNull();
    expect(within(menu).queryByText('comments.menu.delete')).toBeNull();
    expect(within(menu).getByText('comments.menu.report')).toBeTruthy();
  });

  it('reporting a reply sends the reply id to the comment endpoint', async () => {
    renderSection();
    const buttons = screen.getAllByRole('button', { name: 'comments.menu.actionsAria' });
    fireEvent.click(buttons[2]);
    fireEvent.click(within(screen.getByRole('menu')).getByText('comments.menu.report'));
    const dialog = screen.getByRole('dialog', { name: 'posts.report.titleComment' });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'posts.report.reasons.HARASSMENT' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'posts.report.submit' }));
    await waitFor(() =>
      expect(postsApi.reportComment).toHaveBeenCalledWith('r-other', { reason: 'HARASSMENT', details: '' }),
    );
    expect(postsApi.reportPost).not.toHaveBeenCalled();
  });
});
