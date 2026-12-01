import { describe, expect, it } from 'vitest';
import { musicErrorToastOptions } from './musicErrorToast';

describe('musicErrorToastOptions', () => {
  it('stable id per music error code (same code replaces the visible toast)', () => {
    expect(musicErrorToastOptions('MUSIC_CATALOG_UNAVAILABLE')).toEqual({ id: 'music-error:MUSIC_CATALOG_UNAVAILABLE' });
    expect(musicErrorToastOptions('MUSIC_RIGHTS_BLOCKED')).toEqual({ id: 'music-error:MUSIC_RIGHTS_BLOCKED' });
  });

  it('non-music or missing codes keep default toasts', () => {
    expect(musicErrorToastOptions('VALIDATION_ERROR')).toBeUndefined();
    expect(musicErrorToastOptions(undefined)).toBeUndefined();
    expect(musicErrorToastOptions(null)).toBeUndefined();
  });
});
