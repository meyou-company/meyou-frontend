import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const toastError = vi.fn();
const toastSuccess = vi.fn();
vi.mock('sonner', () => ({
  toast: { error: (...a) => toastError(...a), success: (...a) => toastSuccess(...a) },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key, opts) => (opts && opts.current ? `${key}:${opts.current}/${opts.total}` : key),
    i18n: { language: 'uk', resolvedLanguage: 'uk' },
  }),
}));


vi.mock('../../../Messages/MessagesNavBadge', () => ({ default: () => null }));
vi.mock('../../../Gifts/GiftInboxBadge', () => ({ default: () => null }));
vi.mock('../ProfilePostsFeed/ProfilePostsFeed', () => ({ default: () => null }));
vi.mock('../../../Stories/StoryViewerModalGate', () => ({ default: () => null }));
vi.mock('../../../Stories/StoryUploadModal', () => ({ default: () => null }));
vi.mock('../ProfileVipFriendAvatar', () => ({ default: () => null }));
vi.mock('../ProfileInfoPanel/ProfileInfoPanel', () => ({ default: () => null }));
vi.mock('../../../Presence/OnlineStatus', () => ({ default: () => null }));
vi.mock('../../../UserAvatar/UserAvatar', () => ({ default: () => null }));
vi.mock('../../../UserAvatar/MobileVipPhotoLightbox', () => ({ default: () => null }));
vi.mock('../../../AvatarCropModal/AvatarCropModal', () => ({ default: () => null }));
vi.mock('../../../EmojiPicker/EmojiPickerButton', () => ({ default: () => null }));
vi.mock('../../../Lunmeyo/LunmeyoDraftChips', () => ({ default: () => null }));
vi.mock('../../../../utils/isTouchAvatarUx', () => ({ useTouchAvatarUx: () => false }));
vi.mock('../../../../hooks/useProfileAuthorFeed', () => ({
  useProfileAuthorFeed: () => ({
    feedPosts: [],
    setFeedPosts: vi.fn(),
    feedLoading: false,
    feedError: null,
    feedActions: {},
    postsCount: 0,
  }),
}));
vi.mock('../../../../services/storiesApi', () => ({
  storiesApi: { getUserStories: vi.fn().mockResolvedValue([]) },
}));

const createPost = vi.fn();
vi.mock('../../../../services/postsApi', () => ({
  postsApi: { create: (...a) => createPost(...a) },
}));

const uploadPostMedia = vi.fn();
vi.mock('../../../../services/postImageUploadApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    isPostImageUploadEnabled: () => true,
    uploadPostMedia: (...a) => uploadPostMedia(...a),
  };
});

const prepare = vi.fn();
vi.mock('../../../../utils/postImageOptimize.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, preparePostImageForUpload: (...a) => prepare(...a) };
});

import ProfileHome from './ProfileHome';
import { api } from '../../../../services/api';
import { resetPostCreateGuard } from '../../../../utils/postCreateRecovery';
import { POST_IMAGE_ERROR, PostImageOptimizeError } from '../../../../utils/postImageOptimize.js';

const MB = 1024 * 1024;

function sized(size, type, name) {
  return new File([new Uint8Array(size)], name, { type, lastModified: size });
}

function deferred() {
  let resolve;
  const promise = new Promise((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function renderHome() {
  render(
    <MemoryRouter>
      <ProfileHome
        user={{ id: 'u1', firstName: 'Ann', username: 'ann' }}
        postsAuthorId="u1"
        loadSecondary={false}
        followingList={[]}
      />
    </MemoryRouter>,
  );
  fireEvent.click(document.querySelector('.postInputTrigger'));
}

function pickPhotos(files) {
  const input = document.querySelector('.createPostModal input[type="file"][accept*="image"]');
  fireEvent.change(input, { target: { files } });
}

const publishButton = () => document.querySelector('.createPostModal__publishBtn');

let originalCreate;
let originalRevoke;
/** What GET /posts/users/:id/posts returns (my newest posts on the "server"). */
let serverPosts;
let lookupOffline;
let apiGetSpy;
const lostResponse = () =>
  Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK', request: {} });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  originalCreate = URL.createObjectURL;
  originalRevoke = URL.revokeObjectURL;
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
  createPost.mockResolvedValue({ id: 'new', author: { id: 'u1' }, media: [] });
  serverPosts = [];
  lookupOffline = false;
  resetPostCreateGuard();
  const realGet = api.get.bind(api);
  apiGetSpy = vi.spyOn(api, 'get').mockImplementation(async (url, config) => {
    if (/^\/posts\/users\/[^/]+\/posts$/.test(url)) {
      if (lookupOffline) throw lostResponse();
      return { data: { items: [...serverPosts], total: serverPosts.length } };
    }
    return realGet(url, config);
  });
});

afterEach(() => {
  URL.createObjectURL = originalCreate;
  URL.revokeObjectURL = originalRevoke;
  vi.restoreAllMocks();
});

describe('ProfileHome create post — preview URLs (regression)', () => {
  it('keeps previews of files still in the draft alive; revokes on remove and unmount', () => {
    let n = 0;
    URL.createObjectURL = vi.fn(() => `blob:preview-${++n}`);
    const view = render(
      <MemoryRouter>
        <ProfileHome user={{ id: 'u1', username: 'ann' }} postsAuthorId="u1" loadSecondary={false} followingList={[]} />
      </MemoryRouter>,
    );
    fireEvent.click(document.querySelector('.postInputTrigger'));
    pickPhotos([sized(1 * MB, 'image/jpeg', 'a.jpg')]);
    pickPhotos([sized(2 * MB, 'image/jpeg', 'b.jpg')]);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();

    // close and reopen the composer: the draft and its previews survive
    fireEvent.click(document.querySelector('.createPostModal__cancelBtn'));
    fireEvent.click(document.querySelector('.postInputTrigger'));
    const srcs = [...document.querySelectorAll('.createPostModal img')]
      .map((i) => i.getAttribute('src'))
      .filter((s) => s?.startsWith('blob:'));
    expect(srcs).toEqual(['blob:preview-1', 'blob:preview-2']);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();

    fireEvent.click(document.querySelector('.createPostModal [aria-label="posts.create.removeMedia"]'));
    expect(URL.revokeObjectURL.mock.calls.map((c) => c[0])).toEqual(['blob:preview-1']);

    view.unmount();
    expect(URL.revokeObjectURL.mock.calls.map((c) => c[0])).toEqual(['blob:preview-1', 'blob:preview-2']);
  });
});

describe('ProfileHome create post — photo optimisation', () => {
  it('optimises each photo before upload with a status, then creates the post', async () => {
    renderHome();
    const p1 = sized(12 * MB, 'image/jpeg', 'a.jpg');
    const p2 = sized(3 * MB, 'image/webp', 'b.webp');
    pickPhotos([p1, p2]);

    const o1 = sized(4 * MB, 'image/jpeg', 'a.jpg');
    const o2 = sized(3 * MB, 'image/webp', 'b.webp');
    const first = deferred();
    prepare.mockImplementationOnce(() => first.promise).mockResolvedValueOnce(o2);
    uploadPostMedia
      .mockResolvedValueOnce({ url: 'https://cdn/a.jpg', mediaType: 'IMAGE' })
      .mockResolvedValueOnce({ url: 'https://cdn/b.webp', mediaType: 'IMAGE' });

    fireEvent.click(publishButton());

    await waitFor(() =>
      expect(publishButton().textContent).toBe('posts.create.optimizingPhoto:1/2'),
    );
    expect(publishButton().disabled).toBe(true);
    expect(document.querySelector('.createPostModal__progress').getAttribute('aria-live')).toBe(
      'polite',
    );
    expect(uploadPostMedia).not.toHaveBeenCalled();

    await act(async () => first.resolve(o1));

    await waitFor(() => expect(createPost).toHaveBeenCalledTimes(1));
    expect(prepare.mock.calls.map((c) => c[0])).toEqual([p1, p2]);
    expect(uploadPostMedia.mock.calls.map((c) => c[0])).toEqual([o1, o2]);
    expect(createPost.mock.calls[0][0].media).toEqual([
      { url: 'https://cdn/a.jpg', type: 'IMAGE', order: 0 },
      { url: 'https://cdn/b.webp', type: 'IMAGE', order: 1 },
    ]);
    expect(toastSuccess).toHaveBeenCalledWith('posts.toast.published', { description: undefined });
  });

  it('photos over 15 MB are refused on selection', () => {
    renderHome();
    pickPhotos([sized(16 * MB, 'image/jpeg', 'huge.jpg')]);
    expect(toastError).toHaveBeenCalledWith('posts.imageErrors.POST_IMAGE_TOO_LARGE_INPUT');
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(document.querySelectorAll('.createPostModal__mediaItem, .createPostModal img[src="blob:preview"]')).toHaveLength(0);
  });

  it('corrupted photo: localized error, no post created, draft kept, retry works', async () => {
    renderHome();
    const textarea = document.querySelector('.createPostModal textarea');
    fireEvent.change(textarea, { target: { value: 'My draft' } });
    pickPhotos([sized(9 * MB, 'image/jpeg', 'broken.jpg')]);

    prepare.mockRejectedValueOnce(new PostImageOptimizeError(POST_IMAGE_ERROR.DECODE_FAILED));
    fireEvent.click(publishButton());
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith('posts.imageErrors.POST_IMAGE_DECODE_FAILED', {
        description: 'posts.toast.draftKept',
      }),
    );
    expect(createPost).not.toHaveBeenCalled();
    expect(uploadPostMedia).not.toHaveBeenCalled();
    expect(document.querySelector('.createPostModal textarea').value).toBe('My draft');
    expect(publishButton().disabled).toBe(false);

    prepare.mockResolvedValueOnce(sized(2 * MB, 'image/jpeg', 'broken.jpg'));
    uploadPostMedia.mockResolvedValueOnce({ url: 'https://cdn/x.jpg', mediaType: 'IMAGE' });
    fireEvent.click(publishButton());
    await waitFor(() => expect(createPost).toHaveBeenCalledTimes(1));
  });

  it('partial upload + network loss: retry uploads only the missing file, no duplicates', async () => {
    renderHome();
    const a = sized(8 * MB, 'image/jpeg', 'a.jpg');
    const b = sized(9 * MB, 'image/jpeg', 'b.jpg');
    const c = sized(2 * MB, 'image/png', 'c.png');
    pickPhotos([a, b, c]);
    prepare.mockImplementation(async (f) => sized(1 * MB, f.type, f.name));
    uploadPostMedia
      .mockResolvedValueOnce({ url: 'https://cdn/a.jpg', mediaType: 'IMAGE' })
      .mockResolvedValueOnce({ url: 'https://cdn/b.jpg', mediaType: 'IMAGE' })
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));

    fireEvent.click(publishButton());
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(createPost).not.toHaveBeenCalled();

    // POST /posts fails once more after c is uploaded
    uploadPostMedia.mockResolvedValueOnce({ url: 'https://cdn/c.png', mediaType: 'IMAGE' });
    createPost.mockRejectedValueOnce(Object.assign(new Error('500'), { response: { status: 500 } }));
    fireEvent.click(publishButton());
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(2));
    expect(uploadPostMedia).toHaveBeenCalledTimes(4);
    expect(uploadPostMedia.mock.calls[3][0].name).toBe('c.png');

    fireEvent.click(publishButton());
    await waitFor(() => expect(createPost).toHaveBeenCalledTimes(2));
    expect(uploadPostMedia).toHaveBeenCalledTimes(4);
    expect(createPost.mock.calls[1][0].media).toEqual([
      { url: 'https://cdn/a.jpg', type: 'IMAGE', order: 0 },
      { url: 'https://cdn/b.jpg', type: 'IMAGE', order: 1 },
      { url: 'https://cdn/c.png', type: 'IMAGE', order: 2 },
    ]);
    prepare.mockReset();
  });

  it('network loss during upload keeps the draft; retry publishes', async () => {
    renderHome();
    pickPhotos([sized(7 * MB, 'image/jpeg', 'n.jpg')]);
    const optimised = sized(3 * MB, 'image/jpeg', 'n.jpg');
    prepare.mockResolvedValue(optimised);
    uploadPostMedia.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    fireEvent.click(publishButton());
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(toastError.mock.calls[0]).toEqual(['errors.NETWORK_ERROR', { description: 'posts.toast.draftKept' }]);
    expect(createPost).not.toHaveBeenCalled();
    expect(document.querySelector('.createPostModal')).not.toBeNull();

    uploadPostMedia.mockResolvedValueOnce({ url: 'https://cdn/n.jpg', mediaType: 'IMAGE' });
    fireEvent.click(publishButton());
    await waitFor(() => expect(createPost).toHaveBeenCalledTimes(1));
    expect(uploadPostMedia).toHaveBeenLastCalledWith(optimised, expect.anything());
  });
});

describe('ProfileHome create post — lost response after POST /posts (duplicate guard)', () => {
  const lookups = () =>
    apiGetSpy.mock.calls.filter(([url]) => /^\/posts\/users\/u1\/posts$/.test(url)).length;

  async function draftOnePhoto() {
    renderHome();
    pickPhotos([sized(7 * MB, 'image/jpeg', 'p.jpg')]);
    prepare.mockResolvedValue(sized(2 * MB, 'image/jpeg', 'p.jpg'));
    uploadPostMedia.mockResolvedValue({ url: 'https://cdn/p.jpg', mediaType: 'IMAGE' });
  }

  function typeText(value) {
    fireEvent.change(document.querySelector('.createPostModal textarea'), { target: { value } });
  }

  afterEach(() => {
    prepare.mockReset();
    uploadPostMedia.mockReset();
  });

  it('server saved the post but the response was lost → success, one POST, no duplicate', async () => {
    serverPosts = [{ id: 'old', author: { id: 'u1' }, media: [{ url: 'https://cdn/other.jpg' }] }];
    await draftOnePhoto();
    createPost.mockImplementationOnce(async () => {
      serverPosts.unshift({ id: 'srv', author: { id: 'u1' }, fullText: '\u200B', media: [{ url: 'https://cdn/p.jpg', order: 0 }] });
      throw lostResponse();
    });

    fireEvent.click(publishButton());
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('posts.toast.published', { description: undefined }));
    expect(createPost).toHaveBeenCalledTimes(1);
    expect(toastError).not.toHaveBeenCalled();
    expect(document.querySelector('.createPostModal')).toBeNull();
  });

  it('check also offline → error + draft kept; retry re-checks and does not POST again', async () => {
    await draftOnePhoto();
    createPost.mockImplementationOnce(async () => {
      serverPosts.unshift({ id: 'srv', author: { id: 'u1' }, media: [{ url: 'https://cdn/p.jpg', order: 0 }] });
      lookupOffline = true;
      throw lostResponse();
    });

    fireEvent.click(publishButton());
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(document.querySelector('.createPostModal')).not.toBeNull();

    lookupOffline = false;
    fireEvent.click(publishButton());
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('posts.toast.published', { description: undefined }));
    expect(createPost).toHaveBeenCalledTimes(1);
    expect(uploadPostMedia).toHaveBeenCalledTimes(1);
  });

  it('gateway 504 and the post really was not created → error, retry creates exactly one post', async () => {
    await draftOnePhoto();
    createPost.mockRejectedValueOnce(Object.assign(new Error('504'), { response: { status: 504 } }));

    fireEvent.click(publishButton());
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));

    fireEvent.click(publishButton());
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('posts.toast.published', { description: undefined }));
    expect(createPost).toHaveBeenCalledTimes(2);
  });

  it('definite rejection (4xx) → no check after POST', async () => {
    await draftOnePhoto();
    createPost.mockRejectedValueOnce(Object.assign(new Error('400'), { response: { status: 400 } }));
    fireEvent.click(publishButton());
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(lookups()).toBe(1); // only the snapshot taken before publishing
  });

  it('regression: re-publishing the same text right after an identical post is not blocked', async () => {
    // "Hello" was published a moment ago (newest post on the server, created just now).
    serverPosts = [{ id: 'earlier', author: { id: 'u1' }, fullText: 'Hello', media: [], createdAt: new Date().toISOString() }];
    renderHome();
    typeText('Hello');
    createPost.mockRejectedValueOnce(lostResponse()); // lost and NOT saved on the server

    fireEvent.click(publishButton());
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(toastSuccess).not.toHaveBeenCalled(); // the earlier identical post is not mistaken for this one

    fireEvent.click(publishButton());
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('posts.toast.published', { description: undefined }));
    expect(createPost).toHaveBeenCalledTimes(2);
  });

  it('snapshot unavailable (offline before publishing) → lost response is reported, never assumed published', async () => {
    renderHome();
    typeText('Offline start');
    lookupOffline = true;
    createPost.mockImplementationOnce(async () => {
      lookupOffline = false;
      serverPosts.unshift({ id: 'srv', author: { id: 'u1' }, fullText: 'Offline start', media: [] });
      throw lostResponse();
    });
    fireEvent.click(publishButton());
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(toastSuccess).not.toHaveBeenCalled();
  });
});

describe('ProfileHome — full name line', () => {
  it('shows the first and last name without a trailing dot', () => {
    render(
      <MemoryRouter>
        <ProfileHome
          user={{ id: 'u1', firstName: 'Ann', lastName: 'Lee', username: 'ann' }}
          postsAuthorId="u1"
          loadSecondary={false}
          followingList={[]}
        />
      </MemoryRouter>,
    );
    expect(document.querySelector('.bioName').textContent).toBe('Ann Lee');
  });
});
