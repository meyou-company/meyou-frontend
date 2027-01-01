/**
 * The referral code of a registration link (`/auth/register?ref=CODE`). It waits in this browser until the new account is
 * signed in for the first time (email confirmation or Google), is sent once and is then forgotten.
 */
const KEY = "lunmeyo_ref";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const CODE = /^[2-9A-HJKMNP-Z]{10}$/;

export function rememberReferral(search) {
  const code = new URLSearchParams(search).get("ref")?.trim().toUpperCase() ?? "";
  if (!CODE.test(code)) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() }));
  } catch {
    /* no storage: the registration works without it */
  }
}

export function pendingReferral() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && CODE.test(saved.code) && Date.now() - saved.at < MAX_AGE_MS) return saved.code;
    localStorage.removeItem(KEY);
  } catch {
    /* nothing is waiting */
  }
  return null;
}

export function forgetReferral() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to forget */
  }
}
