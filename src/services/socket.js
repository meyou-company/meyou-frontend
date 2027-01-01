import { io } from 'socket.io-client';

import { AGE_CONFIRMATION_REQUIRED_SOCKET_EVENT } from '../utils/ageConfirmation';
import {
  AUTH_AGE_CONFIRMATION_REQUIRED_EVENT,
  getSessionAccessToken,
  resolvedApiBaseUrl,
} from './api';

let socket = null;
let socketToken = null;

/** Called when the server drops the socket (e.g. handshake with an expired access token). */
let reauthHandler = null;
let reauthInFlight = false;
const REAUTH_WINDOW_MS = 60_000;
const REAUTH_MAX_IN_WINDOW = 3;
let reauthAttempts = [];

/**
 * Register `async () => boolean` that refreshes the session and resolves `true` when a fresh access
 * token is available. Returns an unregister function.
 */
export function setSocketReauthHandler(fn) {
  reauthHandler = fn;
  return () => {
    if (reauthHandler === fn) reauthHandler = null;
  };
}

/** `sub` claim of a JWT (no verification — only to tell "same user, rotated token" apart). */
function jwtSubject(token) {
  try {
    const part = String(token).split('.')[1];
    if (!part) return null;
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    const sub = JSON.parse(json)?.sub;
    return typeof sub === 'string' && sub ? sub : null;
  } catch {
    return null;
  }
}

function isSameUserToken(a, b) {
  const sa = jwtSubject(a);
  return Boolean(sa) && sa === jwtSubject(b);
}

/** Server-side disconnect: refresh once (bounded) and reconnect with the new token. */
async function reauthenticateAfterServerDisconnect(target) {
  if (!reauthHandler || reauthInFlight) return;
  const now = Date.now();
  reauthAttempts = reauthAttempts.filter((t) => now - t < REAUTH_WINDOW_MS);
  if (reauthAttempts.length >= REAUTH_MAX_IN_WINDOW) {
    console.warn('[socket] re-auth limit reached; waiting for the next token update');
    return;
  }
  reauthAttempts.push(now);
  reauthInFlight = true;
  try {
    const ok = await reauthHandler();
    if (ok && socket === target && !target.connected) {
      target.connect();
    }
  } catch {
    /* transient: the session layer schedules its own retry */
  } finally {
    reauthInFlight = false;
  }
}

function resolveSocketUrl() {
  const explicit = String(import.meta.env.VITE_SOCKET_URL ?? '')
    .trim()
    .replace(/\/$/, '');
  if (explicit) return explicit;

  const api = String(resolvedApiBaseUrl).replace(/\/$/, '');
  if (/^https?:\/\//i.test(api)) {
    return api.replace(/\/api$/i, '') || api;
  }

  if (import.meta.env.DEV && typeof window !== 'undefined') {
    return window.location.origin;
  }

  return typeof window !== 'undefined' ? window.location.origin : '';
}

export function connectSocket(token) {
  if (!token) return null;

  if (socket && socketToken !== token) {
    if (isSameUserToken(socketToken, token)) {
      // Rotated access token of the same user: keep the connection (no teardown / listener churn);
      // the next (re)connect handshake reads the newest token via `auth` below.
      socketToken = token;
      if (!socket.connected && !socket.active) socket.connect();
      return socket;
    }
    socket.disconnect();
    socket.removeAllListeners();
    socket = null;
    socketToken = null;
  }

  if (socket?.connected && socketToken === token) {
    return socket;
  }

  if (socket) {
    socket.connect();
    return socket;
  }

  const socketUrl = resolveSocketUrl();
  socketToken = token;
  const created = io(socketUrl, {
    // Evaluated on every (re)connect: always the newest access token of this tab.
    auth: (cb) => cb({ token: getSessionAccessToken() || socketToken }),
    withCredentials: true,
    transports: ['websocket', 'polling'],
  });
  socket = created;

  created.on('connect', () => {
    console.log('🟢 SOCKET CONNECTED', created.id, 'url=', socketUrl);
  });

  created.on('connect_error', (err) => {
    console.error('🔴 SOCKET ERROR', err?.message ?? err);
  });

  // Refused until the 18+ confirmation: a new token would not help, so no re-auth; the providers reconnect
  // when the confirmation is stored.
  let ageRefused = false;
  created.on(AGE_CONFIRMATION_REQUIRED_SOCKET_EVENT, () => {
    ageRefused = true;
    window.dispatchEvent(new CustomEvent(AUTH_AGE_CONFIRMATION_REQUIRED_EVENT));
  });

  created.on('disconnect', (reason) => {
    console.log('⚪ SOCKET DISCONNECTED', reason);
    // Socket.IO does not reconnect after a server-side disconnect (expired/invalid token on the
    // handshake, revoked session). Refresh once and reconnect; a revoked session ends in logout there.
    if (ageRefused) {
      ageRefused = false;
      return;
    }
    if (reason === 'io server disconnect') {
      void reauthenticateAfterServerDisconnect(created);
    }
  });

  return created;
}

export function getSocket() {
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket?.removeAllListeners();
  socket = null;
  socketToken = null;
  reauthAttempts = [];
}
