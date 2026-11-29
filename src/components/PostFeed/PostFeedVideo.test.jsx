import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PostFeedVideo from './PostFeedVideo';

vi.mock('../../hooks/useCloudinaryImageSrc', () => ({
  useCloudinaryImageSrc: () => ({ src: 'https://poster.example/p.jpg', onError: vi.fn() }),
}));

vi.mock('../../utils/videoThumbnail', () => ({
  resolveFeedVideoPosterUrl: () => 'https://poster.example/p.jpg',
}));

describe('PostFeedVideo', () => {
  it('starts at metadata preload until poster is validated', () => {
    render(
      <PostFeedVideo
        url="https://res.cloudinary.com/demo/video/upload/x.mp4"
        prioritize
      />,
    );
    const el = document.querySelector('video');
    expect(el).not.toBeNull();
    expect(el.getAttribute('preload')).toBe('metadata');
  });
});