/**
 * Self-declared 18+ confirmation (a checkbox), NOT age verification: nobody checks a document here.
 * The backend stores its date in `user.ageConfirmedAt` (meyou-api docs/PROFILE_VALIDATION_API.md §2).
 */
export const AGE_CONFIRMATION_PATH = '/users/age-confirmation';

/** Open without a confirmation: the screen itself and the page where the account can be deleted. */
const PATHS_WITHOUT_CONFIRMATION = new Set([AGE_CONFIRMATION_PATH, '/settings/security']);

export function isOpenWithoutAgeConfirmation(path) {
  return PATHS_WITHOUT_CONFIRMATION.has(path);
}

/**
 * A finished profile without a stored confirmation (older accounts, Google sign-up): asked once, same rule as mobile
 * (`onboardingStep`). Only an explicit `null` counts: an API that does not send the field never blocks anyone.
 * An unfinished profile is asked by the completion form instead.
 */
export function needsAgeConfirmation(user) {
  return user?.profileCompleted === true && user.ageConfirmedAt === null;
}
