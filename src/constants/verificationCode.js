/** Keep in sync with API resend cooldown (60 seconds). */
export const RESEND_COOLDOWN_SECONDS = 60;

/**
 * Emailed codes have 6 digits when the client asks for them; the API answers with the length it sent. An API that does
 * not know the parameter ignores it and sends 4 digits.
 */
export const SIX_DIGIT_CODE_PARAMS = { codeLength: 6 };

export function codeCells(codeLength) {
  return codeLength === 6 ? 6 : 4;
}
