import { api } from '../services/api';

/**
 * Duplicate guard for POST /posts (same design as mobile M4.2 `createPostOnce`).
 *
 * POST /posts has no idempotency key: when the connection drops (or a proxy answers 5xx) after the
 * request was sent, the client cannot know whether the post was saved, and a blind retry would publish
 * it twice — the media registry (SEC-009) accepts already bound media URLs again for the same owner.
 *
 * This is a client-side best-effort check, NOT idempotency:
 * 1. before POST /posts the IDs of my newest posts are recorded (`snapshotMyPostIds`, started together
 *    with the uploads, waited for at most SNAPSHOT_WAIT_MS);
 * 2. after a network error / 5xx a post counts as "already created" only if it is NOT in that snapshot,
 *    is mine, is not a repost and has exactly the same text, location and media URLs. No clocks or time
 *    windows are used, so publishing the same text again on purpose is never blocked: the earlier post
 *    is in the snapshot;
 * 3. if the check itself cannot run (still offline), the snapshot is kept for this exact draft content
 *    (up to UNCERTAIN_TTL_MS): the next attempt first re-checks and sends POST only if nothing is found;
 * 4. no snapshot (its request failed / timed out) → nothing is ever treated as published: the original
 *    error is shown and the draft kept. A 4xx is a definite rejection and is never re-checked.
 *
 * Known limits (see the report): a post with identical text + location + media published at the same
 * moment from another device/tab can be mistaken for this one (practically only text-only posts:
 * media URLs are unique per upload); more than SNAPSHOT_LIMIT of my posts created between the snapshot
 * and the check push the lost post off the first page (it is then not found → error, a retry may
 * duplicate). Full guarantee needs a server-side idempotency key.
 */

export const SNAPSHOT_LIMIT = 20;
export const SNAPSHOT_WAIT_MS = 4000;
export const UNCERTAIN_TTL_MS = 10 * 60 * 1000;

/** @type {{ userId: string, key: string, before: Set<string>, at: number } | null} */
let uncertainCreate = null;

/**
 * True when the request may have reached the server and been applied: no HTTP response at all
 * (network loss, timeout, aborted) or a 5xx from a proxy/gateway/server.
 */
export function isAmbiguousCreateFailure(err) {
  if (!err || typeof err !== 'object') return false;
  const status = err.response?.status;
  if (typeof status === 'number') return status >= 500;
  return Boolean(
    err.isAxiosError || err.request || err.code === 'ECONNABORTED' || err.code === 'ERR_NETWORK',
  );
}

/** Media-only posts are stored with a zero-width space as text: compare without it. */
function plainText(text) {
  return String(text ?? '').replace(/\u200B/g, '').trim();
}

function plainLocation(location) {
  return String(location ?? '').trim();
}

function mediaUrlList(media) {
  return (Array.isArray(media) ? media : [])
    .map((m, index) => ({
      url: m?.url || m?.mediaUrl || m?.imageUrl || '',
      order: Number.isFinite(Number(m?.order)) ? Number(m.order) : index,
    }))
    .sort((a, b) => a.order - b.order)
    .map((m) => m.url);
}

function createKey(input) {
  return JSON.stringify([
    plainText(input.fullText),
    plainLocation(input.location),
    mediaUrlList(input.media),
  ]);
}

function isRepost(post) {
  return Boolean(post?.originalPostId ?? post?.original_post_id ?? post?.repostOfId ?? post?.originalPost);
}

/**
 * My newest posts (dedicated author route only — the global-feed fallback of postsApi could return an
 * incomplete list, and an incomplete snapshot would make an old identical post look new).
 */
async function fetchMyNewestPosts(userId) {
  const { data } = await api.get(`/posts/users/${encodeURIComponent(userId)}/posts`, {
    params: { page: 1, limit: SNAPSHOT_LIMIT },
  });
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.items)) return data.items;
  if (Array.isArray(data?.posts)) return data.posts;
  if (Array.isArray(data?.data)) return data.data;
  throw new Error('Unexpected posts list shape');
}

/** IDs of my newest posts right now; `null` when they cannot be read (dedupe is off for this publish). */
export async function snapshotMyPostIds(userId) {
  if (!userId) return null;
  try {
    const posts = await fetchMyNewestPosts(userId);
    return new Set(posts.map((p) => String(p?.id)));
  } catch {
    return null;
  }
}

/**
 * A post of mine that appeared after `before` with exactly this text, location and these media URLs.
 * Throws when the list cannot be read (offline); returns null without a snapshot.
 */
export async function findJustPublishedPost(userId, input, before) {
  if (!before || !userId) return null;
  const posts = await fetchMyNewestPosts(userId);
  const text = plainText(input.fullText);
  const location = plainLocation(input.location);
  const urls = mediaUrlList(input.media);
  return (
    posts.find((p) => {
      if (before.has(String(p?.id)) || isRepost(p)) return false;
      const authorId = p?.author?.id ?? p?.authorId;
      if (authorId != null && String(authorId) !== String(userId)) return false;
      if (plainText(p?.fullText) !== text) return false;
      if (plainLocation(p?.location) !== location) return false;
      const got = mediaUrlList(p?.media);
      return got.length === urls.length && got.every((u, i) => u === urls[i]);
    }) || null
  );
}

function withTimeout(promise, ms, fallback) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

/**
 * POST /posts at most once per draft content (best effort, see the module comment).
 * @param {string} userId current user (author)
 * @param {{ fullText: string, media: Array<{ url: string, order?: number }>, location?: string }} input
 * @param {{ snapshot: Promise<Set<string> | null>, create: () => Promise<object>, now?: () => number }} opts
 * @returns {Promise<object>} the created (or found) post; rethrows the original error otherwise
 */
export async function createPostOnce(userId, input, { snapshot, create, now = Date.now }) {
  const key = createKey(input);
  const pending =
    uncertainCreate &&
    uncertainCreate.userId === String(userId) &&
    uncertainCreate.key === key &&
    now() - uncertainCreate.at < UNCERTAIN_TTL_MS
      ? uncertainCreate
      : null;
  if (!pending) uncertainCreate = null;

  let before;
  if (pending) {
    // The previous attempt with this exact content ended with an unknown result: check first.
    const found = await findJustPublishedPost(userId, input, pending.before);
    if (found) {
      uncertainCreate = null;
      return found;
    }
    before = pending.before;
  } else {
    before = await withTimeout(snapshot, SNAPSHOT_WAIT_MS, null);
  }

  try {
    const post = await create();
    uncertainCreate = null;
    return post;
  } catch (err) {
    if (before && isAmbiguousCreateFailure(err)) {
      const found = await findJustPublishedPost(userId, input, before).catch(() => undefined);
      if (found) {
        uncertainCreate = null;
        console.info('[post-publish] create response lost, post found on server', { id: found.id });
        return found;
      }
      // undefined = could not check (offline): keep the snapshot for the next try; null = not created.
      uncertainCreate =
        found === undefined
          ? { userId: String(userId), key, before, at: pending?.at ?? now() }
          : null;
    } else {
      uncertainCreate = null;
    }
    throw err;
  }
}

/** Logout / account switch / tests. */
export function resetPostCreateGuard() {
  uncertainCreate = null;
}
