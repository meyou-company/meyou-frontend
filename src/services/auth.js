import { SIX_DIGIT_CODE_PARAMS } from "../constants/verificationCode";
import { api, postSessionRefresh } from "./api";
import { dedupeAsync } from "../utils/dedupeAsync";

const ME_DEDUPE_KEY = "auth:me";

/** A wrong password or 2FA code is no reason to refresh the session and send it again: that counts as a second attempt. */
const STEP_UP_CONFIG = Object.freeze({
  noRefreshOn401Codes: Object.freeze([
    "INVALID_CREDENTIALS",
    "REAUTH_REQUIRED",
    "MFA_STEP_UP_REQUIRED",
    "MFA_INVALID_CODE",
    "MFA_TOTP_REPLAY",
    "INVALID_VERIFICATION_CODE",
    "VERIFICATION_CODE_EXPIRED",
  ]),
});

const REACTIVATION_REQUEST_CONFIG = Object.freeze({ skipAuth: true, skipBearer: true });

export const authApi = {
  // ===== AUTH =====
  async register(payload) {
    const { data } = await api.post("/auth/register", payload, {
      params: SIX_DIGIT_CODE_PARAMS,
    });
    return data;
  },

  async login(payload) {
    const { data } = await api.post("/auth/login", payload, { skipAuth: true });
    return data;
  },

  async verifyMfa({ challengeToken, code, method }) {
    const { data } = await api.post(
      "/auth/mfa/verify",
      { challengeToken, code, method },
      { skipAuth: true },
    );
    return data;
  },

  async getTotpStatus() {
    const { data } = await api.get("/auth/totp/status");
    return data;
  },

  /**
   * `{ password }` or `{ emailCode }` confirms the owner. An empty request answers `401 REAUTH_REQUIRED` with
   * `details.required` and counts nothing; an API without the confirmation starts at once.
   */
  async startTotpSetup(identity = {}) {
    const { data } = await api.post("/auth/totp/setup", identity, STEP_UP_CONFIG);
    return data;
  },

  /** One-time code for accounts without a password (Google). */
  async sendTotpSetupCode() {
    const { data } = await api.post("/auth/totp/setup/email-code");
    return data;
  },

  async confirmTotpSetup(code) {
    const { data } = await api.post("/auth/totp/confirm", { code }, STEP_UP_CONFIG);
    return data;
  },

  async disableTotp(payload) {
    const { data } = await api.post("/auth/totp/disable", payload, STEP_UP_CONFIG);
    return data;
  },

  async regenerateTotpBackup(payload) {
    const { data } = await api.post("/auth/totp/backup/regenerate", payload, STEP_UP_CONFIG);
    return data;
  },

  async refresh() {
    const { data } = await postSessionRefresh();
    return data;
  },

  /** One-time Google OAuth code → access token (+ refresh in httpOnly cookie). */
  async exchangeOAuthCode(code) {
    const { data } = await api.post(
      "/auth/oauth/exchange",
      { code },
      { skipAuth: true },
    );
    return data;
  },

  // ===== ACCOUNT LIFECYCLE (reactivation screen, no session) =====
  // One-time token from a refused login. No Bearer (no session exists) and no refresh-on-401.

  /** Restore a deactivated account / cancel a scheduled deletion → new session (cookies + access token). */
  async reactivate(reactivationToken) {
    const { data } = await api.post(
      "/auth/reactivate",
      { reactivationToken },
      REACTIVATION_REQUEST_CONFIG,
    );
    return data;
  },

  /** Email code for deletion from the reactivation screen (accounts without a password). */
  async requestReactivationEmailCode(reactivationToken) {
    const { data } = await api.post(
      "/auth/reactivation/email-code",
      { reactivationToken },
      REACTIVATION_REQUEST_CONFIG,
    );
    return data;
  },

  /** Request deletion without restoring the account (no session is issued). */
  async requestDeletionFromReactivation({ reactivationToken, emailCode }) {
    const body = emailCode ? { reactivationToken, emailCode } : { reactivationToken };
    const { data } = await api.post(
      "/auth/reactivation/delete",
      body,
      REACTIVATION_REQUEST_CONFIG,
    );
    return data;
  },

  async logout() {
    await api.post("/auth/logout");
  },

  async logoutAll() {
    await api.post("/auth/logout-all");
  },

  async listSessions() {
    const { data } = await api.get("/auth/sessions");
    return data;
  },

  async listSecurityEvents({ limit = 30, cursor } = {}) {
    const params = new URLSearchParams();
    params.set("limit", String(limit));
    if (cursor) params.set("cursor", cursor);
    const { data } = await api.get(`/auth/security-events?${params.toString()}`);
    return data;
  },

  async revokeSession(sessionId) {
    await api.delete(`/auth/sessions/${sessionId}`);
  },

  async updateLoginAlerts(enabled) {
    const { data } = await api.patch("/auth/login-alerts", { enabled });
    return data;
  },

  // ===== USER =====
  /** GET /users/me — deduped by default; pass { force: true } after profile edits. */
  async me(options = {}) {
    const force = options?.force === true;
    if (force) {
      const { data } = await api.get("/users/me");
      return data;
    }
    return dedupeAsync(ME_DEDUPE_KEY, async () => {
      const { data } = await api.get("/users/me");
      return data;
    });
  },

  // ===== EMAIL VERIFICATION =====
  async verifyEmail(code) {
    const { data } = await api.post("/verification/confirm", { code });
    return data;
  },

  async resendEmailCode() {
    const { data } = await api.post("/verification/resend", undefined, {
      params: SIX_DIGIT_CODE_PARAMS,
    });
    return data;
  },

  async verificationStatus() {
    const { data } = await api.get("/verification/status");
    return data;
  },

  // ===== PASSWORD RESET =====
  async verifyResetCode({ email, code }) {
    const { data } = await api.post("/auth/verify-reset-code", { email, code });
    return data;
  },

  async resetPassword({ email, code, newPassword }) {
    const { data } = await api.post("/auth/reset-password", { email, code, newPassword });
    return data;
  },

  async uploadAvatar(file) {
    const fd = new FormData();
    fd.append("avatar", file);
    const { data } = await api.post("/users/avatar", fd, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data;
  },

  async deleteAvatar() {
    const { data } = await api.delete("/users/avatar");
    return data;
  },
};
