import { create } from 'zustand';
import {
  AUTH_ACCESS_TOKEN_UPDATED_EVENT,
  AUTH_AGE_CONFIRMATION_REQUIRED_EVENT,
  AUTH_REFRESH_DEFERRED_EVENT,
  AUTH_REFRESH_RECOVERED_EVENT,
  AUTH_SESSION_CLEARED_EVENT,
  clearOAuthSessionTokens,
  clearSessionAccessToken,
  clearSessionHint,
  getSessionAccessToken,
  persistOAuthSessionTokens,
  refreshAccessToken,
  refreshBackoff,
} from '../services/api';
import { classifyRefreshFailure } from '../services/sessionRefresh';
import { authApi } from '../services/auth';
import { ensureAccessTokenInStore, pickAccessToken } from '../services/authSession';
import { dispatchAuthLogoutStarted } from '../utils/authEvents';
import { passwordApi } from '../services/passwordApi';
import { disconnectSocket, setSocketReauthHandler } from '../services/socket';
import { useMessagesStore } from './useMessagesStore';
import { useLunaStore } from './useLunaStore';
import { useMessengerCacheStore } from './useMessengerCacheStore';
import { useGuestPreviewStore } from './useGuestPreviewStore';
import { useGiftSendStore } from './useGiftSendStore';
import { shouldRunAuthBootstrap } from '../constants/publicRoutes';
import { saveMfaChallenge } from '../utils/mfaChallengeStorage';
import {
  captureReactivationFromError,
  clearReactivation,
  describeAuthError,
} from '../utils/reactivationSession';
import { clearAllPostFeedCaches, clearFirstPageFeedCache } from '../utils/feedCache';
import { clearAllPostLikeOverrides } from '../utils/postLikePersistence';
import {
  clearChatMediaDeliveryCache,
  setChatMediaDeliveryScope,
} from '../utils/chatMediaDeliveryCache';
import {
  clearPendingAppNavigation,
  clearPendingAppNavigationIfUserChanged,
} from '../utils/pendingAppNavigation';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const OAUTH_CALLBACK_PATHS = new Set(['/auth/google/success', '/auth/callback']);

let initCompleted = false;
let initInFlight = null;

function markInitDone() {
  initCompleted = true;
}

function resetInitState() {
  initCompleted = false;
  initInFlight = null;
}

function isOAuthCallbackPath() {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/$/, '') || '/';
  return OAUTH_CALLBACK_PATHS.has(path);
}

/**
 * Session recovery after TRANSIENT failures (offline, timeout, 5xx, 503, 429, 403 CSRF, 409):
 * local auth is kept, a retry runs on a backoff timer, `online` or tab focus. The backoff gate in
 * api.js prevents any request storm; nothing here can call the network more often than it allows.
 */
const RECOVERY_MIN_DELAY_MS = 1000;
let recoveryTimer = null;

function cancelSessionRecovery() {
  if (recoveryTimer) {
    clearTimeout(recoveryTimer);
    recoveryTimer = null;
  }
}

function scheduleSessionRecovery() {
  cancelSessionRecovery();
  const delay = Math.max(RECOVERY_MIN_DELAY_MS, refreshBackoff.msUntilNextAttempt());
  recoveryTimer = setTimeout(() => {
    recoveryTimer = null;
    void useAuthStore.getState().recoverSession();
  }, delay);
}

function isTransientError(err) {
  if (err?.isTransientAuthError) return true;
  return err?.response?.status !== 401;
}

function clearAuthSession(set) {
  cancelSessionRecovery();
  clearReactivation();
  refreshBackoff.reset();
  clearSessionHint();
  disconnectSocket();
  clearOAuthSessionTokens();
  clearAllPostFeedCaches();
  clearAllPostLikeOverrides();
  clearChatMediaDeliveryCache();
  setChatMediaDeliveryScope('');
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem('current-user-avatar');
    }
  } catch {
    /* ignore */
  }
  useMessagesStore.getState().reset();
  useMessengerCacheStore.getState().reset();
  useLunaStore.getState().resetSession();
  useGiftSendStore.getState().reset();
  useGuestPreviewStore.getState().setEnabled(false);
  resetInitState();
  clearPendingAppNavigation();
  set({ user: null, token: null, isAuthed: false, isSessionRecovering: false });
}

function setGuestSession(set) {
  cancelSessionRecovery();
  clearOAuthSessionTokens();
  set({ user: null, token: null, isAuthed: false, isSessionRecovering: false });
  markInitDone();
}

async function loadMeWithRetry(retries = 2, delayMs = 200) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await authApi.me({ force: attempt > 0 });
    } catch (e) {
      lastErr = e;
      const status = e?.response?.status;
      if (status === 401) break;
      if (attempt === retries) break;
      await sleep(delayMs);
    }
  }
  throw lastErr;
}

export const useAuthStore = create((set, get) => ({
  user: null,
  token: null,
  isAuthLoading: true,
  isAuthed: false,
  /** Session kept after a temporary failure; a retry is scheduled. Never grants API access by itself. */
  isSessionRecovering: false,

  setUserPatch: (patch) =>
    set((s) => ({
      user: s.user ? { ...s.user, ...patch } : s.user,
    })),

  setUser: (user) =>
    set((state) => {
      const token = state.token ?? getSessionAccessToken();
      return {
        user,
        token,
        isAuthed: Boolean(user && token),
      };
    }),

  setToken: (token) => set({ token }),

  clearSession: () => clearAuthSession(set),

  init: async () => {
    if (initCompleted) return;
    if (initInFlight) return initInFlight;

    initInFlight = (async () => {
      set({ isAuthLoading: true });

      if (isOAuthCallbackPath()) {
        set({ isAuthLoading: false });
        markInitDone();
        return;
      }

      if (!shouldRunAuthBootstrap()) {
        setGuestSession(set);
        set({ isAuthLoading: false });
        initInFlight = null;
        return;
      }

      try {
        try {
          const user = await authApi.me({ force: true });
          const token = await ensureAccessTokenInStore(
            set,
            user,
            getSessionAccessToken(),
          );
          if (token) {
            markInitDone();
            set({ isSessionRecovering: false });
            return;
          }
        } catch (e) {
          // A 401 that already went through a TRANSIENT refresh failure is not a dead session.
          if (e?.response?.status === 401 && !e?.isTransientAuthError) {
            clearSessionAccessToken();
            set({ token: null });
          } else {
            throw e;
          }
        }

        try {
          const refreshRes = await refreshAccessToken({ clearOnInvalid: false });
          const user = await authApi.me({ force: true });
          const token = await ensureAccessTokenInStore(
            set,
            user,
            pickAccessToken(refreshRes?.data) ?? getSessionAccessToken(),
          );
          if (token) {
            markInitDone();
            set({ isSessionRecovering: false });
            return;
          }
        } catch (e) {
          // Only a confirmed invalid session (401 from /auth/refresh) makes this tab a guest.
          if (!isTransientError(e)) {
            clearSessionHint();
            setGuestSession(set);
            return;
          }
          throw e;
        }

        setGuestSession(set);
      } catch (err) {
        if (isTransientError(err)) {
          // Offline / API or Redis down / 429 / CSRF misconfig: keep the (cookie) session, no login
          // redirect; retry with backoff. Protected data still needs a valid access token.
          console.log(
            '[init] session restore deferred:',
            err?.response?.status ?? err?.code ?? err?.message,
          );
          set({ isSessionRecovering: true });
          scheduleSessionRecovery();
        } else {
          setGuestSession(set);
        }
      } finally {
        set({ isAuthLoading: false });
        initInFlight = null;
      }
    })();

    return initInFlight;
  },

  /** After POST /auth/mfa/verify — full session (SEC-006). */
  completeMfaLogin: async (loginPayload) => {
    clearFirstPageFeedCache();
    set({ isAuthLoading: true });
    try {
      const previousUserId = useAuthStore.getState().user?.id;
      const user =
        loginPayload.user ?? (await loadMeWithRetry(3, 250));
      clearPendingAppNavigationIfUserChanged(previousUserId, user?.id);
      const accessToken = pickAccessToken(loginPayload);
      persistOAuthSessionTokens(accessToken);
      useGuestPreviewStore.getState().setEnabled(false);
      setChatMediaDeliveryScope(user?.id ?? '');
      set({ user, token: accessToken, isAuthed: true });
      markInitDone();
      return { ok: true, user };
    } catch (e) {
      return { ok: false, error: e };
    } finally {
      set({ isAuthLoading: false });
    }
  },

  /**
   * After POST /auth/reactivate (account lifecycle): the only place a session starts from the reactivation
   * screen. Stale local session data of the revoked sessions is dropped first; the new access token comes
   * from the response, the refresh token from the httpOnly cookie the same response set.
   */
  completeReactivation: async (payload) => {
    clearReactivation();
    clearFirstPageFeedCache();
    const accessToken = pickAccessToken(payload);
    if (!accessToken) {
      return { ok: false, error: new Error('Reactivation returned no access token') };
    }
    try {
      const previousUserId = useAuthStore.getState().user?.id;
      clearOAuthSessionTokens();
      persistOAuthSessionTokens(accessToken);
      const user = payload.user ?? (await loadMeWithRetry(3, 250));
      clearPendingAppNavigationIfUserChanged(previousUserId, user?.id);
      useGuestPreviewStore.getState().setEnabled(false);
      setChatMediaDeliveryScope(user?.id ?? '');
      set({ user, token: accessToken, isAuthed: true, isSessionRecovering: false });
      markInitDone();
      return { ok: true, user };
    } catch (e) {
      return { ok: false, error: e };
    }
  },

  login: async (payload) => {
    clearFirstPageFeedCache();
    clearReactivation();
    set({ isAuthLoading: true });
    try {
      const res = await authApi.login(payload);
      if (res?.mfaRequired && res.challengeToken) {
        saveMfaChallenge({
          challengeToken: res.challengeToken,
          expiresInSec: res.expiresInSec,
        });
        return { ok: true, mfaRequired: true };
      }
      const previousUserId = useAuthStore.getState().user?.id;
      const user = await loadMeWithRetry(3, 250);
      clearPendingAppNavigationIfUserChanged(previousUserId, user?.id);
      const accessToken = pickAccessToken(res);
      persistOAuthSessionTokens(accessToken);
      useGuestPreviewStore.getState().setEnabled(false);
      setChatMediaDeliveryScope(user?.id ?? '');
      set({ user, token: accessToken, isAuthed: true });
      markInitDone();
      return { ok: true };
    } catch (e) {
      // Account lifecycle: deactivated / pending deletion / suspended owner → reactivation screen, no session.
      const reactivationRequired = captureReactivationFromError(e, { source: 'password' });
      // Never log the response body (it may carry one-time credentials).
      console.error('[login] failed:', describeAuthError(e));
      return { ok: false, error: e, reactivationRequired };
    } finally {
      set({ isAuthLoading: false });
    }
  },

  register: async (payload) => {
    set({ isAuthLoading: true });
    try {
      const res = await authApi.register(payload);
      const accessToken = pickAccessToken(res);
      persistOAuthSessionTokens(accessToken);
      disconnectSocket();
      resetInitState();
      set({ user: null, token: accessToken, isAuthed: false });
      return { ok: true, requiresEmailVerification: true };
    } catch (e) {
      return { ok: false, error: e };
    } finally {
      set({ isAuthLoading: false });
    }
  },

  verifyEmailCode: async ({ code }) => {
    clearFirstPageFeedCache();
    set({ isAuthLoading: true });
    try {
      await authApi.verifyEmail(code);
      const user = await loadMeWithRetry(3, 250);
      await ensureAccessTokenInStore(set, user);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e };
    } finally {
      set({ isAuthLoading: false });
    }
  },

  resendEmailCode: async () => {
    set({ isAuthLoading: true });
    try {
      const data = await authApi.resendEmailCode();
      return { ok: true, codeLength: data?.codeLength };
    } catch (e) {
      return { ok: false, error: e };
    } finally {
      set({ isAuthLoading: false });
    }
  },

  verifyResetCode: async ({ email, code }) => {
    set({ isAuthLoading: true });
    try {
      const data = await passwordApi.verifyResetCode({ email, code });
      if (data?.valid === false) {
        return { ok: false, error: new Error("Invalid reset code") };
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e };
    } finally {
      set({ isAuthLoading: false });
    }
  },

  resetPassword: async ({ email, code, token, newPassword }) => {
    set({ isAuthLoading: true });
    try {
      if (token) await passwordApi.resetPasswordByLink({ token, newPassword });
      else await passwordApi.resetPassword({ email, code, newPassword });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e };
    } finally {
      set({ isAuthLoading: false });
    }
  },

  forgotPassword: async (email) => {
    set({ isAuthLoading: true });
    try {
      const data = await passwordApi.forgotPassword(email);
      return { ok: true, codeLength: data?.codeLength, linkIncluded: data?.linkIncluded };
    } catch (e) {
      return { ok: false, error: e };
    } finally {
      set({ isAuthLoading: false });
    }
  },

  refreshMe: async () => {
    try {
      const user = await authApi.me({ force: true });
      const token = await ensureAccessTokenInStore(
        set,
        user,
        getSessionAccessToken(),
      );
      if (token) return user;
      throw Object.assign(new Error('refreshMe: missing access token'), {
        response: { status: 401 },
      });
    } catch (e) {
      const status = e?.response?.status;
      if (status === 401) {
        try {
          const refreshRes = await refreshAccessToken();
          const user = await authApi.me({ force: true });
          const token = await ensureAccessTokenInStore(
            set,
            user,
            pickAccessToken(refreshRes?.data) ?? getSessionAccessToken(),
          );
          if (!token) {
            clearAuthSession(set);
            throw new Error('refreshMe: refresh succeeded without access token');
          }
          return user;
        } catch (e2) {
          // Temporary failures keep the session (retry is scheduled); only 401 from refresh ends it.
          if (classifyRefreshFailure(e2) === 'invalid' && !e2?.isTransientAuthError) {
            clearAuthSession(set);
          }
          throw e2;
        }
      }
      throw e;
    }
  },

  /** Retry after a transient failure (timer / `online` / tab focus). Bounded by the refresh backoff gate. */
  recoverSession: async ({ manual = false } = {}) => {
    if (!get().isSessionRecovering) return;
    // Manual "Try again" may skip the wait (one request per click; refresh stays single-flight).
    if (manual) refreshBackoff.reset();
    if (!refreshBackoff.canAttemptNow()) {
      scheduleSessionRecovery();
      return;
    }
    if (!get().isAuthed) {
      // Bootstrap never completed: run it again (loading state → no login flicker).
      resetInitState();
      await get().init();
      return;
    }
    try {
      await refreshAccessToken();
      set({ isSessionRecovering: false });
    } catch (err) {
      if (isTransientError(err)) scheduleSessionRecovery();
    }
  },

  logout: async () => {
    // Per-user media (music) stops right away, not after the logout request returns.
    dispatchAuthLogoutStarted();
    try {
      await authApi.logout();
    } finally {
      clearAuthSession(set);
    }
  },
}));

if (typeof window !== 'undefined') {
  window.addEventListener(AUTH_SESSION_CLEARED_EVENT, () => {
    useAuthStore.getState().clearSession();
  });

  // Silent refresh rotated the access token: keep store (and socket providers) on the newest one.
  window.addEventListener(AUTH_ACCESS_TOKEN_UPDATED_EVENT, (event) => {
    const accessToken = event?.detail?.accessToken;
    const state = useAuthStore.getState();
    if (accessToken && state.isAuthed && state.token !== accessToken) {
      useAuthStore.setState({ token: accessToken });
    }
  });

  window.addEventListener(AUTH_REFRESH_DEFERRED_EVENT, () => {
    const state = useAuthStore.getState();
    if (!state.isAuthed && !state.isSessionRecovering) return; // guests / bootstrap handle their own
    useAuthStore.setState({ isSessionRecovering: true });
    scheduleSessionRecovery();
  });

  window.addEventListener(AUTH_REFRESH_RECOVERED_EVENT, () => {
    if (useAuthStore.getState().isAuthed) {
      cancelSessionRecovery();
      useAuthStore.setState({ isSessionRecovering: false });
    }
  });

  // The stored account looked confirmed (or the API did not send the field) but the server disagrees: read it again
  // once; `ProfileGuard` then opens the confirmation. Already known as unconfirmed → nothing to ask.
  let ageRecheck = null;
  window.addEventListener(AUTH_AGE_CONFIRMATION_REQUIRED_EVENT, () => {
    const { isAuthed, user, refreshMe } = useAuthStore.getState();
    if (!isAuthed || user?.ageConfirmedAt === null || ageRecheck) return;
    ageRecheck = refreshMe()
      .catch(() => {})
      .finally(() => {
        ageRecheck = null;
      });
  });

  const recoverNow = () => {
    if (useAuthStore.getState().isSessionRecovering) {
      void useAuthStore.getState().recoverSession();
    }
  };
  window.addEventListener('online', recoverNow);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') recoverNow();
    });
  }

  // Socket dropped by the server (expired access token on the handshake / revoked session).
  setSocketReauthHandler(async () => {
    if (!useAuthStore.getState().isAuthed) return false;
    try {
      await refreshAccessToken();
      return true;
    } catch {
      return false;
    }
  });
}
