import { describe, expect, it } from 'vitest';
import { getMusicShareFromMessage } from './musicMessageShare';

describe('getMusicShareFromMessage', () => {
  it('returns null for non-music messages', () => {
    expect(getMusicShareFromMessage({ type: 'TEXT', metadata: {} })).toBeNull();
  });

  it('extracts track card from metadata', () => {
    const block = getMusicShareFromMessage({
      type: 'MUSIC_SHARE',
      metadata: {
        musicShare: {
          track: { title: 'Song', provider: 'audius', externalTrackId: '1' },
        },
      },
    });
    expect(block?.track?.title).toBe('Song');
  });
});