import { describe, expect, it } from 'vitest';
import { audiencePayload } from './vipContentApi';
import { hasVipOnly } from '../utils/feedCache';
import { mapApiPostToFeedItem } from '../utils/mapApiPostToFeedItem';
import { mapApiVideosToCards } from '../utils/mapApiVideoToCard';

describe('VIP content on the client', () => {
  it('«by my settings» leaves the decision to the server', () => {
    expect(audiencePayload('DEFAULT')).toEqual({ visibility: 'PUBLIC' });
    expect(audiencePayload('PUBLIC')).toEqual({ visibility: 'PUBLIC', openToAll: true });
    expect(audiencePayload('VIP')).toEqual({ visibility: 'VIP' });
  });

  it('counts locked media of an open post and keeps no address', () => {
    const post = mapApiPostToFeedItem({
      id: 'p', fullText: 'x', media: [{ id: 'm', type: 'IMAGE', url: null, locked: true }],
    });
    expect(post).toMatchObject({ lockedMedia: 1, media: [] });
  });

  it('VIP content is not stored in the browser', () => {
    expect(hasVipOnly({ visibility: 'PUBLIC', media: [{ url: 'a' }] })).toBe(false);
    expect(hasVipOnly({ visibility: 'PUBLIC', media: [{ url: 'a', vipOnly: true }] })).toBe(true);
    expect(hasVipOnly({ visibility: 'PUBLIC', originalPost: { visibility: 'VIP' } })).toBe(true);
  });

  it('a locked video is a locked card', () => {
    const [card] = mapApiVideosToCards([{ id: 'v', title: '', videoUrl: null, accessLocked: true, visibility: 'VIP' }]);
    expect(card).toMatchObject({ locked: true, visibility: 'VIP' });
  });
});
