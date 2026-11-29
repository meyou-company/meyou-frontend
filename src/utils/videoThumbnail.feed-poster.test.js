import { describe, expect, it } from 'vitest';
import {
  buildCloudinaryVideoThumbnail,
  resolveFeedVideoPosterUrl,
} from './videoThumbnail';

const CLOUD_VIDEO =
  'https://res.cloudinary.com/demo/video/upload/v123/meyou/posts/clip.mp4';

describe('resolveFeedVideoPosterUrl', () => {
  it('builds wider poster transform for prioritized feed LCP', () => {
    const poster = resolveFeedVideoPosterUrl(CLOUD_VIDEO, null, { prioritized: true });
    expect(poster).toContain('w_840');
    expect(poster).not.toContain(CLOUD_VIDEO);
    expect(poster).toMatch(/\.jpg$/);
  });

  it('uses explicit thumbnail when provided', () => {
    const thumb = 'https://cdn.example/thumb.jpg';
    expect(resolveFeedVideoPosterUrl(CLOUD_VIDEO, thumb, { prioritized: true })).toBe(thumb);
  });

  it('buildCloudinaryVideoThumbnail accepts custom width', () => {
    const url = buildCloudinaryVideoThumbnail(CLOUD_VIDEO, 1, 420);
    expect(url).toContain('w_420');
    expect(url).toContain('f_auto');
  });
});