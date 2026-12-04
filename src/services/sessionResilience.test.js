/**
 * WEB_REFRESH_LOGOUT_FIX_SPEC §4, scenarios 1–12: only a 401 from POST /auth/refresh ends the
 * session; every other failure is transient (nothing cleared, bounded backoff, no refresh loops).
 * Network is a mocked axios adapter — no real requests.
 */
import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../monitoring/sentry.js", () => ({ captureApiServerError: vi.fn() }));

import {
  AUTH_REFRESH_DEFERRED_EVENT,
  AUTH_REFRESH_RECOVERED_EVENT,
  AUTH_SESSION_CLEARED_EVENT,
  api,
  getSessionAccessToken,
  hasStoredAuthCredentials,
  persistOAuthSessionTokens,
  refreshAccessToken,
  refreshBackoff,
} from "./api";
import {
  classifyRefreshFailure,
  createRefreshBackoff,
  parseRetryAfterMs,
} from "./sessionRefresh";

const OLD_AT = "old-access";
const NEW_AT = "new-access";

let refreshPlan; // array of responses for successive /auth/refresh calls
let refreshCalls;
let events;

function fail(config, status, { code, headers, netCode } = {}) {
  if (!status) {
    throw new AxiosError("Network Error", netCode ?? "ERR_NETWORK", config, {});
  }
  const response = {
    status,
    data: { statusCode: status, ...(code ? { code } : {}) },
    headers: headers ?? {},
    config,
  };
  throw new AxiosError(`Request failed with status code ${status}`, "ERR_BAD_RESPONSE", config, {}, response);
}

/** /users/me → 401 unless the request carries the new access token. */
async function adapter(config) {
  const url = String(config.url);
  if (url.includes("/auth/refresh")) {
    refreshCalls += 1;
    const step = refreshPlan.length > 1 ? refreshPlan.shift() : refreshPlan[0];
    if (step.status === 200) {
      return { status: 200, data: { accessToken: NEW_AT }, headers: {}, config };
    }
    return fail(config, step.status, step);
  }
  const auth = config.headers?.Authorization ?? config.headers?.get?.("Authorization");
  if (auth === `Bearer ${NEW_AT}`) {
    return { status: 200, data: { id: "u1" }, headers: {}, config };
  }
  return fail(config, 401, { code: "UNAUTHORIZED" });
}

function recordEvents() {
  const names = [AUTH_SESSION_CLEARED_EVENT, AUTH_REFRESH_DEFERRED_EVENT, AUTH_REFRESH_RECOVERED_EVENT];
  const handlers = names.map((name) => {
    const h = (e) => events.push({ name, detail: e.detail });
    window.addEventListener(name, h);
    return [name, h];
  });
  return () => handlers.forEach(([n, h]) => window.removeEventListener(n, h));
}

let stopRecording;

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  refreshBackoff.reset();
  refreshCalls = 0;
  events = [];
  api.defaults.adapter = adapter;
  persistOAuthSessionTokens(OLD_AT);
  stopRecording = recordEvents();
});

afterEach(() => {
  stopRecording();
  vi.useRealTimers();
});

const names = () => events.map((e) => e.name);

function expectSessionKept() {
  expect(getSessionAccessToken()).toBe(OLD_AT);
  expect(hasStoredAuthCredentials()).toBe(true);
  expect(names()).not.toContain(AUTH_SESSION_CLEARED_EVENT);
}

describe("classifier and backoff", () => {
  it("only 401 is invalid", () => {
    expect(classifyRefreshFailure({ response: { status: 401 } })).toBe("invalid");
    for (const status of [403, 408, 409, 429, 500, 502, 503]) {
      expect(classifyRefreshFailure({ response: { status } })).toBe("transient");
    }
    expect(classifyRefreshFailure({ code: "ERR_NETWORK" })).toBe("transient");
  });

  it("parses Retry-After seconds and HTTP-date", () => {
    expect(parseRetryAfterMs({ response: { headers: { "retry-after": "10" } } })).toBe(10_000);
    const now = Date.parse("2026-12-04T10:00:00Z");
    expect(
      parseRetryAfterMs({ response: { headers: { "retry-after": "Fri, 04 Dec 2026 10:00:05 GMT" } } }, now),
    ).toBe(5000);
    expect(parseRetryAfterMs({ response: { headers: {} } })).toBeNull();
  });

  it("grows exponentially, caps at 30 s, resets on success", () => {
    let t = 0;
    const b = createRefreshBackoff({ now: () => t, random: () => 0 });
    const delays = Array.from({ length: 8 }, () => b.noteTransientFailure({}));
    expect(delays.slice(0, 4)).toEqual([1000, 2000, 4000, 8000]);
    expect(Math.max(...delays)).toBe(30_000);
    expect(b.canAttemptNow()).toBe(false);
    t += 30_000;
    expect(b.canAttemptNow()).toBe(true);
    b.noteSuccess();
    expect(b.isBackingOff()).toBe(false);
  });
});

describe("interceptor + refreshAccessToken", () => {
  it("1. 401 → refresh 200 → original request retried, session intact", async () => {
    refreshPlan = [{ status: 200 }];
    const res = await api.get("/users/me");
    expect(res.data).toEqual({ id: "u1" });
    expect(refreshCalls).toBe(1);
    expect(getSessionAccessToken()).toBe(NEW_AT);
    expect(names()).not.toContain(AUTH_SESSION_CLEARED_EVENT);
  });

  it.each([
    ["2. offline (ERR_NETWORK)", { status: 0, netCode: "ERR_NETWORK" }],
    ["3. timeout (ECONNABORTED)", { status: 0, netCode: "ECONNABORTED" }],
    ["4. 500", { status: 500 }],
    ["4. 502", { status: 502 }],
    ["4. 503", { status: 503 }],
    ["7. 403 CSRF_ORIGIN_REJECTED", { status: 403, code: "CSRF_ORIGIN_REJECTED" }],
  ])("%s → transient: nothing cleared, deferred event", async (_label, step) => {
    refreshPlan = [step];
    const err = await api.get("/users/me").catch((e) => e);
    expect(err.isTransientAuthError).toBe(true);
    expectSessionKept();
    expect(names()).toContain(AUTH_REFRESH_DEFERRED_EVENT);
    expect(refreshBackoff.isBackingOff()).toBe(true);
  });

  it("5. 429 Retry-After: 10 → transient, next attempt not before 10 s", async () => {
    refreshPlan = [{ status: 429, headers: { "retry-after": "10" } }];
    await api.get("/users/me").catch(() => {});
    expectSessionKept();
    expect(refreshBackoff.msUntilNextAttempt()).toBeGreaterThanOrEqual(9_900);
  });

  it("6a. 409 ×4 (REFRESH_PARALLEL retries exhausted) → transient, not logout", async () => {
    refreshPlan = [{ status: 409, code: "REFRESH_PARALLEL" }];
    const err = await api.get("/users/me").catch((e) => e);
    expect(err.isTransientAuthError).toBe(true);
    expect(refreshCalls).toBe(4);
    expectSessionKept();
  });

  it("6b. 409 ×2 then 200 → success", async () => {
    refreshPlan = [
      { status: 409, code: "REFRESH_PARALLEL" },
      { status: 409, code: "REFRESH_PARALLEL" },
      { status: 200 },
    ];
    const res = await api.get("/users/me");
    expect(res.data.id).toBe("u1");
    expect(refreshCalls).toBe(3);
    expect(names()).not.toContain(AUTH_SESSION_CLEARED_EVENT);
  });

  it.each([
    ["8. REFRESH_REUSE_DETECTED", "REFRESH_REUSE_DETECTED"],
    ["9. no code", undefined],
    ["9. ACCOUNT_SUSPENDED", "ACCOUNT_SUSPENDED"],
  ])("%s 401 → confirmed invalid: cleared + event", async (_label, code) => {
    refreshPlan = [{ status: 401, code }];
    await api.get("/users/me").catch(() => {});
    expect(getSessionAccessToken()).toBeNull();
    expect(hasStoredAuthCredentials()).toBe(false);
    expect(names()).toContain(AUTH_SESSION_CLEARED_EVENT);
    expect(refreshBackoff.isBackingOff()).toBe(false);
  });

  it("10. ten parallel 401 → exactly one POST /auth/refresh", async () => {
    refreshPlan = [{ status: 200 }];
    const results = await Promise.all(Array.from({ length: 10 }, () => api.get("/users/me")));
    expect(results.every((r) => r.data.id === "u1")).toBe(true);
    expect(refreshCalls).toBe(1);
  });

  it("11. while backing off, new 401s make no network refresh (no loop)", async () => {
    refreshPlan = [{ status: 503 }];
    await api.get("/users/me").catch(() => {});
    expect(refreshCalls).toBe(1);
    const errs = await Promise.all(
      Array.from({ length: 5 }, () => api.get("/users/me").catch((e) => e)),
    );
    expect(refreshCalls).toBe(1);
    expect(errs.every((e) => e.isTransientAuthError && e.isRefreshDeferred)).toBe(true);
    expectSessionKept();
  });

  it("11b. after the backoff window a refresh succeeds and emits recovered", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    refreshPlan = [{ status: 503 }, { status: 200 }];
    await refreshAccessToken().catch(() => {});
    vi.setSystemTime(Date.now() + 31_000);
    await refreshAccessToken();
    expect(getSessionAccessToken()).toBe(NEW_AT);
    expect(names()).toContain(AUTH_REFRESH_RECOVERED_EVENT);
    expect(refreshBackoff.isBackingOff()).toBe(false);
  });

  it("clearOnInvalid:false reports 401 without clearing (init decides)", async () => {
    refreshPlan = [{ status: 401 }];
    await expect(refreshAccessToken({ clearOnInvalid: false })).rejects.toBeTruthy();
    expect(names()).not.toContain(AUTH_SESSION_CLEARED_EVENT);
  });
});

describe("session hint (new tab / browser restart)", () => {
  it("survives losing sessionStorage, removed only on confirmed invalid session", async () => {
    sessionStorage.clear(); // new tab or reopened browser
    expect(hasStoredAuthCredentials()).toBe(true);
    expect(JSON.stringify(localStorage)).not.toContain(OLD_AT);
    refreshPlan = [{ status: 503 }];
    await refreshAccessToken().catch(() => {});
    expect(hasStoredAuthCredentials()).toBe(true);
    refreshBackoff.reset();
    refreshPlan = [{ status: 401 }];
    await refreshAccessToken().catch(() => {});
    expect(hasStoredAuthCredentials()).toBe(false);
  });
});
