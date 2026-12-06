/**
 * Account lifecycle (backend PR #73): one-time reactivation token from a refused login.
 *
 * The backend issues it only after FULL authentication (password / Google + 2FA) of a deactivated, pending-deletion
 * or suspended account, in the error body `details`. It is a short-lived credential (TTL ~10 min), so it lives
 * ONLY in this module's memory: never localStorage / sessionStorage / URL / logs / Zustand persist. A page reload
 * drops it (the owner signs in again). It is cleared after use, on a terminal error, on logout and at expiry.
 */

export const REACTIVATION_ROUTE = '/auth/reactivate';

/** Login refusal codes that may carry a reactivation token. */
export const REACTIVATION_ERROR_CODES = new Set([
  'ACCOUNT_DEACTIVATED',
  'ACCOUNT_DELETION_PENDING',
  'ACCOUNT_SUSPENDED',
]);

export const REACTIVATION_OPERATIONS = Object.freeze({
  REACTIVATE: 'REACTIVATE',
  REQUEST_DELETION: 'REQUEST_DELETION',
});

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const DEFAULT_TTL_SEC = 600;
/** Server TTL minus a margin for the request round trip: never offer a token the server will refuse as expired. */
const EXPIRY_MARGIN_MS = 5000;

let current = null;

function readPayload(error) {
  const data = error?.response?.data ?? error?.data ?? null;
  return data && typeof data === 'object' ? data : null;
}

/**
 * Reads the reactivation context from an API error and REMOVES the token from the error object, so later
 * logging / error reporting of that error cannot leak it. Returns `null` for any other error.
 */
export function takeReactivationFromError(error, { source = 'password' } = {}) {
  const payload = readPayload(error);
  const code = typeof payload?.code === 'string' ? payload.code : '';
  const details = payload?.details;
  if (!REACTIVATION_ERROR_CODES.has(code) || !details || typeof details !== 'object') {
    return null;
  }
  const token = details.reactivationToken;
  if (typeof token !== 'string') return null;
  // Scrub first: even a malformed token must not stay in the error object.
  delete details.reactivationToken;
  if (!TOKEN_RE.test(token)) return null;

  const ttlSec = Number(details.expiresInSec);
  const ttlMs = (Number.isFinite(ttlSec) && ttlSec > 0 ? ttlSec : DEFAULT_TTL_SEC) * 1000;
  const allowedOperations = Array.isArray(details.allowedOperations)
    ? details.allowedOperations.filter((op) =>
        Object.values(REACTIVATION_OPERATIONS).includes(op),
      )
    : [];
  // Lifecycle restore never lifts a moderation suspension, whatever the payload says.
  const operations =
    code === 'ACCOUNT_SUSPENDED'
      ? allowedOperations.filter((op) => op !== REACTIVATION_OPERATIONS.REACTIVATE)
      : allowedOperations;
  if (!operations.length) return null;

  return {
    token,
    code,
    allowedOperations: operations,
    scheduledDeletionAt:
      typeof details.scheduledDeletionAt === 'string' ? details.scheduledDeletionAt : null,
    suspendedUntil: typeof details.suspendedUntil === 'string' ? details.suspendedUntil : null,
    indefinite: details.indefinite === true,
    source,
    expiresAt: Date.now() + Math.max(0, ttlMs - EXPIRY_MARGIN_MS),
  };
}

export function saveReactivation(context) {
  current = context && context.token ? { ...context } : null;
}

/** Current context, or `null` when absent / expired (an expired one is dropped). */
export function readReactivation() {
  if (!current) return null;
  if (current.expiresAt <= Date.now()) {
    current = null;
    return null;
  }
  return current;
}

export function clearReactivation() {
  current = null;
}

/** Convenience: if the error is a lifecycle refusal with a token, keep it and return `true`. */
export function captureReactivationFromError(error, options) {
  const context = takeReactivationFromError(error, options);
  if (!context) return false;
  saveReactivation(context);
  return true;
}

/** Log-safe summary of an auth error (status + code only; never the response body). */
export function describeAuthError(error) {
  const status = error?.response?.status ?? error?.status ?? null;
  const code = readPayload(error)?.code ?? error?.code ?? null;
  return { status, code: typeof code === 'string' ? code : null, message: error?.message ?? null };
}
