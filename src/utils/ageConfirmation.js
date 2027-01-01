/**
 * Self-declared 18+ confirmation (a checkbox), NOT age verification: nobody checks a document here.
 * The backend stores its date in `user.ageConfirmedAt` (meyou-api docs/PROFILE_VALIDATION_API.md §2).
 */
export const AGE_CONFIRMATION_PATH = '/users/age-confirmation';

/** The page where the account can be deleted: reachable before onboarding is finished. */
export const ACCOUNT_DELETION_PATH = '/settings/security';

/** Open without a confirmation: the screen itself and the page where the account can be deleted. */
const PATHS_WITHOUT_CONFIRMATION = new Set([AGE_CONFIRMATION_PATH, ACCOUNT_DELETION_PATH]);

export function isOpenWithoutAgeConfirmation(path) {
  return PATHS_WITHOUT_CONFIRMATION.has(path);
}

/** Error code (HTTP 403) and socket event of the server gate (meyou-api docs/AGE_ACCESS_GATE.md). */
export const AGE_CONFIRMATION_REQUIRED_CODE = 'AGE_CONFIRMATION_REQUIRED';
export const AGE_CONFIRMATION_REQUIRED_SOCKET_EVENT = 'auth.age_confirmation_required';

/**
 * No live connections until the confirmation is stored, whatever the onboarding step: the server may refuse them.
 * Only an explicit `null` counts.
 */
export function canUseRealtime(user) {
  return Boolean(user) && user.ageConfirmedAt !== null;
}

/**
 * A finished profile without a stored confirmation (older accounts, Google sign-up): asked once, same rule as mobile
 * (`onboardingStep`). Only an explicit `null` counts: an API that does not send the field never blocks anyone.
 * An unfinished profile is asked by the completion form instead.
 */
export function needsAgeConfirmation(user) {
  return user?.profileCompleted === true && user.ageConfirmedAt === null;
}
