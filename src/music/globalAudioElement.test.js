import { describe, expect, it } from 'vitest';
import { getGlobalMusicAudio, isGlobalMusicAudio } from './globalAudioElement';

describe('globalAudioElement', () => {
  it('returns a single shared audio element', () => {
    const a = getGlobalMusicAudio();
    const b = getGlobalMusicAudio();
    expect(a).toBe(b);
    expect(isGlobalMusicAudio(a)).toBe(true);
  });
});