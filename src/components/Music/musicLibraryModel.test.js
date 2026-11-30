import { describe, expect, it } from 'vitest';
import { canStreamUiTrack } from './musicTrackModel';
import { mapLibraryItemToUi } from './musicLibraryModel';

describe('musicLibraryModel', () => {
  it('marks unavailable or blocked tracks as not playable', () => {
    const ui = mapLibraryItemToUi({
      externalTrackId: 'x',
      isFavorite: false,
      playbackAllowed: false,
      track: { externalId: 'x', title: 'T', artist: 'A', rightsStatus: 'unknown', isStreamable: true },
    });
    expect(canStreamUiTrack(ui)).toBe(false);
  });

  it('maps cleared track from library item', () => {
    const ui = mapLibraryItemToUi({
      externalTrackId: 'x',
      isFavorite: true,
      playbackAllowed: true,
      track: { externalId: 'x', title: 'T', artist: 'A', rightsStatus: 'cleared', isStreamable: true },
    });
    expect(ui.isLiked).toBe(true);
    expect(canStreamUiTrack(ui)).toBe(true);
  });
});