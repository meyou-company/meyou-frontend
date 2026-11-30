import { describe, expect, it } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCloudinaryImageSrc } from './useCloudinaryImageSrc';
import { CLOUDINARY_DISPLAY_PROFILE } from '../utils/cloudinaryDisplayProfiles';

const BASE =
  'https://res.cloudinary.com/demo/image/upload/v1/meyou/posts/x.jpg';

describe('useCloudinaryImageSrc', () => {
  it('exposes optimized src and falls back once to canonical', () => {
    const { result } = renderHook(() =>
      useCloudinaryImageSrc(BASE, CLOUDINARY_DISPLAY_PROFILE.FEED),
    );

    expect(result.current.src).not.toBe(BASE);
    expect(result.current.src).toContain('w_840');
    expect(result.current.canonical).toBe(BASE);

    act(() => {
      result.current.onError();
    });
    expect(result.current.src).toBe(BASE);

    act(() => {
      result.current.onError();
    });
    expect(result.current.src).toBe(BASE);
  });

  it('uses primarySrcWidth for LCP src instead of profile width', () => {
    const { result } = renderHook(() =>
      useCloudinaryImageSrc(BASE, CLOUDINARY_DISPLAY_PROFILE.FEED_MAIN, {
        primarySrcWidth: 525,
      }),
    );
    expect(result.current.src).toContain('w_525');
    expect(result.current.src).not.toContain('w_1200');
  });

  it('sizes Google avatar URLs via display profile', () => {
    const google = 'https://lh3.googleusercontent.com/a/x';
    const { result } = renderHook(() =>
      useCloudinaryImageSrc(google, CLOUDINARY_DISPLAY_PROFILE.AVATAR_SM),
    );
    expect(result.current.src).toBe(`${google}=s96-c`);
    expect(result.current.canonical).toBe(google);
  });
});