import axios from "axios";
import { captureApiServerError } from "../monitoring/sentry.js";
import { pathWithoutQuery } from "../monitoring/sentry-sanitize.js";
import { logApiError, logApiRequest, logApiResponse } from "../utils/apiRequestLog";
import {
  classifyRefreshFailure,
  createRefreshBackoff,
  dedupedSessionRefresh,
  withRefreshParallelRetry,
} from "./sessionRefresh";
import { AGE_CONFIRMATION_REQUIRED_CODE } from "../utils/ageConfirmation";
import { dedupeAsync } from "../utils/dedupeAsync";
import {
  clearStoredSessionId,
  getClientDeviceId,
  getStoredSessionId,
  persistSessionId,
} from "../utils/clientDeviceId";

/**
 * `VITE_API_URL` задає базу під глобальний префікс `/api` на Nest.
 * Prod (рекомендовано): абсолютний URL https://api.lunmeyo.com/api — запити напряму на API (CORS + credentials).
 * Альтернатива: порожньо або `/api` — тоді на Vercel спрацює rewrite з vercel.json на api.lunmeyo.com.
 */
function resolveApiBaseUrl() {
  const raw = String(import.meta.env.VITE_API_URL ?? "")
    .trim()
    .replace(/\/$/, "");
  if (raw) {
    const absolute = /^https?:\/\//i.test(raw);
    if (absolute && import.meta.env.DEV) {
      try {
        const origin = new URL(raw).origin;
        const pageOrigin =
          typeof window !== "undefined" ? window.location.origin : "";
        if (pageOrigin && origin !== pageOrigin) {
          console.warn(
            `[meyou-frontend] VITE_API_URL points to ${origin} while dev runs on ${pageOrigin}. ` +
              "Use VITE_API_URL=/api (see .env.development) so Vite proxies to api.lunmeyo.com and avoids CORS.",
          );
        }
      } catch {
        /* ignore parse errors */
      }
    }
    if (!absolute && import.meta.env.PROD) {
      console.warn(
        `[meyou-frontend] VITE_API_URL is relative (${raw}). With Vercel, vercel.json must rewrite /api → API host. Recommended: absolute https://api.lunmeyo.com/api`,
      );
    }
    return raw;
  }
  if (import.meta.env.DEV) {
    return "/api";
  }
  console.error(
    "[meyou-frontend] VITE_API_URL is unset in production. Defaulting to /api — ensure vercel.json proxies /api to api.lunmeyo.com.",
  );
  return "/api";
}

/** Базова URL API (ті самі що axios `baseURL`) — для Google OAuth redirect тощо. */
export const resolvedApiBaseUrl = resolveApiBaseUrl();

/**
 * Шлях для axios відносно baseURL.
 * Якщо baseURL вже закінчується на /api — не додавати /api і не починати з "/" (інакше axios
 * підставить шлях від кореня домену без /api). Інакше — префікс api/.
 */
export function apiPath(path) {
  const stripped = String(path ?? "")
    .trim()
    .replace(/^\//, "")
    .replace(/^api\//, "");
  if (!stripped) return "";
  const base = String(resolvedApiBaseUrl).replace(/\/$/, "");
  const baseEndsWithApi = /\/api$/i.test(base);
  return baseEndsWithApi ? stripped : `api/${stripped}`;
}

const SESSION_ACCESS_KEY = "meyou_session_access_token";
const SESSION_REFRESH_KEY = "meyou_session_refresh_token";
export const AUTH_ACCESS_TOKEN_UPDATED_EVENT = "meyou:access-token-updated";
/**
 * Non-secret marker "this browser had a signed-in session" (no token, no user data). sessionStorage is
 * per tab and gone after a browser restart, so without it a new tab / reopened browser would skip the
 * cookie-based restore and show the login page. Access still requires the httpOnly refresh cookie.
 * Removed only when the session is confirmed over (401 from refresh) or on explicit logout.
 */
const SESSION_HINT_KEY = "lunmeyo_session_hint";

function markSessionHint() {
  try {
    localStorage.setItem(SESSION_HINT_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function clearSessionHint() {
  try {
    localStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    /* ignore */
  }
}

function hasSessionHint() {
  try {
    return localStorage.getItem(SESSION_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Persist access JWT for Bearer + Socket.IO (cross-origin).
 * Refresh JWT stays in httpOnly cookie only (SEC-003).
 */
export function persistOAuthSessionTokens(accessToken, _ignoredRefresh) {
  void _ignoredRefresh;
  try {
    sessionStorage.removeItem(SESSION_REFRESH_KEY);
    const previousAccessToken = sessionStorage.getItem(SESSION_ACCESS_KEY);
    if (accessToken) {
      sessionStorage.setItem(SESSION_ACCESS_KEY, accessToken);
      markSessionHint();
    }
    if (
      accessToken &&
      accessToken !== previousAccessToken &&
      typeof window !== "undefined"
    ) {
      window.dispatchEvent(new CustomEvent(AUTH_ACCESS_TOKEN_UPDATED_EVENT, {
        detail: { accessToken },
      }));
    }
  } catch (_) {
    /* ignore */
  }
}

export function clearOAuthSessionTokens() {
  try {
    sessionStorage.removeItem(SESSION_ACCESS_KEY);
    sessionStorage.removeItem(SESSION_REFRESH_KEY);
    clearStoredSessionId();
  } catch (_) {
    /* ignore */
  }
}

export function clearSessionAccessToken() {
  try {
    sessionStorage.removeItem(SESSION_ACCESS_KEY);
  } catch (_) {
    /* ignore */
  }
}

export function getSessionAccessToken() {
  return readSessionAccess();
}

export function getSessionRefreshToken() {
  return readSessionRefresh();
}

/**
 * Чи варто пробувати відновити сесію: JWT у sessionStorage або маркер попереднього входу в цьому
 * браузері (httpOnly cookies з JS не читаються).
 */
export function hasStoredAuthCredentials() {
  return Boolean(readSessionAccess() || readSessionRefresh() || hasSessionHint());
}

export const AUTH_SESSION_CLEARED_EVENT = 'meyou:auth-session-cleared';
/** The server refused a request or a socket: this account has no 18+ confirmation. */
export const AUTH_AGE_CONFIRMATION_REQUIRED_EVENT = 'meyou:auth-age-confirmation-required';
/** Refresh failed transiently (offline / 5xx / 503 / 429 / CSRF / 409): session kept, retry scheduled. */
export const AUTH_REFRESH_DEFERRED_EVENT = 'meyou:auth-refresh-deferred';
/** A refresh succeeded after one or more transient failures. */
export const AUTH_REFRESH_RECOVERED_EVENT = 'meyou:auth-refresh-recovered';

function readSessionAccess() {
  try {
    return sessionStorage.getItem(SESSION_ACCESS_KEY);
  } catch {
    return null;
  }
}

function readSessionRefresh() {
  try {
    return sessionStorage.getItem(SESSION_REFRESH_KEY);
  } catch {
    return null;
  }
}

function persistTokensFromResponseBody(data) {
  if (!data || typeof data !== "object") return;
  const access = data.accessToken ?? data.access_token;
  persistOAuthSessionTokens(access);
}

function stripLegacyRefreshFromSessionStorage() {
  try {
    sessionStorage.removeItem(SESSION_REFRESH_KEY);
  } catch {
    /* ignore */
  }
}

stripLegacyRefreshFromSessionStorage();

export const api = axios.create({
  baseURL: resolvedApiBaseUrl,
  withCredentials: true,
  timeout: Number(import.meta.env.VITE_API_TIMEOUT_MS) || 25000,
});

/** Credentialed session refresh with dedupe + REFRESH_PARALLEL retries (SEC-004). */
export function postSessionRefresh() {
  return dedupedSessionRefresh(() =>
    withRefreshParallelRetry(() =>
      api.post("/auth/refresh", null, { skipAuth: true }),
    ),
  );
}

const isRefreshEndpoint = (config) => {
  const url = config?.url ?? "";
  const base = config?.baseURL ?? "";
  return (
    String(url).includes("/auth/refresh") ||
    String(base).includes("/auth/refresh")
  );
};

api.interceptors.request.use((config) => {
  config.__apiLogId = logApiRequest(config);
  const headers = config.headers ?? {};
  headers["X-Lunmeyo-Device-Id"] = getClientDeviceId();
  const sid = getStoredSessionId();
  if (sid) {
    headers["X-Lunmeyo-Session-Id"] = sid;
  }
  config.headers = headers;

  // Bearer attached here is re-read on every attempt: a request retried after a silent refresh must
  // carry the NEW access token, not the one that just got 401. Explicit caller headers are kept.
  // `skipBearer`: unauthenticated steps carrying their own one-time credential (account reactivation).
  if (config.skipBearer) {
    if (config.__autoBearer) delete config.headers.Authorization;
  } else if (!isRefreshEndpoint(config) && (!config.headers?.Authorization || config.__autoBearer)) {
    const at = readSessionAccess();
    if (at) {
      config.headers.Authorization = `Bearer ${at}`;
      config.__autoBearer = true;
    } else if (config.__autoBearer) {
      delete config.headers.Authorization;
    }
  }

  return config;
});

/** Shared by every caller in this tab: no network refresh while it is closed (no refresh loops). */
export const refreshBackoff = createRefreshBackoff();

function dispatchAuthEvent(name, detail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(name, detail ? { detail } : undefined));
}

/** Error for a refresh skipped because the backoff gate is closed (behaves like a network error). */
function refreshDeferredError() {
  const err = new Error("Session refresh deferred after a temporary failure");
  err.isTransientAuthError = true;
  err.isRefreshDeferred = true;
  err.retryInMs = refreshBackoff.msUntilNextAttempt();
  return err;
}

/** Local auth is cleared ONLY here (confirmed invalid session) or by an explicit logout. */
function handleConfirmedInvalidSession() {
  refreshBackoff.reset();
  clearOAuthSessionTokens();
  clearSessionHint();
  dispatchAuthEvent(AUTH_SESSION_CLEARED_EVENT);
}

/**
 * Refresh the access token (one in-flight call per tab; 409 REFRESH_PARALLEL retried inside).
 * - success → new access token persisted (socket/store follow via AUTH_ACCESS_TOKEN_UPDATED_EVENT);
 * - 401 → confirmed invalid session → local auth cleared (unless `clearOnInvalid: false`);
 * - anything else → transient: nothing cleared, backoff advanced, AUTH_REFRESH_DEFERRED_EVENT.
 * While backing off it rejects immediately without a request.
 */
export function refreshAccessToken({ clearOnInvalid = true } = {}) {
  return dedupeAsync("auth:refresh-access-token", async () => {
    if (!refreshBackoff.canAttemptNow()) {
      throw refreshDeferredError();
    }
    const wasBackingOff = refreshBackoff.isBackingOff();
    try {
      const res = await postSessionRefresh();
      persistTokensFromResponseBody(res?.data);
      refreshBackoff.noteSuccess();
      if (wasBackingOff) dispatchAuthEvent(AUTH_REFRESH_RECOVERED_EVENT);
      return res;
    } catch (err) {
      if (classifyRefreshFailure(err) === "invalid") {
        if (clearOnInvalid) handleConfirmedInvalidSession();
        else refreshBackoff.reset();
      } else {
        const retryInMs = refreshBackoff.noteTransientFailure(err);
        if (err && typeof err === "object") err.isTransientAuthError = true;
        dispatchAuthEvent(AUTH_REFRESH_DEFERRED_EVENT, {
          retryInMs,
          status: err?.response?.status ?? null,
        });
      }
      throw err;
    }
  });
}

api.interceptors.response.use(
  (res) => {
    logApiResponse(res.config?.__apiLogId, res);
    const url = res.config?.url ?? "";
    if (
      (String(url).includes('/auth/refresh') ||
        String(url).includes('/auth/login') ||
        String(url).includes('/auth/register') ||
        String(url).includes('/auth/oauth/exchange')) &&
      res.config?.method === 'post'
    ) {
      persistTokensFromResponseBody(res.data);
      if (res.data?.sessionId) {
        persistSessionId(res.data.sessionId);
      }
    }
    return res;
  },
  async (err) => {
    logApiError(err.config?.__apiLogId, err);
    const status = err.response?.status;
    if (status >= 500) {
      const url = [err.config?.baseURL, err.config?.url]
        .filter(Boolean)
        .join("")
        .replace(/([^:]\/)\/+/g, "$1");
      captureApiServerError({
        status,
        code: err.response?.data?.code,
        method: String(err.config?.method ?? "get").toUpperCase(),
        urlPath: pathWithoutQuery(url),
      });
    }
    const original = err.config;

    // Server gate of accounts without the 18+ confirmation: the auth store re-reads the account and the router
    // opens the confirmation. Not a session problem: no refresh, no sign-out.
    if (status === 403 && err.response?.data?.code === AGE_CONFIRMATION_REQUIRED_CODE) {
      dispatchAuthEvent(AUTH_AGE_CONFIRMATION_REQUIRED_EVENT);
    }

    if (original?.skipAuth || isRefreshEndpoint(original)) {
      return Promise.reject(err);
    }

    // A 401 with one of these codes is an answer about the request itself (wrong password / code), not an
    // expired session: refreshing and repeating it would only count a second failed attempt on the server.
    if (
      err.response?.status === 401 &&
      Array.isArray(original?.noRefreshOn401Codes) &&
      original.noRefreshOn401Codes.includes(err.response?.data?.code)
    ) {
      return Promise.reject(err);
    }

    if (err.response?.status === 401 && original && !original._retry) {
      // One refresh per original request (`_retry`); parallel 401s share the same refresh.
      original._retry = true;
      try {
        await refreshAccessToken();
      } catch (refreshErr) {
        return Promise.reject(refreshErr);
      }
      return api(original);
    }

    return Promise.reject(err);
  }
);

/** @deprecated порожній заглушок; Bearer береться з sessionStorage або cookies */
export const setAccessToken = () => {};
