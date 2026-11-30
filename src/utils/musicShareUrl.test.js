import { describe, expect, it } from 'vitest';
import {
  buildMusicPlaylistSharePath,
  buildMusicPlaylistShareUrl,
  buildMusicTrackSharePath,
  buildMusicTrackShareUrl,
} from './musicShareUrl';

describe('musicShareUrl', () => {
  it('builds track deep link without secrets', () => {
    const path = buildMusicTrackSharePath('lunmeyo', 'abc-123');
    expect(path).toBe('/music/track/lunmeyo/abc-123');
    const url = buildMusicTrackShareUrl('lunmeyo', 'abc-123');
    expect(url).toContain('/music/track/lunmeyo/abc-123');
    expect(url).not.toMatch(/token|jwt|cloudinary/i);
  });

  it('encodes provider and id', () => {
    const path = buildMusicTrackSharePath('audius', 'track/with space');
    expect(path).toContain(encodeURIComponent('track/with space'));
  });

  it('builds playlist deep link', () => {
    expect(buildMusicPlaylistSharePath('pl-1')).toBe('/music/playlist/pl-1');
    expect(buildMusicPlaylistShareUrl('pl-1')).toContain('/music/playlist/pl-1');
  });
});