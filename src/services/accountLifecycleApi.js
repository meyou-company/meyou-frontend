import { api } from './api';

/**
 * Account lifecycle actions of the signed-in owner (backend PR #73, `meyou-api` AccountLifecycleUsersController).
 *
 * Identity confirmation travels in the body of the action itself:
 * - `password` (accounts with a password) or `emailCode` (accounts without one, from `sendReauthCode`);
 * - plus `mfaCode` + `mfaMethod` ('totp' | 'backup') when 2FA is enabled.
 * A missing field → `401 REAUTH_REQUIRED` with `details.required` (nothing is verified or consumed), so an empty
 * body is a safe way to learn what this account must provide. A disabled feature → `403 *_UNAVAILABLE`.
 * On success the server ends every session of the account (and clears the browser auth cookies).
 */

export const ACCOUNT_OPERATIONS = Object.freeze({
  DEACTIVATE: 'DEACTIVATE',
  REQUEST_DELETION: 'REQUEST_DELETION',
});

/** 401 answers about the confirmation itself: never a reason to refresh the session and repeat the action. */
const REAUTH_401_CODES = Object.freeze([
  'REAUTH_REQUIRED',
  'INVALID_CREDENTIALS',
  'INVALID_VERIFICATION_CODE',
  'VERIFICATION_CODE_EXPIRED',
  'MFA_INVALID_CODE',
  'MFA_CHALLENGE_EXPIRED',
]);

const ACTION_CONFIG = Object.freeze({ noRefreshOn401Codes: REAUTH_401_CODES });

/** Only the fields the contract knows, and only when filled in. */
function reauthBody(input = {}) {
  const body = {};
  if (input.password) body.password = input.password;
  if (input.emailCode) body.emailCode = input.emailCode;
  if (input.mfaCode && input.mfaMethod) {
    body.mfaCode = input.mfaCode;
    body.mfaMethod = input.mfaMethod;
  }
  return body;
}

export const accountLifecycleApi = {
  /** `{ lifecycleState: 'DEACTIVATED', deactivatedAt }` */
  async deactivate(input) {
    const { data } = await api.post('/users/me/deactivate', reauthBody(input), ACTION_CONFIG);
    return data;
  },

  /** `{ lifecycleState: 'PENDING_DELETION', deletionRequestedAt, scheduledDeletionAt }` */
  async requestDeletion(input) {
    const { data } = await api.post('/users/me/deletion', reauthBody(input), ACTION_CONFIG);
    return data;
  },

  /** Email code for accounts without a password. `202 { expiresInSec }` */
  async sendReauthCode(operation) {
    const { data } = await api.post('/users/me/reauth-code', { operation });
    return data;
  },

  run(operation, input) {
    return operation === ACCOUNT_OPERATIONS.DEACTIVATE
      ? accountLifecycleApi.deactivate(input)
      : accountLifecycleApi.requestDeletion(input);
  },
};
