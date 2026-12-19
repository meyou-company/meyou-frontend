import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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

import ProfileHome from './ProfileHome';
import { useAuthStore } from '../../../../zustand/useAuthStore';
import { usePostComposerTransferStore as transfer } from '../../../../zustand/usePostComposerTransferStore';

const home = () => (
  <MemoryRouter>
    <ProfileHome user={{ id: 'u1', username: 'ann' }} postsAuthorId="u1" loadSecondary={false} followingList={[]} />
  </MemoryRouter>
);
const editor = () => document.querySelector('.createPostModal textarea');
const offer = (text) => act(() => transfer.getState().offerText(text));
const K = 'lunaAssistant.creations.transfer';

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ user: { id: 'u1' } });
  transfer.setState({ offer: null });
});

describe('ProfileHome — a draft from the Luna assistant', () => {
  it('opens the editor with the text, once, and publishes nothing', () => {
    transfer.getState().offerText('From Luna');
    render(home());
    expect(editor().value).toBe('From Luna');
    expect(transfer.getState().offer).toBeNull();
    expect(createPost).not.toHaveBeenCalled();
  });

  it('asks before it replaces text that is already there', () => {
    render(home());
    fireEvent.click(document.querySelector('.postInputTrigger'));
    fireEvent.change(editor(), { target: { value: 'My own text' } });
    fireEvent.click(document.querySelector('.createPostModal__cancelBtn'));

    offer('From Luna');
    expect(editor().value).toBe('My own text');
    fireEvent.click(screen.getByText(`${K}.cancel`));
    expect(editor().value).toBe('My own text');

    offer('From Luna');
    fireEvent.click(screen.getByText(`${K}.confirm`));
    expect(editor().value).toBe('From Luna');
    expect(screen.queryByText(`${K}.title`)).toBeNull();
    expect(createPost).not.toHaveBeenCalled();
  });

  it('never shows the draft of another account', () => {
    transfer.getState().offerText('From Luna');
    useAuthStore.setState({ user: { id: 'u2' } });
    expect(transfer.getState().offer).toBeNull();
    transfer.setState({ offer: { userId: 'u2', text: 'Not mine' } });
    render(home());
    expect(editor()).toBeNull();
  });
});
