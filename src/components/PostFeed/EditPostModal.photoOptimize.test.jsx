import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const toastError = vi.fn();
vi.mock('sonner', () => ({ toast: { error: (...a) => toastError(...a), success: vi.fn() } }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key, opts) => (opts && opts.current ? `${key}:${opts.current}/${opts.total}` : key),
  }),
}));

vi.mock('../EmojiPicker/EmojiPickerButton', () => ({ default: () => null }));
vi.mock('../Lunmeyo/LunmeyoDraftChips', () => ({ default: () => null }));

const uploadPostMedia = vi.fn();
vi.mock('../../services/postImageUploadApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    isPostImageUploadEnabled: () => true,
    uploadPostMedia: (...a) => uploadPostMedia(...a),
  };
});

const prepare = vi.fn();
vi.mock('../../utils/postImageOptimize.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, preparePostImageForUpload: (...a) => prepare(...a) };
});

import EditPostModal from './EditPostModal';
import { POST_IMAGE_ERROR, PostImageOptimizeError } from '../../utils/postImageOptimize.js';

const MB = 1024 * 1024;
const post = {
  id: 'p1',
  text: 'Hello',
  location: '',
  media: [{ url: 'https://res.cloudinary.com/demo/image/upload/old.jpg', type: 'IMAGE', order: 0 }],
};

function sized(size, type, name) {
  return new File([new Uint8Array(size)], name, { type });
}

function pick(files) {
  const input = document.querySelector('input[type="file"]');
  fireEvent.change(input, { target: { files } });
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let originalCreate;
let originalRevoke;

beforeEach(() => {
  vi.clearAllMocks();
  originalCreate = URL.createObjectURL;
  originalRevoke = URL.revokeObjectURL;
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  URL.createObjectURL = originalCreate;
  URL.revokeObjectURL = originalRevoke;
});

describe('EditPostModal — preview URLs (regression)', () => {
  it('adding more files does not revoke earlier previews; remove / new draft / unmount do', () => {
    let n = 0;
    URL.createObjectURL = vi.fn(() => `blob:edit-${++n}`);
    const props = { isOpen: true, onClose: vi.fn(), onSave: vi.fn() };
    const view = render(<EditPostModal post={post} {...props} />);
    pick([sized(1 * MB, 'image/jpeg', 'a.jpg')]);
    pick([sized(1 * MB, 'image/jpeg', 'b.jpg'), sized(1 * MB, 'image/jpeg', 'c.jpg')]);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    const srcs = [...document.querySelectorAll('.editPostModal__mediaPreview')].map((e) => e.getAttribute('src'));
    expect(srcs).toEqual([post.media[0].url, 'blob:edit-1', 'blob:edit-2', 'blob:edit-3']);

    fireEvent.click(screen.getAllByRole('button', { name: 'posts.edit.removeFile' })[0]);
    expect(URL.revokeObjectURL.mock.calls.map((c) => c[0])).toEqual(['blob:edit-1']);

    // opening another post starts a new draft → previous previews released
    view.rerender(<EditPostModal post={{ ...post, id: 'p2' }} {...props} />);
    expect(URL.revokeObjectURL.mock.calls.map((c) => c[0]).sort()).toEqual(['blob:edit-1', 'blob:edit-2', 'blob:edit-3']);

    pick([sized(1 * MB, 'image/jpeg', 'd.jpg')]);
    view.unmount();
    expect(URL.revokeObjectURL).toHaveBeenLastCalledWith('blob:edit-4');
  });
});

describe('EditPostModal — photo optimisation before upload', () => {
  it('optimises new photos one by one, shows status, uploads the optimised file and saves', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<EditPostModal post={post} isOpen onClose={vi.fn()} onSave={onSave} />);

    const big = sized(10 * MB, 'image/jpeg', 'big.jpg');
    const small = sized(1 * MB, 'image/png', 'small.png');
    pick([big, small]);

    const optimisedBig = sized(3 * MB, 'image/jpeg', 'big.jpg');
    const optimisedSmall = sized(1 * MB, 'image/png', 'small.png');
    const first = deferred();
    prepare.mockImplementationOnce(() => first.promise).mockResolvedValueOnce(optimisedSmall);
    uploadPostMedia
      .mockResolvedValueOnce({ url: 'https://cdn/1.jpg', mediaType: 'IMAGE' })
      .mockResolvedValueOnce({ url: 'https://cdn/2.png', mediaType: 'IMAGE' });

    fireEvent.click(screen.getByRole('button', { name: 'posts.edit.save' }));

    const status = await screen.findByText('posts.create.optimizingPhoto:1/2', {
      selector: 'p',
    });
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(screen.getByRole('button', { name: 'posts.create.optimizingPhoto:1/2' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'posts.edit.close' }).disabled).toBe(true);
    expect(uploadPostMedia).not.toHaveBeenCalled();

    await act(async () => first.resolve(optimisedBig));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(prepare.mock.calls.map((c) => c[0])).toEqual([big, small]);
    expect(uploadPostMedia.mock.calls[0][0]).toBe(optimisedBig);
    expect(uploadPostMedia.mock.calls[1][0]).toBe(optimisedSmall);
    expect(onSave.mock.calls[0][0].media).toEqual([
      { url: post.media[0].url, type: 'IMAGE', order: 0 },
      { url: 'https://cdn/1.jpg', type: 'IMAGE', order: 1 },
      { url: 'https://cdn/2.png', type: 'IMAGE', order: 2 },
    ]);
  });

  it('rejects photos over 15 MB at selection time, keeps the rest', () => {
    render(<EditPostModal post={post} isOpen onClose={vi.fn()} onSave={vi.fn()} />);
    pick([sized(15 * MB + 1, 'image/jpeg', 'huge.jpg'), sized(2 * MB, 'image/jpeg', 'ok.jpg')]);
    expect(toastError).toHaveBeenCalledWith('posts.imageErrors.POST_IMAGE_TOO_LARGE_INPUT');
    // existing + one new preview
    expect(document.querySelectorAll('.editPostModal__mediaItem')).toHaveLength(2);
  });

  it('optimisation error: localized toast, draft kept, retry succeeds', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<EditPostModal post={post} isOpen onClose={vi.fn()} onSave={onSave} />);
    pick([sized(8 * MB, 'image/heic', 'IMG.heic')]);

    prepare.mockRejectedValueOnce(new PostImageOptimizeError(POST_IMAGE_ERROR.UNSUPPORTED_FORMAT));
    fireEvent.click(screen.getByRole('button', { name: 'posts.edit.save' }));
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith('posts.imageErrors.POST_IMAGE_UNSUPPORTED_FORMAT', {
        description: 'posts.toast.draftKept',
      }),
    );
    expect(onSave).not.toHaveBeenCalled();
    expect(uploadPostMedia).not.toHaveBeenCalled();
    expect(document.querySelectorAll('.editPostModal__mediaItem')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'posts.edit.save' }).disabled).toBe(false);

    prepare.mockResolvedValueOnce(sized(2 * MB, 'image/jpeg', 'IMG.jpg'));
    uploadPostMedia.mockResolvedValueOnce({ url: 'https://cdn/ok.jpg', mediaType: 'IMAGE' });
    fireEvent.click(screen.getByRole('button', { name: 'posts.edit.save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  });

  it('network loss during upload: draft kept, retry uploads again', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<EditPostModal post={post} isOpen onClose={vi.fn()} onSave={onSave} />);
    pick([sized(6 * MB, 'image/jpeg', 'net.jpg')]);
    const optimised = sized(2 * MB, 'image/jpeg', 'net.jpg');
    prepare.mockResolvedValue(optimised);

    uploadPostMedia.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    fireEvent.click(screen.getByRole('button', { name: 'posts.edit.save' }));
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(toastError.mock.calls[0]).toEqual(['errors.NETWORK_ERROR', { description: 'posts.toast.draftKept' }]);
    expect(onSave).not.toHaveBeenCalled();
    expect(document.querySelectorAll('.editPostModal__mediaItem')).toHaveLength(2);

    uploadPostMedia.mockResolvedValueOnce({ url: 'https://cdn/net.jpg', mediaType: 'IMAGE' });
    fireEvent.click(screen.getByRole('button', { name: 'posts.edit.save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(uploadPostMedia).toHaveBeenLastCalledWith(optimised, expect.anything());
  });

  it('retry after a partial failure does not upload already uploaded files again', async () => {
    const onSave = vi.fn().mockRejectedValueOnce(new Error('PATCH failed')).mockResolvedValueOnce(undefined);
    render(<EditPostModal post={post} isOpen onClose={vi.fn()} onSave={onSave} />);
    const a = sized(6 * MB, 'image/jpeg', 'a.jpg');
    const b = sized(7 * MB, 'image/jpeg', 'b.jpg');
    pick([a, b]);
    prepare.mockImplementation(async (f) => sized(2 * MB, 'image/jpeg', f.name));

    // 1st attempt: a uploaded, b loses the network
    uploadPostMedia
      .mockResolvedValueOnce({ url: 'https://cdn/a.jpg', mediaType: 'IMAGE' })
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    fireEvent.click(screen.getByRole('button', { name: 'posts.edit.save' }));
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(uploadPostMedia).toHaveBeenCalledTimes(2);

    // 2nd attempt: only b is uploaded; PATCH fails
    uploadPostMedia.mockResolvedValueOnce({ url: 'https://cdn/b.jpg', mediaType: 'IMAGE' });
    fireEvent.click(screen.getByRole('button', { name: 'posts.edit.save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(2));
    expect(uploadPostMedia).toHaveBeenCalledTimes(3);
    expect(uploadPostMedia.mock.calls[2][0].name).toBe('b.jpg');

    // 3rd attempt: nothing re-uploaded, payload has each file exactly once
    fireEvent.click(screen.getByRole('button', { name: 'posts.edit.save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(uploadPostMedia).toHaveBeenCalledTimes(3);
    expect(onSave.mock.calls[1][0].media.map((m) => m.url)).toEqual([
      post.media[0].url,
      'https://cdn/a.jpg',
      'https://cdn/b.jpg',
    ]);
    prepare.mockReset();
  });

  it('videos skip photo optimisation', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<EditPostModal post={post} isOpen onClose={vi.fn()} onSave={onSave} />);
    const video = sized(20 * MB, 'video/mp4', 'clip.mp4');
    pick([video]);
    uploadPostMedia.mockResolvedValueOnce({ url: 'https://cdn/v.mp4', mediaType: 'VIDEO' });
    fireEvent.click(screen.getByRole('button', { name: 'posts.edit.save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(prepare).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
    expect(uploadPostMedia.mock.calls[0][0]).toBe(video);
  });
});
