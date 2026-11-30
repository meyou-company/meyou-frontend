import { describe, expect, it, beforeEach } from 'vitest';
import {
  FIRST_PAGE_FEED_CACHE_KEY,
  readFirstPageFeedCache,
  writeFirstPageFeedCache,
  clearFirstPageFeedCache,
} from './feedCache';

const POST = {
  id: 'p1',
  authorId: 'a1',
  author: { id: 'a1', username: 'u' },
};

describe('readFirstPageFeedCache viewer scope', () => {
  beforeEach(() => {
    clearFirstPageFeedCache();
    localStorage.clear();
  });

  it('returns empty when cached viewer differs', () => {
    writeFirstPageFeedCache([POST], 'user-a');
    expect(readFirstPageFeedCache('user-b')).toEqual([]);
    expect(readFirstPageFeedCache('user-a')).toHaveLength(1);
  });

  it('rejects legacy array cache without viewer id', () => {
    localStorage.setItem(FIRST_PAGE_FEED_CACHE_KEY, JSON.stringify([POST]));
    expect(readFirstPageFeedCache('user-a')).toEqual([]);
  });
});