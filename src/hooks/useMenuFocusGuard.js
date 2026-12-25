import { useEffect } from 'react';
import { isVisible } from '../utils/topModal';

const MENU = '[role="menu"]';
const ITEM = '[role^="menuitem"]:not([disabled])';
const KEYS = ['ArrowDown', 'ArrowUp', 'Home', 'End'];

const items = (menu) => [...menu.querySelectorAll(ITEM)].filter(isVisible);
const focusLost = () => !document.activeElement || document.activeElement === document.body;

/**
 * Keyboard focus of every `role="menu"` (used once, in App): it moves to the first item of a menu that opens,
 * the arrows, Home and End walk through the items, and it returns to the button when the menu closes.
 * A menu that handles its own focus and keys keeps them.
 */
export function useMenuFocusGuard() {
  useEffect(() => {
    let menu = null;
    let opener = null;
    let pressed = null; // Safari does not focus a clicked button.
    let frame = 0;
    let waited = 0; // frames spent waiting for a menu that is measured before it is shown

    const sync = () => {
      frame = 0;
      if (menu && !(menu.isConnected && isVisible(menu))) {
        if (focusLost() && opener?.isConnected && isVisible(opener)) opener.focus({ preventScroll: true });
        menu = null;
      }
      if (menu) return;
      const rendered = [...document.querySelectorAll(MENU)].reverse();
      menu = rendered.find(isVisible) ?? null;
      if (!menu) {
        waited = rendered.length ? waited + 1 : 0;
        if (rendered.length && waited < 30) schedule();
        return;
      }
      waited = 0;
      opener = focusLost() ? pressed : document.activeElement;
      if (!menu.contains(document.activeElement)) items(menu)[0]?.focus({ preventScroll: true });
    };
    function schedule() {
      if (!frame) frame = requestAnimationFrame(sync);
    }

    const onPointerDown = (event) => {
      pressed = event.target.closest?.('button, a[href], [tabindex]') ?? null;
    };
    const onKeyDown = (event) => {
      if (event.defaultPrevented || !KEYS.includes(event.key)) return;
      const active = document.activeElement?.closest(MENU);
      if (!active) return;
      const list = items(active);
      if (!list.length) return;
      event.preventDefault();
      const at = list.indexOf(document.activeElement);
      const next = {
        ArrowDown: at + 1,
        ArrowUp: at < 0 ? -1 : at - 1,
        Home: 0,
        End: -1,
      }[event.key];
      list.at(next % list.length).focus();
    };

    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);
}
