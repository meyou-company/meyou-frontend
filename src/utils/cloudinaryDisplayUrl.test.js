import { describe, expect, it } from 'vitest';
import {
  cloudinaryDisplaySrcSet,
  cloudinaryDisplayUrl,
  cloudinaryDisplayUrlForWidth,
  isOptimizablePublicCloudinaryImageUrl,
} from './cloudinaryDisplayUrl';
import { CLOUDINARY_DISPLAY_PROFILE } from './cloudinaryDisplayProfiles';

const BASE =
  'https://res.cloudinary.com/demo/image/upload/v1710000000/meyou/posts/550e8400-e29b-41d4-a716-446655440000.jpg';

describe('isOptimizablePublicCloudinaryImageUrl', () => {
  it('accepts public Cloudinary image upload URLs', () => {
    expect(isOptimizablePublicCloudinaryImageUrl(BASE)).toBe(true);
  });

  it('rejects signed delivery paths', () => {
    const signed =
      'https://res.cloudinary.com/demo/image/upload/s--abc--/v1/meyou/posts/x.jpg';
    expect(isOptimizablePublicCloudinaryImageUrl(signed)).toBe(false);
  });

  it('rejects token query strings', () => {
    expect(
      isOptimizablePublicCloudinaryImageUrl(`${BASE}?__cld_token__=abc`),
    ).toBe(false);
  });

  it('rejects authenticated delivery', () => {
    expect(
      isOptimizablePublicCloudinaryImageUrl(
        'https://res.cloudinary.com/demo/image/authenticated/s--x--/meyou/x.jpg',
      ),
    ).toBe(false);
  });

  it('rejects Google avatars', () => {
    expect(
      isOptimizablePublicCloudinaryImageUrl(
        'https://lh3.googleusercontent.com/a/abc',
      ),
    ).toBe(false);
  });

  it('rejects blob and local paths', () => {
    expect(isOptimizablePublicCloudinaryImageUrl('blob:https://x')).toBe(false);
    expect(isOptimizablePublicCloudinaryImageUrl('/home/icon.png')).toBe(false);
  });

  it('rejects gif and svg', () => {
    expect(
      isOptimizablePublicCloudinaryImageUrl(
        'https://res.cloudinary.com/demo/image/upload/meyou/x.gif',
      ),
    ).toBe(false);
    expect(
      isOptimizablePublicCloudinaryImageUrl(
        'https://res.cloudinary.com/demo/image/upload/meyou/x.svg',
      ),
    ).toBe(false);
  });

  it('rejects video delivery paths', () => {
    expect(
      isOptimizablePublicCloudinaryImageUrl(
        'https://res.cloudinary.com/demo/video/upload/meyou/x.mp4',
      ),
    ).toBe(false);
  });
});

describe('cloudinaryDisplayUrl', () => {
  it('adds f_auto,q_auto,c_limit,w_* for feed profile', () => {
    const out = cloudinaryDisplayUrl(BASE, CLOUDINARY_DISPLAY_PROFILE.FEED);
    expect(out).toContain('f_auto,q_auto,c_limit,w_840');
    expect(out).toContain('meyou/posts/550e8400-e29b-41d4-a716-446655440000.jpg');
    expect(out).toContain('v1710000000');
  });

  it('is idempotent on repeat calls', () => {
    const once = cloudinaryDisplayUrl(BASE, CLOUDINARY_DISPLAY_PROFILE.AVATAR_SM);
    const twice = cloudinaryDisplayUrl(once, CLOUDINARY_DISPLAY_PROFILE.AVATAR_SM);
    expect(twice).toBe(once);
  });

  it('does not mutate URLs that already include c_limit width transforms', () => {
    const pre =
      'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_840/v1/meyou/posts/x.jpg';
    expect(cloudinaryDisplayUrl(pre, CLOUDINARY_DISPLAY_PROFILE.FEED)).toBe(pre);
  });

  it('strips prior comma transforms before applying profile', () => {
    const withOld =
      'https://res.cloudinary.com/demo/image/upload/e_sharpen/v1/meyou/posts/x.jpg';
    const out = cloudinaryDisplayUrl(withOld, CLOUDINARY_DISPLAY_PROFILE.THUMB);
    expect(out).toContain('f_auto,q_auto,c_limit,w_480');
    expect(out).not.toContain('e_sharpen');
    expect(out).toContain('meyou/posts/x.jpg');
  });

  it('applies Google-supported size suffix for avatar profile', () => {
    const google = 'https://lh3.googleusercontent.com/a/photo';
    expect(cloudinaryDisplayUrl(google, CLOUDINARY_DISPLAY_PROFILE.AVATAR_SM)).toBe(
      `${google}=s96-c`,
    );
  });

  it('preserves query parameters on public URLs', () => {
    const withQuery = `${BASE}?foo=bar`;
    const out = cloudinaryDisplayUrl(
      withQuery,
      CLOUDINARY_DISPLAY_PROFILE.AVATAR_MD,
    );
    expect(out.endsWith('?foo=bar')).toBe(true);
  });

  it('builds width-specific and srcset URLs', () => {
    const at420 = cloudinaryDisplayUrlForWidth(BASE, 420);
    expect(at420).toContain('w_420');
    const set = cloudinaryDisplaySrcSet(BASE, [420, 840]);
    expect(set).toContain('420w');
    expect(set).toContain('840w');
    expect(set).toContain('w_420');
    expect(set).toContain('w_840');
  });

  it('handles unusual public_id segments', () => {
    const nested =
      'https://res.cloudinary.com/demo/image/upload/meyou/posts/folder%2fname.jpg';
    const out = cloudinaryDisplayUrl(nested, CLOUDINARY_DISPLAY_PROFILE.FEED);
    expect(out).toContain('folder%2fname.jpg');
    expect(out).toContain('w_840');
  });
});