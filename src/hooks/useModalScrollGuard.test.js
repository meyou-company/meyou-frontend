import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { preventModalScrollLeak } from './useModalScrollGuard';
import { renderHook } from '@testing-library/react';
import { useModalScrollGuard } from './useModalScrollGuard';

beforeEach(() => {
  document.body.innerHTML = '<main id="background"></main><section aria-modal="true"><div id="scroll" style="overflow-y:auto"><span id="target">content</span></div></section>';
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}]);
  const scroller = document.querySelector('#scroll');
  Object.defineProperties(scroller, { scrollHeight: { value: 900 }, clientHeight: { value: 300 } });
});
afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks(); });
function scroll(target, dy, dx = 0) {
  const event = { target: document.querySelector(target), cancelable: true, preventDefault: vi.fn() };
  preventModalScrollLeak(event, dx, dy);
  return event.preventDefault;
}
it('blocks background gestures while a modal is open', () => {
  expect(scroll('#background', 100)).toHaveBeenCalledOnce();
});
it('allows scrolling inside a dialog but not beyond either end', () => {
  expect(scroll('#target', 100)).not.toHaveBeenCalled();
  expect(scroll('#target', -100)).toHaveBeenCalledOnce();
  document.querySelector('#scroll').scrollTop = 600;
  expect(scroll('#target', 100)).toHaveBeenCalledOnce();
  expect(scroll('#target', -100)).not.toHaveBeenCalled();
});
it('keeps background locked when a nested dialog closes', () => {
  const nested = document.createElement('section');
  nested.setAttribute('aria-modal', 'true'); document.body.append(nested);
  expect(scroll('#target', 100)).toHaveBeenCalledOnce();
  nested.remove();
  expect(scroll('#target', 100)).not.toHaveBeenCalled();
  expect(scroll('#background', 100)).toHaveBeenCalledOnce();
});
it('allows portal listbox scrolling without allowing page scrolling', () => {
  const list = document.createElement('div'); list.setAttribute('role', 'listbox');
  list.id = 'list'; list.style.overflowY = 'auto';
  Object.defineProperties(list, { scrollHeight: { value: 600 }, clientHeight: { value: 200 } });
  document.body.append(list);
  expect(scroll('#list', 100)).not.toHaveBeenCalled();
  list.scrollTop = 400;
  expect(scroll('#list', 100)).toHaveBeenCalledOnce();
});
it('allows horizontal modal controls and ignores hidden or closed dialogs', () => {
  const slider = document.createElement('input'); slider.id = 'slider'; slider.type = 'range';
  document.querySelector('[aria-modal]').append(slider);
  expect(scroll('#slider', 0, 100)).not.toHaveBeenCalled();
  document.querySelector('[aria-modal]').hidden = true;
  expect(scroll('#background', 100)).not.toHaveBeenCalled();
});

it('handles wheel and touch gestures and removes listeners on unmount', () => {
  const { unmount } = renderHook(() => useModalScrollGuard());
  const target = document.querySelector('#background');
  const wheel = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true });
  target.dispatchEvent(wheel);
  expect(wheel.defaultPrevented).toBe(true);
  const touch = (type, y) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'touches', { value: [{ clientX: 20, clientY: y }] });
    target.dispatchEvent(event);
    return event;
  };
  touch('touchstart', 100);
  expect(touch('touchmove', 20).defaultPrevented).toBe(true);
  unmount();
  const released = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true });
  target.dispatchEvent(released);
  expect(released.defaultPrevented).toBe(false);
});
