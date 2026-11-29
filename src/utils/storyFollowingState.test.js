import { describe, expect, it } from 'vitest';
import { mergeFollowingIntoStoryGroups } from './storyFollowingState';

describe('mergeFollowingIntoStoryGroups', () => {
  it('leaves groups unchanged when following response is null', () => {
    const groups = [{ author: { id: 'a1' }, stories: [] }];
    expect(mergeFollowingIntoStoryGroups(groups, null)).toBe(groups);
  });

  it('sets amIFollowing from following list', () => {
    const groups = [
      { author: { id: 'a1', username: 'one' }, stories: [] },
      { author: { id: 'a2', username: 'two' }, stories: [] },
    ];
    const next = mergeFollowingIntoStoryGroups(groups, {
      data: { items: [{ id: 'a2' }] },
    });
    expect(next[0].author.amIFollowing).toBe(false);
    expect(next[0].isFollowingAuthor).toBe(false);
    expect(next[1].author.amIFollowing).toBe(true);
    expect(next[1].isFollowingAuthor).toBe(true);
  });
});