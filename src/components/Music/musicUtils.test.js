import { describe, expect, it } from 'vitest';
import {
  filterTracksByQuery,
  formatTrackDuration,
  tracksForTab,
  tracksWithTag,
} from './musicUtils';

describe('musicUtils', () => {
  it('formats duration', () => {
    expect(formatTrackDuration(204)).toBe('3:24');
    expect(formatTrackDuration(65)).toBe('1:05');
  });

  it('filters by title artist album', () => {
    const tracks = [
      { id: '1', title: 'Alpha', artist: 'One', album: 'X' },
      { id: '2', title: 'Beta', artist: 'Two', album: 'Y' },
    ];
    expect(filterTracksByQuery(tracks, 'two')).toHaveLength(1);
    expect(filterTracksByQuery(tracks, 'y')).toHaveLength(1);
  });

  it('filters tab collections', () => {
    const tracks = [
      { id: '1', inLibrary: true, isOwn: false, isLiked: false },
      { id: '2', inLibrary: false, isOwn: true, isLiked: false },
    ];
    expect(tracksForTab(tracks, 'myMusic')).toHaveLength(1);
    expect(tracksForTab(tracks, 'myUploads')).toHaveLength(1);
  });

  it('filters by tag', () => {
    const tracks = [
      { id: '1', tags: ['popular'] },
      { id: '2', tags: [] },
    ];
    expect(tracksWithTag(tracks, 'popular')).toHaveLength(1);
  });
});