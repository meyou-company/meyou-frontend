import { create } from 'zustand';
import { giftsApi } from '../services/giftsApi';
import { AUTH_LOGOUT_STARTED_EVENT } from '../utils/authEvents';
import { getApiErrorCode, getRetryAfterSeconds } from '../utils/getApiErrorMessage';
import { createClientId } from '../utils/optimisticChatMessage';

/**
 * Sending gifts (`POST /gifts`, BE-GIFTS-READINESS-01). One job = one gift for one person with its own `clientId`,
 * created once and kept for every repeat: the server answers a repeat with the gift it already has.
 *
 * Job status: `waiting` (not sent yet) | `sending` | `sent` | `failed` (the server refused, no gift was made) |
 * `unknown` (no answer: the gift may exist).
 *
 * Kept in sessionStorage with the account it belongs to, so a page reload does not lose the keys. Nothing is sent
 * after a reload without a click.
 */
const STORAGE_KEY = 'lunmeyo_gift_send';
/** Repeats after a lost answer, same body and `clientId`. */
export const RETRY_DELAYS_MS = [1000, 3000];
export const GIFTS_UNAVAILABLE = 'GIFTS_TEMPORARILY_UNAVAILABLE';
export const GIFT_KEY_CONFLICT = 'GIFT_CLIENT_ID_CONFLICT';
/** The session could not be refreshed for now: the request was not executed. */
export const SESSION_UNAVAILABLE = 'SESSION_UNAVAILABLE';

const RETRYABLE_FAILURES = new Set(['RATE_LIMITED', GIFTS_UNAVAILABLE, SESSION_UNAVAILABLE]);
const EMPTY = { userId: null, jobs: [], parked: [], retryAt: 0, running: false };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const samePair = (a, b) => a.giftId === b.giftId && a.receiverId === b.receiverId;

/** A legacy job (no `clientId` on the server) is never repeated once its result is unknown. */
export function canRetryGiftJob(job) {
  if (job.status === 'waiting') return true;
  if (job.status === 'unknown') return !job.legacy;
  return job.status === 'failed' && RETRYABLE_FAILURES.has(job.code);
}

/** An API older than `clientId` refuses the unknown field before doing anything. */
function isClientIdUnsupported(err) {
  if (err?.response?.status !== 400) return false;
  return /clientId should not exist/i.test(JSON.stringify(err.response.data ?? ''));
}

function classify(err) {
  if (err?.isTransientAuthError) return { status: 'failed', code: SESSION_UNAVAILABLE };
  const http = err?.response?.status;
  const code = getApiErrorCode(err);
  if (http === 429) {
    return { status: 'failed', code: 'RATE_LIMITED', retryAfter: getRetryAfterSeconds(err) };
  }
  if (http === 503 && code === GIFTS_UNAVAILABLE) return { status: 'failed', code };
  if (http >= 400 && http < 500 && http !== 408) return { status: 'failed', code, http };
  return { status: 'unknown', code: '' };
}

function writeStored({ userId, jobs, parked, retryAt }) {
  try {
    if (!userId || (!jobs.length && !parked.length)) sessionStorage.removeItem(STORAGE_KEY);
    else sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ userId, jobs, parked, retryAt }));
  } catch {
    /* without storage only a reload loses the keys */
  }
}

function readStored(userId) {
  try {
    const raw = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null');
    if (raw?.userId !== userId) return EMPTY;
    const valid = (list) =>
      (Array.isArray(list) ? list : []).filter((j) => j?.giftId && j.receiverId && j.clientId);
    return {
      ...EMPTY,
      userId,
      // The page was closed while the request was on its way.
      jobs: valid(raw.jobs).map((j) =>
        j.status === 'sending' ? { ...j, status: 'unknown', uncertain: true } : j,
      ),
      parked: valid(raw.parked),
      retryAt: Number(raw.retryAt) || 0,
    };
  } catch {
    return EMPTY;
  }
}

export const useGiftSendStore = create((set, get) => {
  /** Raised by every reset: answers of an older operation are ignored. */
  let epoch = 0;

  const save = (next) => {
    set(next);
    writeStored(get());
  };
  const patch = (clientId, next) =>
    save({ jobs: get().jobs.map((j) => (j.clientId === clientId ? { ...j, ...next } : j)) });

  /** Returns true when the remaining jobs have to wait too. */
  async function runJob(job, isCurrent) {
    let { uncertain = false, legacy = false } = job;
    for (let attempt = 0; ; ) {
      patch(job.clientId, { status: 'sending', code: '', legacy });
      try {
        await giftsApi.send({
          giftId: job.giftId,
          receiverId: job.receiverId,
          ...(legacy ? {} : { clientId: job.clientId }),
        });
        if (isCurrent()) patch(job.clientId, { status: 'sent', uncertain: false });
        return false;
      } catch (err) {
        if (!isCurrent()) return true;
        // Only when no earlier attempt may have made the gift: without the key a repeat is a second gift.
        if (!legacy && !uncertain && isClientIdUnsupported(err)) {
          legacy = true;
          continue;
        }
        const { status, code, retryAfter, http } = classify(err);
        if (status === 'failed') {
          // 400 and a missing session are answered before the key is looked up: they say nothing about an earlier attempt.
          const stillUnknown = uncertain && (http === 400 || http === 401 || code === SESSION_UNAVAILABLE);
          patch(job.clientId, stillUnknown ? { status: 'unknown', code: '' } : { status, code, uncertain: false });
          if (retryAfter) save({ retryAt: Date.now() + retryAfter * 1000 });
          return RETRYABLE_FAILURES.has(code) || http === 401;
        }
        uncertain = true;
        if (legacy || attempt >= RETRY_DELAYS_MS.length) {
          patch(job.clientId, { status: 'unknown', code: '', uncertain });
          return true;
        }
        patch(job.clientId, { uncertain });
        await sleep(RETRY_DELAYS_MS[attempt]);
        attempt += 1;
        if (!isCurrent()) return true;
      }
    }
  }

  /** Resolves with the final jobs, or null when nothing was started or the account changed. */
  async function run(getUserId) {
    const mine = epoch;
    const { userId } = get();
    const isCurrent = () => epoch === mine && String(getUserId() ?? '') === userId;
    const queue = get().jobs.filter((j) => j.status === 'waiting');
    save({ running: true, retryAt: 0 });
    for (const job of queue) {
      if (!isCurrent() || (await runJob(job, isCurrent))) break;
    }
    if (!isCurrent()) {
      if (epoch === mine) get().reset();
      return null;
    }
    const { jobs } = get();
    save({ running: false, jobs: jobs.every((j) => j.status === 'sent') ? [] : jobs });
    return jobs;
  }

  return {
    ...EMPTY,

    /** Unfinished jobs of this account after a reload; another account's are dropped. */
    restore: (userId) => {
      const id = String(userId ?? '');
      if (!id || get().userId === id) return;
      epoch += 1;
      save({ ...readStored(id), userId: id });
    },

    /** `pairs`: [{ giftId, receiverId, name, nameKey, image }]; `getUserId` is asked before every request. */
    send: async (pairs, getUserId) => {
      const userId = String(getUserId() ?? '');
      // Checked and changed in one synchronous step: a second click finds `running`.
      if (!userId || !pairs.length) return null;
      get().restore(userId);
      if (get().running) return null;
      get().close();
      const { parked } = get();
      const jobs = pairs.map((pair) => {
        const earlier = parked.find((j) => samePair(j, pair));
        return earlier
          ? { ...earlier, ...pair, status: 'waiting' }
          : { ...pair, clientId: createClientId(), status: 'waiting', code: '' };
      });
      save({ jobs, parked: parked.filter((p) => !pairs.some((pair) => samePair(p, pair))) });
      return run(getUserId);
    },

    /** Only what was not sent, with the same keys. */
    retry: async (getUserId) => {
      const { running, retryAt, jobs, userId } = get();
      if (running || Date.now() < retryAt || !jobs.some(canRetryGiftJob)) return null;
      if (String(getUserId() ?? '') !== userId) return null;
      save({ jobs: jobs.map((j) => (canRetryGiftJob(j) ? { ...j, status: 'waiting' } : j)) });
      return run(getUserId);
    },

    /** The result was seen. Keys of gifts that may exist are kept: choosing the same again repeats that request. */
    close: () => {
      const { running, jobs, parked } = get();
      if (running || !jobs.length) return;
      const uncertain = jobs.filter((j) => j.status !== 'sent' && j.uncertain && !j.legacy);
      save({
        jobs: [],
        retryAt: 0,
        parked: [...parked.filter((p) => !uncertain.some((j) => samePair(p, j))), ...uncertain],
      });
    },

    reset: () => {
      epoch += 1;
      save({ ...EMPTY });
    },
  };
});

if (typeof window !== 'undefined') {
  window.addEventListener(AUTH_LOGOUT_STARTED_EVENT, () => useGiftSendStore.getState().reset());
}
