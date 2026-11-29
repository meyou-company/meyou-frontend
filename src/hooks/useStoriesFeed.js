import { useCallback, useEffect, useRef, useState } from 'react';
import {
  STORY_CREATED_EVENT,
  STORY_DELETED_EVENT,
  STORY_REACTED_EVENT,
  STORY_REPLIED_EVENT,
  STORY_VIEWED_EVENT,
} from '../constants/storyEvents';
import { storiesApi } from '../services/storiesApi';
import { subscriptionsApi } from '../services/subscriptionsApi';
import { mergeFollowingIntoStoryGroups } from '../utils/storyFollowingState';

function normalizeStoriesFeedResponse(response) {
  if (Array.isArray(response)) return response;
  if (Array.isArray(response?.authors)) return response.authors;
  if (Array.isArray(response?.items)) return response.items;
  if (Array.isArray(response?.groups)) return response.groups;
  if (Array.isArray(response?.data?.authors)) return response.data.authors;
  if (Array.isArray(response?.data?.items)) return response.data.items;
  if (Array.isArray(response?.data?.groups)) return response.data.groups;
  return [];
}

function sortStoriesInGroups(normalized) {
  return normalized.map((group) => ({
    ...group,
    stories: [...(group?.stories || [])].sort(
      (a, b) => new Date(a?.createdAt || 0).getTime() - new Date(b?.createdAt || 0).getTime(),
    ),
  }));
}

async function loadFollowingFlags() {
  try {
    return await subscriptionsApi.getFollowing({ take: 200 });
  } catch (error) {
    console.error('[stories following state error]', error?.response?.data || error);
    return null;
  }
}

export function useStoriesFeed() {
  const [storiesGroups, setStoriesGroups] = useState([]);
  const [storiesLoading, setStoriesLoading] = useState(true);
  const [storiesError, setStoriesError] = useState(null);
  const loadRunIdRef = useRef(0);

  const loadStories = useCallback(async () => {
    const runId = ++loadRunIdRef.current;
    try {
      setStoriesLoading(true);
      setStoriesError(null);

      const feedPromise = storiesApi.getFeed();
      const followingPromise = loadFollowingFlags();

      const response = await feedPromise;
      if (runId !== loadRunIdRef.current) return;
      const normalized = sortStoriesInGroups(normalizeStoriesFeedResponse(response));
      setStoriesGroups(normalized);
      setStoriesLoading(false);

      const followingResponse = await followingPromise;
      if (runId !== loadRunIdRef.current) return;
      if (followingResponse !== null) {
        setStoriesGroups((prev) => mergeFollowingIntoStoryGroups(prev, followingResponse));
      }
    } catch (e) {
      if (runId !== loadRunIdRef.current) return;
      console.error('[stories feed error]', e?.response?.data || e);
      console.error('Stories feed failed', e);
      setStoriesError(e);
    } finally {
      if (runId === loadRunIdRef.current) {
        setStoriesLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadStories();
  }, [loadStories]);

  useEffect(() => {
    const reload = () => loadStories();
    const patchCounters = (event) => {
      const envelope = event?.detail || {};
      const storyId = envelope.storyId || envelope.id || envelope.story?.id;
      if (!storyId) return;

      setStoriesGroups((prev) =>
        prev.map((group) => ({
          ...group,
          stories: Array.isArray(group?.stories)
            ? group.stories.map((story) => {
                if (String(story?.id) !== String(storyId)) return story;
                const next = { ...story };
                if (typeof envelope.viewsCount === 'number') next.viewsCount = envelope.viewsCount;
                if (typeof envelope.repliesCount === 'number') next.repliesCount = envelope.repliesCount;
                if (typeof envelope.reactionsCount === 'number') next.reactionsCount = envelope.reactionsCount;
                if (typeof envelope.savesCount === 'number') next.savesCount = envelope.savesCount;
                return next;
              })
            : [],
        })),
      );
    };

    window.addEventListener(STORY_CREATED_EVENT, reload);
    window.addEventListener(STORY_DELETED_EVENT, reload);
    window.addEventListener(STORY_VIEWED_EVENT, patchCounters);
    window.addEventListener(STORY_REACTED_EVENT, patchCounters);
    window.addEventListener(STORY_REPLIED_EVENT, patchCounters);

    return () => {
      window.removeEventListener(STORY_CREATED_EVENT, reload);
      window.removeEventListener(STORY_DELETED_EVENT, reload);
      window.removeEventListener(STORY_VIEWED_EVENT, patchCounters);
      window.removeEventListener(STORY_REACTED_EVENT, patchCounters);
      window.removeEventListener(STORY_REPLIED_EVENT, patchCounters);
    };
  }, [loadStories]);

  return {
    storiesGroups,
    storiesLoading,
    storiesError,
    reloadStories: loadStories,
    setStoriesGroups,
  };
}