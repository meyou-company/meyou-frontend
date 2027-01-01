/**
 * Socket after silent refresh: a rotated access token of the same user keeps the connection
 * (no teardown); a server-side disconnect triggers a bounded re-auth + reconnect.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sockets = vi.hoisted(() => []);

vi.mock("socket.io-client", () => ({
  io: vi.fn((url, opts) => {
    const handlers = {};
    const s = {
      opts,
      connected: true,
      active: true,
      on: vi.fn((ev, fn) => {
        handlers[ev] = fn;
      }),
      emitLocal: (ev, ...args) => handlers[ev]?.(...args),
      connect: vi.fn(() => {
        s.connected = true;
      }),
      disconnect: vi.fn(() => {
        s.connected = false;
      }),
      removeAllListeners: vi.fn(),
    };
    sockets.push(s);
    return s;
  }),
}));

import { connectSocket, disconnectSocket, setSocketReauthHandler } from "./socket";

const jwt = (sub, n) =>
  `h.${btoa(JSON.stringify({ sub, n })).replace(/=+$/, "")}.sig`;

let unregister;

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  sockets.length = 0;
  disconnectSocket();
});

afterEach(() => {
  unregister?.();
  disconnectSocket();
  vi.restoreAllMocks();
});

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("socket session resilience", () => {
  it("same-user rotated token → same socket, no teardown; handshake reads newest token", () => {
    const a = connectSocket(jwt("u1", 1));
    sessionStorage.setItem("meyou_session_access_token", jwt("u1", 2));
    const b = connectSocket(jwt("u1", 2));
    expect(b).toBe(a);
    expect(sockets).toHaveLength(1);
    expect(a.disconnect).not.toHaveBeenCalled();
    const cb = vi.fn();
    a.opts.auth(cb);
    expect(cb).toHaveBeenCalledWith({ token: jwt("u1", 2) });
  });

  it("different user → old socket torn down", () => {
    const a = connectSocket(jwt("u1", 1));
    const b = connectSocket(jwt("u2", 1));
    expect(b).not.toBe(a);
    expect(a.disconnect).toHaveBeenCalled();
  });

  it("server disconnect → re-auth then reconnect; bounded to 3 per minute", async () => {
    const handler = vi.fn(async () => true);
    unregister = setSocketReauthHandler(handler);
    const s = connectSocket(jwt("u1", 1));
    for (let i = 0; i < 5; i += 1) {
      s.connected = false;
      s.emitLocal("disconnect", "io server disconnect");
      await flush();
    }
    expect(handler).toHaveBeenCalledTimes(3);
    expect(s.connect).toHaveBeenCalledTimes(3);
  });

  it("refused until the 18+ confirmation → no re-auth, the app is told once", async () => {
    const handler = vi.fn(async () => true);
    unregister = setSocketReauthHandler(handler);
    const told = vi.fn();
    window.addEventListener("meyou:auth-age-confirmation-required", told);
    const s = connectSocket(jwt("u1", 1));
    s.connected = false;
    s.emitLocal("auth.age_confirmation_required", {});
    s.emitLocal("disconnect", "io server disconnect");
    await flush();
    expect(told).toHaveBeenCalledTimes(1);
    expect(handler).not.toHaveBeenCalled();
    // confirmed: the next disconnect is an ordinary one again
    s.emitLocal("disconnect", "io server disconnect");
    await flush();
    expect(handler).toHaveBeenCalledTimes(1);
    window.removeEventListener("meyou:auth-age-confirmation-required", told);
  });

  it("failed re-auth (revoked session) → no reconnect", async () => {
    unregister = setSocketReauthHandler(async () => false);
    const s = connectSocket(jwt("u1", 1));
    s.connected = false;
    s.emitLocal("disconnect", "io server disconnect");
    await flush();
    expect(s.connect).not.toHaveBeenCalled();
  });

  it("client-side transport drop does not trigger re-auth (socket.io reconnects itself)", async () => {
    const handler = vi.fn(async () => true);
    unregister = setSocketReauthHandler(handler);
    const s = connectSocket(jwt("u1", 1));
    s.emitLocal("disconnect", "transport close");
    await flush();
    expect(handler).not.toHaveBeenCalled();
  });
});
