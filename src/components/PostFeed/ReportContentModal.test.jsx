import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const postsApi = vi.hoisted(() => ({ reportPost: vi.fn(), reportComment: vi.fn() }));
const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key) => key }) }));
vi.mock('sonner', () => ({ toast: toastMock }));
vi.mock('../../services/postsApi', () => ({ postsApi }));

import ReportContentModal from './ReportContentModal';

const apiError = (status, code) =>
  Object.assign(new Error('Request failed'), { response: { status, data: { statusCode: status, code } } });

function renderModal(props = {}) {
  const onClose = vi.fn();
  render(<ReportContentModal isOpen kind="post" targetId="post-1" onClose={onClose} {...props} />);
  return { onClose };
}

const submit = () => screen.getByRole('button', { name: 'posts.report.submit' });

beforeEach(() => {
  postsApi.reportPost.mockResolvedValue({ id: 'r1', status: 'PENDING' });
  postsApi.reportComment.mockResolvedValue({ id: 'r2', status: 'PENDING' });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ReportContentModal', () => {
  it('lists the 9 reasons and sends nothing until a reason is chosen', () => {
    renderModal();
    expect(screen.getByRole('dialog', { name: 'posts.report.titlePost' })).toBeTruthy();
    expect(screen.getAllByRole('radio')).toHaveLength(9);
    expect(submit().disabled).toBe(true);
    fireEvent.submit(submit().closest('form'));
    expect(postsApi.reportPost).not.toHaveBeenCalled();
  });

  it('reports a post with the reason only, shows the confirmation and closes', async () => {
    const { onClose } = renderModal();
    fireEvent.click(screen.getByRole('radio', { name: 'posts.report.reasons.SPAM' }));
    expect(submit().disabled).toBe(false);
    fireEvent.click(submit());
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(postsApi.reportPost).toHaveBeenCalledWith('post-1', { reason: 'SPAM', details: '' });
    expect(postsApi.reportComment).not.toHaveBeenCalled();
    expect(toastMock.success).toHaveBeenCalledWith('posts.report.success');
  });

  it('«Other» needs a description of at least 3 characters; a comment goes to the comment endpoint', async () => {
    const { onClose } = renderModal({ kind: 'comment', targetId: 'c-9' });
    expect(screen.getByRole('dialog', { name: 'posts.report.titleComment' })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'posts.report.reasons.OTHER' }));
    expect(submit().disabled).toBe(true);
    const box = screen.getByLabelText('posts.report.detailsRequired');
    fireEvent.change(box, { target: { value: ' ab ' } });
    expect(submit().disabled).toBe(true);
    expect(screen.getByText('posts.report.detailsShort')).toBeTruthy();
    fireEvent.change(box, { target: { value: '  Fake giveaway  ' } });
    expect(submit().disabled).toBe(false);
    expect(box.getAttribute('maxlength')).toBe('1000');
    fireEvent.click(submit());
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(postsApi.reportComment).toHaveBeenCalledWith('c-9', {
      reason: 'OTHER',
      details: 'Fake giveaway',
    });
  });

  it('an optional description that is too short blocks sending', () => {
    renderModal();
    fireEvent.click(screen.getByRole('radio', { name: 'posts.report.reasons.HARASSMENT' }));
    fireEvent.change(screen.getByLabelText('posts.report.detailsOptional'), { target: { value: 'ab' } });
    expect(submit().disabled).toBe(true);
  });

  it.each([
    [apiError(409, 'DUPLICATE_REPORT'), 'posts.report.errors.duplicate'],
    [apiError(429, 'RATE_LIMITED'), 'posts.report.errors.rateLimited'],
    [apiError(404, 'NOT_FOUND'), 'posts.report.errors.notFound'],
    [apiError(400, 'CANNOT_REPORT_SELF'), 'posts.report.errors.self'],
    [apiError(500, 'INTERNAL_ERROR'), 'posts.report.errors.generic'],
    [Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }), 'posts.report.errors.generic'],
  ])('shows the localized error and stays open (%#)', async (error, text) => {
    postsApi.reportPost.mockRejectedValueOnce(error);
    const { onClose } = renderModal();
    fireEvent.click(screen.getByRole('radio', { name: 'posts.report.reasons.VIOLENCE' }));
    fireEvent.click(submit());
    expect((await screen.findByRole('alert')).textContent).toBe(text);
    expect(onClose).not.toHaveBeenCalled();
    expect(toastMock.success).not.toHaveBeenCalled();
    expect(submit().disabled).toBe(false);
  });

  it('Escape and the overlay close it', () => {
    const { onClose } = renderModal();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('presentation'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('renders nothing without a target', () => {
    render(<ReportContentModal isOpen kind="post" targetId={null} onClose={() => {}} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
