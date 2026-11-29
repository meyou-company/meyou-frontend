import { describe, expect, it } from 'vitest';
import { googleAvatarDisplayUrl } from './googleAvatarDisplayUrl';

describe('googleAvatarDisplayUrl', () => {
  it('adds size suffix for Google profile photos', () => {
    const base = 'https://lh3.googleusercontent.com/a/photo';
    expect(googleAvatarDisplayUrl(base, 96)).toBe(`${base}=s96-c`);
  });

  it('replaces existing size suffix', () => {
    const url = 'https://lh3.googleusercontent.com/a/photo=s512';
    expect(googleAvatarDisplayUrl(url, 64)).toBe(
      'https://lh3.googleusercontent.com/a/photo=s64-c',
    );
  });

  it('returns non-Google URLs unchanged', () => {
    const cloudinary =
      'https://res.cloudinary.com/demo/image/upload/v1/meyou/avatars/u.jpg';
    expect(googleAvatarDisplayUrl(cloudinary, 96)).toBe(cloudinary);
  });
});