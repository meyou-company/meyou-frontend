import { dedupeAsync } from "../utils/dedupeAsync";

export const REFRESH_PARALLEL_CODE = "REFRESH_PARALLEL";
export const SESSION_REFRESH_DEDUPE_KEY = "auth:session-refresh";
/** One initial attempt + bounded retries when another tab holds the rotation lock. */
export const MAX_REFRESH_PARALLEL_ATTEMPTS = 4;
const PARALLEL_RETRY_BASE_MS = 150;

export function isRefreshParallelConflict(err) {
  return (
    err?.response?.status === 409 &&
    err?.response?.data?.code === REFRESH_PARALLEL_CODE
  );
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Retry only on REFRESH_PARALLEL (409). Other errors fail immediately (no logout here).
 */
export async function withRefreshParallelRetry(
  attemptFn,
  { maxAttempts = MAX_REFRESH_PARALLEL_ATTEMPTS } = {},
) {
  if (maxAttempts < 1) {
    throw new Error("maxAttempts must be >= 1");
  }
  let lastErr;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await attemptFn();
    } catch (err) {
      lastErr = err;
      const canRetry =
        isRefreshParallelConflict(err) && attempt < maxAttempts - 1;
      if (!canRetry) {
        throw err;
      }
      await sleep(PARALLEL_RETRY_BASE_MS * (attempt + 1));
    }
  }
  throw lastErr;
}

/**
 * Single in-flight session refresh per tab (parallel calls share the same promise).
 */
export function dedupedSessionRefresh(refreshFn) {
  return dedupeAsync(SESSION_REFRESH_DEDUPE_KEY, refreshFn);
}
/**
 * What a failed `POST /auth/refresh` means for the local session.
 * - `invalid`: the backend confirmed the session is over (401: expired / revoked / reuse detected /
 *   account suspended or deleted / no refresh cookie) → clear local auth.
 * - `transient`: offline, timeout, 5xx, 503, 429, 403 CSRF, 409 after the bounded retries → keep the
 *   session and retry later. The httpOnly refresh cookie and the server session are still valid.
 */
export function classifyRefreshFailure(err) {
  return err?.response?.status === 401 ? "invalid" : "transient";
}

export const REFRESH_BACKOFF_BASE_MS = 1000;
export const REFRESH_BACKOFF_MAX_MS = 30_000;

/** `Retry-After` (seconds or HTTP date) → ms, or null. */
export function parseRetryAfterMs(err, now = Date.now()) {
  const headers = err?.response?.headers;
  const raw =
    typeof headers?.get === "function"
      ? headers.get("retry-after")
      : headers?.["retry-after"] ?? headers?.["Retry-After"];
  if (raw == null || raw === "") return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(String(raw));
  return Number.isFinite(date) ? Math.max(0, date - now) : null;
}

/**
 * Gate for refresh attempts after transient failures: exponential backoff (1 s → 30 s, small jitter),
 * honouring `Retry-After`. While closed, callers must NOT hit the network — this is what prevents
 * refresh loops when many requests get 401 during an outage.
 */
export function createRefreshBackoff({
  baseMs = REFRESH_BACKOFF_BASE_MS,
  maxMs = REFRESH_BACKOFF_MAX_MS,
  now = () => Date.now(),
  random = Math.random,
} = {}) {
  let attempt = 0;
  let nextAllowedAt = 0;
  return {
    canAttemptNow: () => now() >= nextAllowedAt,
    msUntilNextAttempt: () => Math.max(0, nextAllowedAt - now()),
    isBackingOff: () => attempt > 0,
    noteTransientFailure(err) {
      const exp = Math.min(maxMs, baseMs * 2 ** attempt);
      const jitter = Math.floor(random() * Math.min(500, exp / 4));
      const retryAfter = parseRetryAfterMs(err, now()) ?? 0;
      const delay = Math.min(maxMs * 4, Math.max(exp + jitter, retryAfter));
      attempt += 1;
      nextAllowedAt = now() + delay;
      return delay;
    },
    noteSuccess() {
      attempt = 0;
      nextAllowedAt = 0;
    },
    reset() {
      attempt = 0;
      nextAllowedAt = 0;
    },
  };
}
