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

/**
 * Digits entered into one cell. Several at once (autofill from a letter, fast typing) are spread over the next cells;
 * a digit typed over a filled cell replaces it. Returns the new cells and the cell to focus.
 */
export function enterDigits(code, index, raw) {
  const old = code[index];
  let typed = String(raw ?? "").replace(/\D/g, "");
  if (old && typed.length > 1) {
    if (typed.startsWith(old)) typed = typed.slice(old.length);
    else if (typed.endsWith(old)) typed = typed.slice(0, -old.length);
  }
  const next = [...code];
  if (!typed) next[index] = "";
  [...typed].slice(0, code.length - index).forEach((digit, i) => {
    next[index + i] = digit;
  });
  return { next, focus: Math.min(index + typed.length, code.length - 1) };
}
