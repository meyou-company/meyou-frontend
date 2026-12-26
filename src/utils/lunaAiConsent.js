/**
 * Version of the consent text of the Luna chat (`luna.aiConsent` in the locales). Change it together with the texts here
 * and in the mobile app, and `LUNA_AI_CONSENT_TEXT_VERSION` of the backend.
 */
export const LUNA_AI_CONSENT_TEXT_VERSION = "2026-12-26.1";

const REFUSALS = { LUNA_AI_CONSENT_REQUIRED: "OFF", LUNA_AI_CONSENT_OUTDATED: "OUTDATED" };

/** An older server and the demo mode do not ask for a consent. */
export const needsLunaAiConsent = (consent) => Boolean(consent?.required) && consent.status !== "ACTIVE";

/** The server refused a request because of the consent: its new state; null for every other error. */
export function refusedConsent(error, before) {
  const data = error?.response?.data;
  const status = REFUSALS[data?.code];
  if (!status) return null;
  return {
    textVersion: LUNA_AI_CONSENT_TEXT_VERSION,
    ...before,
    ...(data.details?.textVersion ? { textVersion: data.details.textVersion } : {}),
    required: true,
    status,
  };
}
