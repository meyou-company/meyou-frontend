/** Copies plain text. Returns false when the browser refuses, so the caller can say so. */
export async function copyText(text) {
  const value = String(text ?? "");
  if (!value) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    /* no permission or an embedded browser: use the old way below */
  }
  const field = document.createElement("textarea");
  const focused = document.activeElement;
  field.value = value;
  field.readOnly = true;
  // 16px: a smaller font makes iOS zoom the page on focus.
  field.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
  document.body.appendChild(field);
  try {
    field.focus({ preventScroll: true });
    field.setSelectionRange(0, value.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
    focused?.focus?.({ preventScroll: true });
  }
}
