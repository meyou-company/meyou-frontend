import { useEffect } from 'react';

const MODALS = '[aria-modal="true"]:not([hidden]):not([aria-hidden="true"]), dialog[open]';

export function preventModalScrollLeak(event, dx, dy) {
  const modal = [...document.querySelectorAll(MODALS)].reverse()
    .find(element => element.getClientRects().length > 0);
  if (!modal || !event.cancelable) return;
  const target = event.target instanceof Element ? event.target : event.target?.parentElement;
  // React Select renders its options outside the dialog, in a body portal.
  const portal = target?.closest('[role="listbox"], [data-modal-scroll-portal]');
  const boundary = modal.contains(target) ? modal : portal;
  if (boundary && target?.closest('input[type="range"]')) return;
  const horizontal = Math.abs(dx) > Math.abs(dy);
  const delta = horizontal ? dx : dy;
  for (let element = target; boundary && element; element = element.parentElement) {
    const style = getComputedStyle(element);
    const overflow = horizontal ? style.overflowX : style.overflowY;
    const position = horizontal ? element.scrollLeft : element.scrollTop;
    const maximum = horizontal ? element.scrollWidth - element.clientWidth : element.scrollHeight - element.clientHeight;
    if (/(auto|scroll|overlay)/.test(overflow) && maximum > 1 &&
        (delta < 0 ? position > 0 : position < maximum - 1)) return;
    if (element === boundary) break;
  }
  event.preventDefault();
}

export function useModalScrollGuard() {
  useEffect(() => {
    let point;
    const wheel = event => {
      if (!event.ctrlKey) preventModalScrollLeak(event, event.deltaX, event.deltaY);
    };
    const start = event => { point = event.touches.length === 1 ? event.touches[0] : null; };
    const move = event => {
      if (!point || event.touches.length !== 1) return;
      const next = event.touches[0];
      preventModalScrollLeak(event, point.clientX - next.clientX, point.clientY - next.clientY);
      point = next;
    };
    const end = () => { point = null; };
    document.addEventListener('wheel', wheel, { passive: false });
    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchmove', move, { passive: false });
    document.addEventListener('touchend', end, { passive: true });
    document.addEventListener('touchcancel', end, { passive: true });
    return () => {
      document.removeEventListener('wheel', wheel);
      document.removeEventListener('touchstart', start);
      document.removeEventListener('touchmove', move);
      document.removeEventListener('touchend', end);
      document.removeEventListener('touchcancel', end);
    };
  }, []);
}
