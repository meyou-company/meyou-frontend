import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MUSIC_STREAM_CACHE_TTL_MS,
  canRefreshMusicStreamUrl,
  clearMusicStreamCache,
  getCachedMusicStreamUrl,
  markMusicStreamRefreshAttempt,
  setCachedMusicStreamUrl,
} from './musicStreamCache';

describe('musicStreamCache', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearMusicStreamCache();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('expires cache before 45 minutes', () => {
    setCachedMusicStreamUrl('track-1', 'https://cdn.example/a.mp3');
    expect(getCachedMusicStreamUrl('track-1')).toBe('https://cdn.example/a.mp3');
    vi.advanceTimersByTime(MUSIC_STREAM_CACHE_TTL_MS + 1);
    expect(getCachedMusicStreamUrl('track-1')).toBeNull();
  });

  it('limits refresh attempts', () => {
    expect(canRefreshMusicStreamUrl('t')).toBe(true);
    markMusicStreamRefreshAttempt('t');
    expect(canRefreshMusicStreamUrl('t')).toBe(false);
  });
});