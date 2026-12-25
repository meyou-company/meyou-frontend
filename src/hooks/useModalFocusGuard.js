import { useEffect } from 'react';
import { isOpenModal, isVisible, topModal } from '../utils/topModal';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), ' +
  'textarea:not([disabled]), audio[controls], video[controls], [contenteditable="true"], [tabindex]';
/** Rendered next to the dialog but used from it: select options, context menus, the emoji picker. */
const LAYER = '[role="listbox"], [role="menu"], [role="dialog"], [role="alertdialog"], [data-modal-scroll-portal]';

const focusable = (modal) =>
  [...modal.querySelectorAll(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && isVisible(el));
const focusLost = () => !document.activeElement || document.activeElement === document.body;

/**
 * Keyboard focus of every dialog with `aria-modal="true"` (used once, in App): it moves into a dialog that opens,
 * Tab stays inside, and it returns to the control that opened the dialog when that closes.
 * A dialog that places focus itself keeps its own choice.
 */
export function useModalFocusGuard() {
  useEffect(() => {
    const open = []; // { modal, trail }: the dialogs from the bottom to the top
    let trail = []; // controls used last, the newest first; a menu item is gone by the time its dialog closes
    let frame = 0;

    const remember = (el) => {
      if (!(el instanceof HTMLElement) || el === document.body) return;
      trail = [el, ...trail.filter((other) => other !== el)].slice(0, 6);
    };

    const sync = () => {
      frame = 0;
      let closed = null;
      while (open.length && !isOpenModal(open.at(-1).modal)) closed = open.pop();

      const modal = topModal();
      if (modal && !open.some((entry) => entry.modal === modal)) {
        open.push({ modal, trail: trail.filter((el) => !modal.contains(el)) });
        if (!modal.contains(document.activeElement)) {
          if (!modal.hasAttribute('tabindex')) modal.setAttribute('tabindex', '-1');
          modal.focus({ preventScroll: true });
        }
        return;
      }
      // A call folded to its small window is still there and keeps focus.
      const hidden = closed && !isVisible(closed.modal) && closed.modal.contains(document.activeElement);
      if (!closed || !(focusLost() || hidden)) return;
      const back = closed.trail.find((el) => el.isConnected && isVisible(el) && (!modal || modal.contains(el)));
      (back ?? modal)?.focus({ preventScroll: true });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(sync);
    };

    const onFocusIn = (event) => remember(event.target);
    // Safari does not focus a clicked button.
    const onPointerDown = (event) => remember(event.target.closest?.('button, a[href], [tabindex]'));
    const onKeyDown = (event) => {
      if (event.key !== 'Tab' || event.defaultPrevented) return;
      const modal = topModal();
      if (!modal) return;
      const active = document.activeElement;
      const inside = modal.contains(active);
      if (!inside && active?.closest(LAYER)) return;
      const items = focusable(modal);
      const edge = event.shiftKey ? items[0] : items.at(-1);
      if (items.length && inside && active !== edge && !(event.shiftKey && active === modal)) return;
      event.preventDefault();
      (event.shiftKey ? items.at(-1) : items[0])?.focus();
    };

    const observer = new MutationObserver(schedule);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-modal', 'aria-hidden', 'hidden'],
    });
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);
}
