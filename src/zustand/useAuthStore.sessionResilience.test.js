/**
 * WEB_REFRESH_LOGOUT_FIX_SPEC §4, scenarios 12–15 (+ guard, token sync): the store keeps the session
 * on transient failures, the guard does not redirect to /auth/login while recovering, and explicit
 * logout always clears. Network is a mocked axios adapter — no real requests.
 */
import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../monitoring/sentry.js", () => ({ captureApiServerError: vi.fn() }));

import {
  api,
  getSessionAccessToken,
  hasStoredAuthCredentials,
  persistOAuthSessionTokens,
  refreshBackoff,
} from "../services/api";
import { resolveProfileGuardState } from "../router/profileGuardState";
import { useAuthStore } from "./useAuthStore";

const USER = {
  id: "u1",
  isVerified: true,
  profileCompleted: true,
  acceptedTerms: true,
};

let mode; // 'offline' | 'online' | 'refresh503' | 'refresh401'
let calls;

function fail(config, status) {
  if (!status) throw new AxiosError("Network Error", "ERR_NETWORK", config, {});
  const response = { status, data: { statusCode: status }, headers: {}, config };
  throw new AxiosError(`Request failed with status code ${status}`, "ERR_BAD_RESPONSE", config, {}, response);
}

async function adapter(config) {
  const url = String(config.url);
  calls.push(url);
  if (mode === "offline") return fail(config, 0);
  if (url.includes("/auth/logout")) return { status: 200, data: {}, headers: {}, config };
  if (url.includes("/auth/refresh")) {
    if (mode === "refresh503") return fail(config, 503);
    if (mode === "refresh401") return fail(config, 401);
    return { status: 200, data: { accessToken: "fresh-at" }, headers: {}, config };
  }
  if (url.includes("/users/me")) {
    const auth = config.headers?.Authorization;
    if (auth === "Bearer fresh-at") return { status: 200, data: USER, headers: {}, config };
    return fail(config, 401);
  }
  return { status: 200, data: {}, headers: {}, config };
}

const refreshCount = () => calls.filter((u) => u.includes("/auth/refresh")).length;
const guardFor = (pathname) => {
  const s = useAuthStore.getState();
  return resolveProfileGuardState({
    pathname,
    isAuthLoading: s.isAuthLoading,
    isAuthed: s.isAuthed,
    user: s.user,
    isSessionRecovering: s.isSessionRecovering,
  });
};

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  useAuthStore.getState().clearSession();
  sessionStorage.clear();
  localStorage.clear();
  refreshBackoff.reset();
  calls = [];
  api.defaults.adapter = adapter;
});

afterEach(() => {
  useAuthStore.getState().clearSession();
  vi.restoreAllMocks();
});

async function signIn() {
  mode = "online";
  persistOAuthSessionTokens("fresh-at");
  await useAuthStore.getState().init();
  expect(useAuthStore.getState().isAuthed).toBe(true);
  calls = [];
}

describe("init / bootstrap", () => {
  it("13. reload without network → no /auth/login redirect, recovering; `online` restores session", async () => {
    persistOAuthSessionTokens("stale-at");
    sessionStorage.clear(); // new tab / reopened browser: only the non-secret hint remains
    mode = "offline";
    await useAuthStore.getState().init();

    const s = useAuthStore.getState();
    expect(s.isAuthLoading).toBe(false);
    expect(s.isAuthed).toBe(false);
    expect(s.isSessionRecovering).toBe(true);
    const guard = guardFor("/feed");
    expect(guard.phase).toBe("recovering");
    expect(guard.redirect).toBeNull();
    expect(guard.renderChildren).toBe(false); // nothing protected without a valid session
    expect(hasStoredAuthCredentials()).toBe(true);

    mode = "online";
    refreshBackoff.reset();
    window.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(useAuthStore.getState().isAuthed).toBe(true));
    expect(useAuthStore.getState().isSessionRecovering).toBe(false);
    expect(useAuthStore.getState().token).toBe("fresh-at");
    expect(guardFor("/feed").phase).toBe("ready");
  });

  it("init with refresh 503 → recovering, not guest", async () => {
    persistOAuthSessionTokens("stale-at");
    mode = "refresh503";
    await useAuthStore.getState().init();
    expect(useAuthStore.getState().isSessionRecovering).toBe(true);
    expect(guardFor("/feed").redirect).toBeNull();
  });

  it("init with refresh 401 → guest → login redirect, hint removed", async () => {
    persistOAuthSessionTokens("stale-at");
    mode = "refresh401";
    await useAuthStore.getState().init();
    expect(useAuthStore.getState().isSessionRecovering).toBe(false);
    expect(useAuthStore.getState().isAuthed).toBe(false);
    expect(guardFor("/feed").redirect?.to).toBe("/auth/login");
    expect(hasStoredAuthCredentials()).toBe(false);
  });
});

describe("signed-in session", () => {
  it("12. visibilitychange → exactly one refresh while recovering", async () => {
    await signIn();
    useAuthStore.setState({ isSessionRecovering: true });
    document.dispatchEvent(new Event("visibilitychange"));
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() => expect(useAuthStore.getState().isSessionRecovering).toBe(false));
    expect(refreshCount()).toBe(1);
  });

  it("14. refreshMe: 401 on /users/me + 503 on refresh → session NOT cleared", async () => {
    await signIn();
    sessionStorage.setItem("meyou_session_access_token", "expired-at");
    mode = "refresh503";
    await expect(useAuthStore.getState().refreshMe()).rejects.toBeTruthy();
    const s = useAuthStore.getState();
    expect(s.isAuthed).toBe(true);
    expect(s.user?.id).toBe("u1");
    expect(s.isSessionRecovering).toBe(true);
    expect(guardFor("/feed").phase).toBe("ready");
  });

  it("refreshMe: refresh 401 → session cleared (confirmed invalid)", async () => {
    await signIn();
    sessionStorage.setItem("meyou_session_access_token", "expired-at");
    mode = "refresh401";
    await expect(useAuthStore.getState().refreshMe()).rejects.toBeTruthy();
    expect(useAuthStore.getState().isAuthed).toBe(false);
    expect(guardFor("/feed").redirect?.to).toBe("/auth/login");
  });

  it("silent refresh updates store token (socket providers follow)", async () => {
    await signIn();
    persistOAuthSessionTokens("rotated-at");
    expect(useAuthStore.getState().token).toBe("rotated-at");
  });

  it("15. explicit logout always clears, even offline", async () => {
    await signIn();
    mode = "offline";
    await useAuthStore.getState().logout().catch(() => {});
    expect(useAuthStore.getState().isAuthed).toBe(false);
    expect(getSessionAccessToken()).toBeNull();
    expect(hasStoredAuthCredentials()).toBe(false);
  });
});
