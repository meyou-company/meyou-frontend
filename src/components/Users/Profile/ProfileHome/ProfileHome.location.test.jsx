import { cleanup, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key) => key, i18n: { language: 'uk', resolvedLanguage: 'uk' } }),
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

import ProfileHome from './ProfileHome';

afterEach(cleanup);

it.each([
  [{ city: 'Kyiv', country: 'Ukraine' }, 'Kyiv, Ukraine'],
  [{ city: 'Kyiv' }, 'Kyiv'],
  [{ country: 'Ukraine' }, 'Ukraine'],
])('shows the location without a trailing dot: %o', (place, text) => {
  const { container } = render(
    <MemoryRouter>
      <ProfileHome user={{ id: 'u1', username: 'anna', ...place }} />
    </MemoryRouter>,
  );
  expect(container.querySelector('.bioLocation').textContent).toBe(text);
});
