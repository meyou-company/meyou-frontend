import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ShareExternalSheet from './ShareExternalSheet';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));
afterEach(cleanup);

function pointer(target, type, x) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, { pointerType: 'mouse', pointerId: 1, button: 0, clientX: x });
  fireEvent(target, event);
}

it('drags with the mouse without activating a share action, while normal clicks still work', () => {
  const onOpenUrl = vi.fn();
  render(<ShareExternalSheet onOpenUrl={onOpenUrl} />);
  const row = screen.getByRole('list');
  const button = screen.getByRole('button', { name: /Telegram/i });
  Object.defineProperties(row, { scrollWidth: { value: 600 }, clientWidth: { value: 300 } });
  pointer(button, 'pointerdown', 200);
  pointer(window, 'pointermove', 100);
  pointer(window, 'pointerup', 100);
  fireEvent.click(button, { detail: 1 });
  expect(row.scrollLeft).toBe(100);
  expect(onOpenUrl).not.toHaveBeenCalled();
  pointer(button, 'pointerdown', 100);
  pointer(window, 'pointerup', 100);
  fireEvent.click(button, { detail: 1 });
  expect(onOpenUrl).toHaveBeenCalledWith('telegram');
});

it('scrolls the single row horizontally with a mouse wheel without scrolling the modal', () => {
  const parentWheel = vi.fn();
  render(<div onWheel={parentWheel}><ShareExternalSheet systemShareAvailable /></div>);
  const row = screen.getByRole('list');
  Object.defineProperties(row, { scrollWidth: { value: 600 }, clientWidth: { value: 300 } });
  fireEvent.wheel(row, { deltaY: 100 });
  expect(row.scrollLeft).toBe(100);
  expect(parentWheel).not.toHaveBeenCalled();
  fireEvent.wheel(row, { deltaX: -40 });
  expect(row.scrollLeft).toBe(60);
});
