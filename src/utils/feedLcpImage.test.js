import { describe, expect, it } from 'vitest';
import {
  CLOUDINARY_FEED_MAIN_SIZES_GRID,
  feedLcpPreloadHref,
  resolveFeedLcpSrcWidths,
  resolveFeedMainImageSizes,
  resolveFirstFeedImageUrl,
} from './feedLcpImage';

const CLOUDINARY_IMG =
  'https://res.cloudinary.com/demo/image/upload/v1/meyou/posts/x.jpg';

describe('feedLcpImage', () => {
  it('resolves first image from repost original', () => {
    const url = resolveFirstFeedImageUrl({
      originalPostId: 'o1',
      originalPost: {
        media: [{ type: 'IMAGE', url: CLOUDINARY_IMG, order: 0 }],
      },
    });
    expect(url).toBe(CLOUDINARY_IMG);
  });

  it('uses tighter sizes for embed grid main tile', () => {
    expect(
      resolveFeedMainImageSizes({ imageCount: 3, narrowMainTile: true }),
    ).toBe(CLOUDINARY_FEED_MAIN_SIZES_GRID);
    expect(
      resolveFeedMainImageSizes({ imageCount: 1, narrowMainTile: false }),
    ).toBeUndefined();
  });

  it('caps LCP srcSet widths for multi-image posts', () => {
    expect(resolveFeedLcpSrcWidths({ isLcpTile: true, imageCount: 3 })).toEqual(
      [280, 396, 525, 688],
    );
    expect(resolveFeedLcpSrcWidths({ isLcpTile: false, imageCount: 3 })).toBeNull();
  });

  it('builds preload href at mobile-friendly width', () => {
    const href = feedLcpPreloadHref(CLOUDINARY_IMG, 440);
    expect(href).toContain('w_525');
  });
});