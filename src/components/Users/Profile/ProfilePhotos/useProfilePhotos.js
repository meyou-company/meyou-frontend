import { useCallback, useEffect, useRef, useState } from "react";
import { postsApi } from "../../../../services/postsApi";
import { photosOfPost } from "./photoGallery";

const PAGE_SIZE = 20;
/** A page of posts may hold no photo at all: read on, but not endlessly in one request. */
const MAX_PAGES_PER_LOAD = 5;
const INITIAL = {
  status: "loading",
  photos: [],
  error: null,
  hasMore: false,
  loadingMore: false,
  loadMoreFailed: false,
};

const statusOf = (err) => {
  if (err?.response?.status === 404) return "notFound";
  if (err?.response?.data?.code === "USER_BLOCKED") return "blocked";
  return "error";
};

/**
 * Photos of a user's own posts, newest first, page by page without a limit. One request at a time; answers for
 * another user or after leaving the page are dropped.
 */
export function useProfilePhotos(userId) {
  const [state, setState] = useState(INITIAL);
  const request = useRef(0);
  const loading = useRef(false);
  const nextPage = useRef(1);
  /** Posts deleted here since the last page: the server's pages have moved up by them. */
  const deletedPosts = useRef(0);

  const load = useCallback(
    async (first) => {
      const id = ++request.current;
      const live = () => id === request.current;
      loading.current = true;
      if (first) {
        nextPage.current = 1;
        deletedPosts.current = 0;
        setState(INITIAL);
      } else {
        setState((s) => ({ ...s, loadingMore: true, loadMoreFailed: false }));
      }
      const deleted = deletedPosts.current;
      let page = Math.max(1, nextPage.current - Math.ceil(deleted / PAGE_SIZE));
      try {
        const fresh = [];
        let hasMore = true;
        for (let i = 0; i < MAX_PAGES_PER_LOAD && hasMore && !fresh.length; i += 1) {
          const res = await postsApi.listByAuthorPage(userId, { page, limit: PAGE_SIZE, view: "photos" });
          if (!live()) return;
          fresh.push(...res.items.flatMap(photosOfPost));
          hasMore = res.hasMore;
          page += 1;
        }
        nextPage.current = page;
        deletedPosts.current -= deleted;
        setState((s) => {
          const photos = first ? [] : [...s.photos];
          const known = new Set(photos.map((photo) => photo.id));
          for (const photo of fresh) {
            if (!known.has(photo.id)) photos.push(photo);
            known.add(photo.id);
          }
          return { ...INITIAL, status: "ready", photos, hasMore };
        });
      } catch (error) {
        if (!live()) return;
        const status = statusOf(error);
        setState((s) =>
          first || status !== "error"
            ? { ...INITIAL, status, error }
            : { ...s, loadingMore: false, loadMoreFailed: true, error },
        );
      } finally {
        if (live()) loading.current = false;
      }
    },
    [userId],
  );

  useEffect(() => {
    if (userId) load(true);
    return () => {
      request.current += 1;
    };
  }, [load, userId]);

  const loadMore = useCallback(() => {
    if (!loading.current) load(false);
  }, [load]);
  const reload = useCallback(() => load(true), [load]);
  const update = useCallback((change) => {
    setState((s) => ({ ...s, photos: change(s.photos) }));
  }, []);
  const postDeleted = useCallback(() => {
    deletedPosts.current += 1;
  }, []);

  return { ...state, loadMore, reload, update, postDeleted };
}
