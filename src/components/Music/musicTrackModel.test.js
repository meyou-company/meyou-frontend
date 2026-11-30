import { describe, expect, it } from 'vitest';
import { canStreamUiTrack, mapApiTrackToUi } from './musicTrackModel';

describe('musicTrackModel', () => {
  it('maps API track to UI shape', () => {
    const ui = mapApiTrackToUi({
      id: 'a:1',
      externalId: 'ext-1',
      title: 'Title',
      artist: 'Artist',
      duration: 212,
      genre: 'pop',
      rightsStatus: 'unknown',
      isStreamable: true,
      artwork: { url: 'https://cdn.example/cover.jpg' },
    });
    expect(ui.id).toBe('ext-1');
    expect(ui.durationSec).toBe(212);
    expect(ui.artworkUrl).toContain('cover.jpg');
  });

  it('blocks playback unless rights are cleared', () => {
    expect(canStreamUiTrack({ externalId: 'x', rightsStatus: 'unknown', isStreamable: true })).toBe(false);
    expect(canStreamUiTrack({ externalId: 'x', rightsStatus: 'cleared', isStreamable: true })).toBe(true);
    expect(canStreamUiTrack({ externalId: 'x', rightsStatus: 'cleared', isStreamable: false })).toBe(false);
  });
});