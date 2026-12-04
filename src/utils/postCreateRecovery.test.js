import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const apiGet = vi.fn();
vi.mock('../services/api', () => ({
  api: { get: (...a) => apiGet(...a) },
}));

import {
  SNAPSHOT_LIMIT,
  UNCERTAIN_TTL_MS,
  createPostOnce,
  findJustPublishedPost,
  isAmbiguousCreateFailure,
  resetPostCreateGuard,
  snapshotMyPostIds,
} from './postCreateRecovery';

const ME = 'u1';
const lost = () =>
  Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK', request: {} });
const status = (code) => Object.assign(new Error(String(code)), { response: { status: code } });
const post = (id, extra = {}) => ({ id, author: { id: ME }, fullText: 'Hi', media: [], ...extra });

/** Server list of my newest posts; mutate `server` to simulate what the backend holds. */
let server;
let offline;
beforeEach(() => {
  server = [];
  offline = false;
  apiGet.mockReset();
  apiGet.mockImplementation(async () => {
    if (offline) throw lost();
    return { data: { items: [...server], total: server.length } };
  });
  resetPostCreateGuard();
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('isAmbiguousCreateFailure', () => {
  it('no response / timeout / 5xx are ambiguous; 4xx and non-HTTP errors are not', () => {
    expect(isAmbiguousCreateFailure(lost())).toBe(true);
    expect(isAmbiguousCreateFailure({ isAxiosError: true, code: 'ECONNABORTED' })).toBe(true);
    expect(isAmbiguousCreateFailure(status(502))).toBe(true);
    expect(isAmbiguousCreateFailure(status(400))).toBe(false);
    expect(isAmbiguousCreateFailure(status(429))).toBe(false);
    expect(isAmbiguousCreateFailure(new Error('boom'))).toBe(false);
  });
});

describe('snapshotMyPostIds', () => {
  it('reads my newest posts from the author route only (no global-feed fallback)', async () => {
    server = [post('a'), post('b')];
    expect([...(await snapshotMyPostIds(ME))]).toEqual(['a', 'b']);
    expect(apiGet).toHaveBeenCalledWith('/posts/users/u1/posts', {
      params: { page: 1, limit: SNAPSHOT_LIMIT },
    });
    offline = true;
    expect(await snapshotMyPostIds(ME)).toBeNull();
    expect(apiGet).toHaveBeenCalledTimes(2);
  });
});

describe('findJustPublishedPost', () => {
  it('matches only a post outside the snapshot with the same text, location and media URLs', async () => {
    const input = {
      fullText: 'Hi',
      location: 'Kyiv',
      media: [
        { url: 'u/2', order: 1 },
        { url: 'u/1', order: 0 },
      ],
    };
    const same = [
      { url: 'u/1', order: 0 },
      { url: 'u/2', order: 1 },
    ];
    server = [
      post('old', { location: 'Kyiv', media: same }),
      post('otherLoc', { location: 'Lviv', media: same }),
      post('reorder', {
        location: 'Kyiv',
        media: [
          { url: 'u/2', order: 0 },
          { url: 'u/1', order: 1 },
        ],
      }),
      post('repost', { location: 'Kyiv', originalPostId: 'x', media: same }),
      post('foreign', { location: 'Kyiv', author: { id: 'u2' }, media: same }),
      post('new', { location: 'Kyiv', media: same }),
    ];
    const found = await findJustPublishedPost(ME, input, new Set(['old']));
    expect(found?.id).toBe('new');
  });

  it('ZWSP placeholder text equals an empty / null stored text; no snapshot → never a match', async () => {
    server = [post('z', { fullText: null, media: [{ url: 'u/1' }] })];
    const input = { fullText: '\u200B', media: [{ url: 'u/1', order: 0 }] };
    expect((await findJustPublishedPost(ME, input, new Set()))?.id).toBe('z');
    expect(await findJustPublishedPost(ME, input, null)).toBeNull();
  });

  it('throws when the list cannot be read (caller distinguishes "offline" from "not created")', async () => {
    offline = true;
    await expect(findJustPublishedPost(ME, { fullText: 'Hi', media: [] }, new Set())).rejects.toThrow();
  });
});

describe('createPostOnce', () => {
  const input = { fullText: 'Hi', media: [] };

  it('regression: re-publishing the same text right after an identical post is NOT blocked (no time window)', async () => {
    // An identical text-only post was published seconds ago — it is in the snapshot.
    server = [post('earlier', { createdAt: new Date().toISOString() })];
    const create = vi.fn(async () => {
      throw lost(); // response lost and the server did NOT create anything this time
    });
    await expect(createPostOnce(ME, input, { snapshot: snapshotMyPostIds(ME), create })).rejects.toMatchObject({
      code: 'ERR_NETWORK',
    });
    expect(create).toHaveBeenCalledTimes(1);

    const create2 = vi.fn(async () => {
      const p = post('second');
      server.unshift(p);
      return p;
    });
    const out = await createPostOnce(ME, input, { snapshot: snapshotMyPostIds(ME), create: create2 });
    expect(out.id).toBe('second');
    expect(create2).toHaveBeenCalledTimes(1);
  });

  it('regression: same text published twice in a row (both succeed) → two posts', async () => {
    let n = 0;
    const create = vi.fn(async () => {
      n += 1;
      const p = post(`p${n}`);
      server.unshift(p);
      return p;
    });
    await createPostOnce(ME, input, { snapshot: snapshotMyPostIds(ME), create });
    await createPostOnce(ME, input, { snapshot: snapshotMyPostIds(ME), create });
    expect(create).toHaveBeenCalledTimes(2);
    expect(server.map((p) => p.id)).toEqual(['p2', 'p1']);
  });

  it('lost response after the server saved the post → the saved post is returned, no second POST', async () => {
    const create = vi.fn(async () => {
      server.unshift(post('saved'));
      throw lost();
    });
    const out = await createPostOnce(ME, input, { snapshot: snapshotMyPostIds(ME), create });
    expect(out.id).toBe('saved');
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('still offline during the check → error; next attempt re-checks against the ORIGINAL snapshot', async () => {
    const create = vi.fn(async () => {
      server.unshift(post('saved'));
      offline = true;
      throw lost();
    });
    await expect(createPostOnce(ME, input, { snapshot: snapshotMyPostIds(ME), create })).rejects.toMatchObject({
      code: 'ERR_NETWORK',
    });

    offline = false;
    const retryCreate = vi.fn();
    // the fresh snapshot already contains "saved": it must not be used for this check
    const out = await createPostOnce(ME, input, { snapshot: snapshotMyPostIds(ME), create: retryCreate });
    expect(out.id).toBe('saved');
    expect(retryCreate).not.toHaveBeenCalled();
  });

  it('changed draft content after an uncertain attempt → the old snapshot is not reused', async () => {
    const create = vi.fn(async () => {
      offline = true;
      throw lost();
    });
    await expect(createPostOnce(ME, input, { snapshot: snapshotMyPostIds(ME), create })).rejects.toBeTruthy();
    offline = false;
    const create2 = vi.fn(async () => post('edited', { fullText: 'Hi!' }));
    const out = await createPostOnce(ME, { fullText: 'Hi!', media: [] }, { snapshot: snapshotMyPostIds(ME), create: create2 });
    expect(out.id).toBe('edited');
    expect(create2).toHaveBeenCalledTimes(1);
  });

  it('uncertain state expires after the TTL and is scoped to the user', async () => {
    let t = 0;
    const now = () => t;
    const create = vi.fn(async () => {
      offline = true;
      throw lost();
    });
    await expect(createPostOnce(ME, input, { snapshot: snapshotMyPostIds(ME), create, now })).rejects.toBeTruthy();
    offline = false;
    const other = vi.fn(async () => post('other-user', { author: { id: 'u2' } }));
    expect((await createPostOnce('u2', input, { snapshot: snapshotMyPostIds('u2'), create: other, now })).id).toBe(
      'other-user',
    );
    t = UNCERTAIN_TTL_MS + 1;
    const create2 = vi.fn(async () => post('after-ttl'));
    expect((await createPostOnce(ME, input, { snapshot: snapshotMyPostIds(ME), create: create2, now })).id).toBe(
      'after-ttl',
    );
    expect(create2).toHaveBeenCalledTimes(1);
  });

  it('no snapshot (it failed) → never treated as published, original error rethrown', async () => {
    offline = true;
    const snapshot = snapshotMyPostIds(ME);
    const create = vi.fn(async () => {
      offline = false;
      server.unshift(post('saved'));
      throw lost();
    });
    await expect(createPostOnce(ME, input, { snapshot, create })).rejects.toMatchObject({ code: 'ERR_NETWORK' });
  });

  it('4xx is a definite rejection: no lookup', async () => {
    const snapshot = snapshotMyPostIds(ME);
    await snapshot;
    apiGet.mockClear();
    const create = vi.fn(async () => {
      throw status(400);
    });
    await expect(createPostOnce(ME, input, { snapshot, create })).rejects.toMatchObject({
      response: { status: 400 },
    });
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('concurrent publish from another device: a media post never matches a foreign upload', async () => {
    const mine = { fullText: 'Hi', media: [{ url: 'cdn/mine.jpg', order: 0 }] };
    const create = vi.fn(async () => {
      server.unshift(post('other-device', { media: [{ url: 'cdn/other.jpg', order: 0 }] }));
      throw lost(); // my POST really never reached the server
    });
    await expect(createPostOnce(ME, mine, { snapshot: snapshotMyPostIds(ME), create })).rejects.toMatchObject({
      code: 'ERR_NETWORK',
    });
  });

  it('documented limit: identical text-only post from another device at the same moment matches', async () => {
    const create = vi.fn(async () => {
      server.unshift(post('other-device')); // same text, no media, created concurrently elsewhere
      throw lost(); // my POST never reached the server
    });
    const out = await createPostOnce(ME, input, { snapshot: snapshotMyPostIds(ME), create });
    expect(out.id).toBe('other-device'); // best-effort client check, not idempotency
  });
});
