/**
 * Build a single-story group for StoryViewerModalGate from API open payload.
 */
export function buildStoryViewerGroupFromOpen(openPayload, fallbackAuthor = {}) {
  if (!openPayload?.available || !openPayload.story) return null;

  const apiAuthor = openPayload.author || {};
  const author = {
    id: apiAuthor.id || fallbackAuthor?.id,
    username: apiAuthor.username || fallbackAuthor?.username || '',
    name:
      [apiAuthor.firstName, apiAuthor.lastName].filter(Boolean).join(' ').trim() ||
      fallbackAuthor?.name ||
      '',
    firstName: apiAuthor.firstName || '',
    lastName: apiAuthor.lastName || '',
    avatarUrl: apiAuthor.avatarUrl || fallbackAuthor?.avatarUrl || null,
  };

  const story = openPayload.story;
  const mediaType = String(story.mediaType || 'IMAGE').toLowerCase();

  return {
    author,
    stories: [
      {
        id: story.id,
        storyId: story.id,
        mediaUrl: story.mediaUrl,
        mediaType: mediaType === 'video' ? 'video' : 'image',
        text: story.text || '',
        createdAt: story.createdAt,
        expiresAt: story.expiresAt,
        author,
        authorId: story.authorId || author.id,
      },
    ],
  };
}