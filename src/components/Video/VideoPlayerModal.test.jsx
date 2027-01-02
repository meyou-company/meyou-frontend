import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key) => key, i18n: { language: 'en' } }),
}));
vi.mock('../../hooks/useVideoViewRegistration', () => ({ useVideoViewRegistration: () => {} }));
vi.mock('../../music/useMediaSoundElement', () => ({ useMediaSoundElement: () => () => {} }));
vi.mock('../../utils/videoThumbnail', () => ({ resolveVideoCardThumbnail: () => Promise.resolve(undefined) }));

import VideoPlayerModal from './VideoPlayerModal';

beforeAll(() => {
  window.matchMedia ??= () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  window.HTMLMediaElement.prototype.play = () => Promise.resolve();
  window.HTMLMediaElement.prototype.pause = () => {};
});

const video = {
  id: 'v1',
  videoUrl: 'https://example.test/v1.mp4',
  title: 'Clip',
  name: 'Anna Friend',
  authorId: 'author-1',
  authorUsername: 'anna',
  likes: 7,
  isLikedByMe: false,
  isSavedByMe: true,
};

function renderModal(props = {}) {
  return render(
    <VideoPlayerModal
      video={video}
      isOpen
      onClose={() => {}}
      currentUserId="me"
      onFollowAuthor={vi.fn()}
      onOpenAuthor={vi.fn()}
      onToggleLike={vi.fn()}
      onToggleSave={vi.fn()}
      {...props}
    />
  );
}

describe('VideoPlayerModal action rail', () => {
  it('keeps avatar, like and save in one rail, in that order', () => {
    const { container } = renderModal();
    const rail = container.querySelector('.videoPlayerModal__rail');
    const children = [...rail.children].map((el) => el.className.split(' ')[0]);
    expect(children).toEqual([
      'videoPlayerModal__railAuthor',
      'videoPlayerModal__action',
      'videoPlayerModal__action',
    ]);
  });

  it('puts the like counter under the heart disc and marks active state', () => {
    const { container } = renderModal();
    const like = screen.getByRole('button', { name: 'videoUi.like' });
    const parts = [...like.children].map((el) => el.className);
    expect(parts).toEqual(['videoPlayerModal__actionDisc', 'videoPlayerModal__actionCount']);
    expect(like.textContent).toBe('7');
    expect(like.getAttribute('aria-pressed')).toBe('false');

    const save = screen.getByRole('button', { name: 'videoUi.unsave' });
    expect(save.classList.contains('active')).toBe(true);
    expect(save.getAttribute('aria-pressed')).toBe('true');
    expect(save.querySelector('.videoPlayerModal__actionCount')).toBeNull();
    expect(container.querySelectorAll('.videoPlayerModal__actionDisc')).toHaveLength(2);
  });

  it('calls the existing handlers unchanged', () => {
    const onToggleLike = vi.fn();
    const onToggleSave = vi.fn();
    const onFollowAuthor = vi.fn();
    const onOpenAuthor = vi.fn();
    const { container } = renderModal({ onToggleLike, onToggleSave, onFollowAuthor, onOpenAuthor });

    fireEvent.click(screen.getByRole('button', { name: 'videoUi.like' }));
    fireEvent.click(screen.getByRole('button', { name: 'videoUi.unsave' }));
    fireEvent.click(container.querySelector('.videoPlayerModal__followPlus'));
    fireEvent.click(screen.getByRole('button', { name: 'videoUi.openAuthor' }));

    expect(onToggleLike).toHaveBeenCalledWith(expect.anything(), video);
    expect(onToggleSave).toHaveBeenCalledWith(expect.anything(), video);
    expect(onFollowAuthor).toHaveBeenCalledWith(expect.anything(), video);
    expect(onOpenAuthor).toHaveBeenCalledWith('anna');
  });

  it('shows «+» only when the author can be followed', () => {
    const { container, rerender } = renderModal();
    expect(container.querySelector('.videoPlayerModal__followPlus')).not.toBeNull();

    rerender(
      <VideoPlayerModal video={video} isOpen onClose={() => {}} currentUserId="me" isAuthorFollowed onFollowAuthor={vi.fn()} />
    );
    expect(container.querySelector('.videoPlayerModal__followPlus')).toBeNull();

    rerender(<VideoPlayerModal video={video} isOpen onClose={() => {}} currentUserId="author-1" onFollowAuthor={vi.fn()} />);
    expect(container.querySelector('.videoPlayerModal__followPlus')).toBeNull();
  });

  it('does not render like/save buttons that have no handler (saved page viewer)', () => {
    const { container } = render(<VideoPlayerModal video={video} isOpen onClose={() => {}} currentUserId="me" />);
    expect(container.querySelector('.videoPlayerModal__action')).toBeNull();
    expect(container.querySelector('.videoPlayerModal__followPlus')).toBeNull();
    expect(screen.getByRole('button', { name: 'videoUi.openAuthor' }).disabled).toBe(true);
  });

  it('sizes the player to the video ratio once metadata is known', () => {
    const { container } = renderModal();
    const player = container.querySelector('.videoPlayerModal__player');
    expect(player.dataset.fit).toBe('cover');

    Object.defineProperty(player, 'videoWidth', { value: 640, configurable: true });
    Object.defineProperty(player, 'videoHeight', { value: 360, configurable: true });
    fireEvent.loadedMetadata(player);

    expect(player.style.getPropertyValue('--video-ratio')).toBe(String(640 / 360));
    expect(player.dataset.fit).toBe('contain');
  });

  it('offers no like where the server refuses it (blocked by the author, paid VIP access remains)', () => {
    renderModal();
    expect(screen.getByLabelText('videoUi.like')).toBeTruthy();
    document.body.innerHTML = '';
    renderModal({ video: { ...video, canLike: false } });
    expect(screen.queryByLabelText('videoUi.like')).toBeNull();
  });
});
