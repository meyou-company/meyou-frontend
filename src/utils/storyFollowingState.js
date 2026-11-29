import { extractFollowingFromResponse } from './shareRecipients';

/**
 * Patch story feed groups with following flags after subscriptions load.
 * Skips groups when following data is unavailable (failed fetch).
 */
export function mergeFollowingIntoStoryGroups(groups, followingResponse) {
  if (!Array.isArray(groups) || groups.length === 0) return groups;
  if (!followingResponse) return groups;

  const followingIds = new Set(
    extractFollowingFromResponse(followingResponse)
      .map((user) => user?.id)
      .filter(Boolean)
      .map(String),
  );

  return groups.map((group) => {
    const author = group?.author || {};
    const authorId = author?.id || author?._id || group?.authorId;
    if (!authorId) return group;

    const isFollowingAuthor = followingIds.has(String(authorId));

    return {
      ...group,
      isFollowingAuthor,
      author: {
        ...author,
        amIFollowing: isFollowingAuthor,
      },
    };
  });
}