import { useEffect, useRef } from "react";

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keyboard of an open dialog: focus moves in and returns afterwards, Tab stays inside, Escape closes.
 * `active` is false while another dialog is open above this one.
 */
export function useDialogKeys(ref, { active = true, onClose, onKey }) {
  const handlers = useRef({ onClose, onKey });
  useEffect(() => {
    handlers.current = { onClose, onKey };
  });

  useEffect(() => {
    const before = document.activeElement;
    ref.current?.focus({ preventScroll: true });
    return () => {
      if (before?.isConnected) before.focus?.({ preventScroll: true });
    };
  }, [ref]);

  useEffect(() => {
    if (!active) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        handlers.current.onClose?.();
        return;
      }
      if (event.key !== "Tab") {
        handlers.current.onKey?.(event);
        return;
      }
      const items = [...(ref.current?.querySelectorAll(FOCUSABLE) ?? [])];
      if (!items.length) return;
      const at = items.indexOf(document.activeElement);
      const edge = event.shiftKey ? 0 : items.length - 1;
      if (at >= 0 && at !== edge) return;
      event.preventDefault();
      items[event.shiftKey ? items.length - 1 : 0].focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [active, ref]);
}
