import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/giftsApi', () => ({ giftsApi: { send: vi.fn() } }));

import { giftsApi } from '../services/giftsApi';
import { dispatchAuthLogoutStarted } from '../utils/authEvents';
import { canRetryGiftJob, useGiftSendStore } from './useGiftSendStore';

const STORAGE_KEY = 'lunmeyo_gift_send';
const store = () => useGiftSendStore.getState();
const pair = (giftId, receiverId) => ({ giftId, receiverId, name: receiverId, nameKey: null, image: null });
const httpError = (status, code, details) =>
  Object.assign(new Error(`status ${status}`), { response: { status, data: { code, details }, headers: {} } });
const lost = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
const oldApi = () =>
  Object.assign(new Error('400'), {
    response: { status: 400, data: { code: 'VALIDATION_ERROR', message: ['property clientId should not exist'] } },
  });

let me;
const getUserId = () => me;
const calls = () => giftsApi.send.mock.calls.map(([body]) => body);
const statuses = () => store().jobs.map((j) => j.status);

/** Server with the production rule: one gift per key. `lose` answers are dropped after the gift was stored. */
function fakeServer({ lose = 0 } = {}) {
  const gifts = new Map();
  let left = lose;
  giftsApi.send.mockImplementation(async ({ giftId, receiverId, clientId }) => {
    const key = clientId ?? `none-${gifts.size}`;
    if (!gifts.has(key)) gifts.set(key, { id: `g${gifts.size + 1}`, giftId, receiverId });
    if (left > 0) {
      left -= 1;
      throw lost();
    }
    return gifts.get(key);
  });
  return gifts;
}

beforeEach(() => {
  vi.useFakeTimers();
  giftsApi.send.mockReset();
  store().reset();
  sessionStorage.clear();
  me = 'u1';
});

async function finish(promise) {
  await vi.runAllTimersAsync();
  return promise;
}

describe('keys', () => {
  it('one gift for one person has its own UUID; nothing is kept after a full success', async () => {
    fakeServer();
    const jobs = await finish(store().send([pair('a', 'x'), pair('a', 'y'), pair('b', 'x')], getUserId));
    const keys = calls().map((c) => c.clientId);
    expect(new Set(keys).size).toBe(3);
    keys.forEach((k) => expect(k).toMatch(/^[0-9a-f-]{36}$/));
    expect(jobs.map((j) => j.status)).toEqual(['sent', 'sent', 'sent']);
    expect(store().jobs).toEqual([]);
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('the same gift sent again on purpose is a new gift', async () => {
    const gifts = fakeServer();
    await finish(store().send([pair('a', 'x')], getUserId));
    await finish(store().send([pair('a', 'x')], getUserId));
    expect(gifts.size).toBe(2);
  });

  it('10 simultaneous identical sends: one request', async () => {
    const gifts = fakeServer();
    const all = Array.from({ length: 10 }, () => store().send([pair('a', 'x')], getUserId));
    await vi.runAllTimersAsync();
    expect((await Promise.all(all)).filter(Boolean)).toHaveLength(1);
    expect(giftsApi.send).toHaveBeenCalledTimes(1);
    expect(gifts.size).toBe(1);
  });

  it('10 simultaneous retries: one request with the first key', async () => {
    giftsApi.send.mockRejectedValueOnce(httpError(503, 'GIFTS_TEMPORARILY_UNAVAILABLE'));
    await finish(store().send([pair('a', 'x')], getUserId));
    fakeServer();
    const all = Array.from({ length: 10 }, () => store().retry(getUserId));
    await vi.runAllTimersAsync();
    await Promise.all(all);
    expect(calls()).toHaveLength(2);
    expect(calls()[1].clientId).toBe(calls()[0].clientId);
  });
});

describe('lost answer', () => {
  it('is repeated with the same key: one gift', async () => {
    const gifts = fakeServer({ lose: 2 });
    const jobs = await finish(store().send([pair('a', 'x')], getUserId));
    expect(new Set(calls().map((c) => c.clientId)).size).toBe(1);
    expect(calls()).toHaveLength(3);
    expect(gifts.size).toBe(1);
    expect(jobs[0].status).toBe('sent');
  });

  it.each([
    ['network', lost],
    ['500', () => httpError(500, 'INTERNAL_ERROR')],
    ['502 of a proxy', () => httpError(502)],
    ['408', () => httpError(408)],
    ['503 without the gift code', () => httpError(503)],
  ])('%s every time: unknown after three attempts, the rest is not sent, retry keeps the key', async (_n, error) => {
    giftsApi.send.mockImplementation(async () => {
      throw error();
    });
    await finish(store().send([pair('a', 'x'), pair('a', 'y')], getUserId));
    expect(calls()).toHaveLength(3);
    expect(statuses()).toEqual(['unknown', 'waiting']);
    const key = calls()[0].clientId;
    giftsApi.send.mockClear();
    fakeServer();
    await finish(store().retry(getUserId));
    expect(calls()[0].clientId).toBe(key);
    expect(calls()).toHaveLength(2);
  });

  it('closed and chosen again: the same key, so still one gift', async () => {
    const gifts = fakeServer({ lose: 3 });
    await finish(store().send([pair('a', 'x')], getUserId));
    expect(statuses()).toEqual(['unknown']);
    store().close();
    expect(store().jobs).toEqual([]);
    const jobs = await finish(store().send([pair('a', 'x')], getUserId));
    expect(jobs[0].status).toBe('sent');
    expect(gifts.size).toBe(1);
    expect(store().parked).toEqual([]);
  });

  it('400 after a lost answer does not prove that the gift was not made', async () => {
    giftsApi.send
      .mockRejectedValueOnce(lost())
      .mockRejectedValueOnce(httpError(400, 'GIFTS_PAYMENT_NOT_AVAILABLE'));
    await finish(store().send([pair('a', 'x')], getUserId));
    expect(statuses()).toEqual(['unknown']);
  });
});

describe('partial success', () => {
  it('retry sends only what can still be sent, with its own key', async () => {
    giftsApi.send.mockImplementation(async ({ receiverId }) => {
      if (receiverId === 'blocked') throw httpError(403, 'USER_BLOCKED');
      if (receiverId === 'y') throw httpError(503, 'GIFTS_TEMPORARILY_UNAVAILABLE');
      return { id: receiverId };
    });
    await finish(store().send([pair('a', 'x'), pair('a', 'blocked'), pair('a', 'y'), pair('a', 'z')], getUserId));
    expect(statuses()).toEqual(['sent', 'failed', 'failed', 'waiting']);
    const keys = Object.fromEntries(store().jobs.map((j) => [j.receiverId, j.clientId]));
    giftsApi.send.mockReset().mockResolvedValue({ id: 'ok' });
    await finish(store().retry(getUserId));
    expect(calls()).toEqual([
      { giftId: 'a', receiverId: 'y', clientId: keys.y },
      { giftId: 'a', receiverId: 'z', clientId: keys.z },
    ]);
    expect(statuses()).toEqual(['sent', 'failed', 'sent', 'sent']);
    expect(store().jobs.some(canRetryGiftJob)).toBe(false);
  });

  it('409: an error of its own, never repeated and no new key', async () => {
    giftsApi.send.mockRejectedValue(httpError(409, 'GIFT_CLIENT_ID_CONFLICT'));
    await finish(store().send([pair('a', 'x')], getUserId));
    expect(store().jobs[0]).toMatchObject({ status: 'failed', code: 'GIFT_CLIENT_ID_CONFLICT' });
    expect(await store().retry(getUserId)).toBeNull();
    expect(calls()).toHaveLength(1);
  });

  it('429 stops the rest; retry waits for retryAfterSeconds and keeps the key', async () => {
    giftsApi.send.mockRejectedValueOnce(httpError(429, 'RATE_LIMITED', { retryAfterSeconds: 90 }));
    await store().send([pair('a', 'x'), pair('a', 'y')], getUserId);
    expect(calls()).toHaveLength(1);
    const key = calls()[0].clientId;
    fakeServer();
    await vi.advanceTimersByTimeAsync(89_000);
    expect(await store().retry(getUserId)).toBeNull();
    expect(calls()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1_000);
    await store().retry(getUserId);
    expect(calls()).toHaveLength(3);
    expect(calls()[1].clientId).toBe(key);
  });
});

describe('account', () => {
  it.each([
    ['sign-out', () => dispatchAuthLogoutStarted()],
    ['another account', () => { me = 'u2'; }],
    ['no account', () => { me = undefined; }],
  ])('%s in the middle: the rest is not sent and nothing is kept', async (_n, change) => {
    giftsApi.send.mockImplementation(async () => {
      change();
      return { id: 'g' };
    });
    expect(await finish(store().send([pair('a', 'x'), pair('a', 'y')], getUserId))).toBeNull();
    expect(calls()).toHaveLength(1);
    expect(store()).toMatchObject({ jobs: [], parked: [], running: false });
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('sign-out while a repeat is waiting: no repeat', async () => {
    giftsApi.send.mockRejectedValue(lost());
    const sending = store().send([pair('a', 'x')], getUserId);
    await vi.advanceTimersByTimeAsync(500);
    dispatchAuthLogoutStarted();
    expect(await finish(sending)).toBeNull();
    expect(calls()).toHaveLength(1);
  });

  it('the session cannot be refreshed: not executed, can be repeated', async () => {
    giftsApi.send.mockRejectedValueOnce(Object.assign(new Error('deferred'), { isTransientAuthError: true }));
    await finish(store().send([pair('a', 'x')], getUserId));
    expect(store().jobs[0].status).toBe('failed');
    expect(canRetryGiftJob(store().jobs[0])).toBe(true);
  });
});

describe('page reload', () => {
  /** Only sessionStorage survives. */
  function reload() {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    store().reset();
    if (saved) sessionStorage.setItem(STORAGE_KEY, saved);
  }

  it('during a request: the key was stored before it; nothing is sent by itself', async () => {
    giftsApi.send.mockImplementation(() => new Promise(() => {}));
    void store().send([pair('a', 'x')], getUserId);
    const key = calls()[0].clientId;
    reload();
    giftsApi.send.mockClear();
    store().restore('u1');
    await vi.runAllTimersAsync();
    expect(giftsApi.send).not.toHaveBeenCalled();
    expect(statuses()).toEqual(['unknown']);
    fakeServer();
    await finish(store().retry(getUserId));
    expect(calls()[0].clientId).toBe(key);
  });

  it('another account never sees the stored gifts', async () => {
    giftsApi.send.mockRejectedValue(lost());
    await finish(store().send([pair('a', 'x')], getUserId));
    reload();
    store().restore('u2');
    expect(store().jobs).toEqual([]);
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});

describe('an error never changes the key', () => {
  const errors = [
    ['network', lost, 'unknown'],
    ['500', () => httpError(500, 'INTERNAL_ERROR'), 'unknown'],
    ['503 gifts', () => httpError(503, 'GIFTS_TEMPORARILY_UNAVAILABLE'), 'failed'],
    ['429', () => httpError(429, 'RATE_LIMITED', { retryAfterSeconds: 5 }), 'failed'],
    ['400', () => httpError(400, 'VALIDATION_ERROR'), 'failed'],
    ['400 of an API without clientId', oldApi, 'failed'],
    ['401', () => httpError(401, 'UNAUTHORIZED'), 'failed'],
    ['403', () => httpError(403, 'USER_BLOCKED'), 'failed'],
    ['404', () => httpError(404, 'NOT_FOUND'), 'failed'],
    ['session not refreshed', () => Object.assign(new Error('x'), { isTransientAuthError: true }), 'failed'],
  ];

  it.each(errors)('%s: closed, page reloaded, chosen again', async (_n, error, status) => {
    giftsApi.send.mockImplementation(async () => {
      throw error();
    });
    await finish(store().send([pair('a', 'x'), pair('a', 'y')], getUserId));
    const keys = Object.fromEntries(store().jobs.map((j) => [j.receiverId, j.clientId]));
    expect(store().jobs[0].status).toBe(status);
    store().close();
    const saved = sessionStorage.getItem(STORAGE_KEY);
    store().reset();
    sessionStorage.setItem(STORAGE_KEY, saved);

    const gifts = fakeServer();
    await finish(store().send([pair('a', 'x'), pair('a', 'y')], getUserId));
    // Every request of the test, refused ones too, had the key of its pair.
    calls().forEach((c) => expect(c.clientId).toBe(keys[c.receiverId]));
    expect([...gifts.keys()].sort()).toEqual(Object.values(keys).sort());
    expect(store().parked).toEqual([]);
  });

  it('an API that refuses clientId gets no request without it', async () => {
    giftsApi.send.mockImplementation(async () => {
      throw oldApi();
    });
    await finish(store().send([pair('a', 'x')], getUserId));
    expect(calls()).toHaveLength(1);
    expect(calls()[0].clientId).toBeTruthy();
    expect(statuses()).toEqual(['failed']);
  });

  it('after a lost answer a refused clientId leaves the result unknown, with the key', async () => {
    giftsApi.send.mockRejectedValueOnce(lost()).mockRejectedValue(oldApi());
    await finish(store().send([pair('a', 'x')], getUserId));
    expect(new Set(calls().map((c) => c.clientId)).size).toBe(1);
    expect(calls()[0].clientId).toBeTruthy();
    expect(statuses()).toEqual(['unknown']);
  });

  it('409: the key is replaced only when the person chooses the gift again', async () => {
    giftsApi.send.mockRejectedValue(httpError(409, 'GIFT_CLIENT_ID_CONFLICT'));
    await finish(store().send([pair('a', 'x')], getUserId));
    expect(await store().retry(getUserId)).toBeNull();
    expect(calls()).toHaveLength(1);
    store().close();
    fakeServer();
    const jobs = await finish(store().send([pair('a', 'x')], getUserId));
    expect(calls()[1].clientId).not.toBe(calls()[0].clientId);
    expect(jobs[0].status).toBe('sent');
  });
});
