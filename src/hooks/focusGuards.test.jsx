import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useEscapeClose } from './useEscapeClose';
import { useMenuFocusGuard } from './useMenuFocusGuard';
import { useModalFocusGuard } from './useModalFocusGuard';

beforeEach(() => {
  // jsdom has no layout: everything rendered counts as visible.
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}]);
});
afterEach(() => vi.restoreAllMocks());

/** The guards react to a DOM change in the next frame. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));
const press = async (key, options) => {
  fireEvent.keyDown(document.activeElement, { key, ...options });
  await settle();
};
const click = async (name) => {
  const button = screen.getByText(name);
  button.focus();
  fireEvent.click(button);
  await settle();
};

function Dialog({ label, onClose, children }) {
  useEscapeClose(true, onClose);
  return (
    <section role="dialog" aria-modal="true" aria-label={label}>
      <button type="button">{label} first</button>
      {children}
      <button type="button" onClick={onClose}>
        {label} last
      </button>
    </section>
  );
}

function App({ onAction }) {
  useModalFocusGuard();
  useMenuFocusGuard();
  const [outer, setOuter] = useState(false);
  const [inner, setInner] = useState(false);
  const [menu, setMenu] = useState(false);
  useEscapeClose(menu, () => setMenu(false));
  return (
    <>
      <button type="button" onClick={() => setOuter(true)}>
        open dialog
      </button>
      <button type="button" onClick={() => setMenu(true)}>
        open menu
      </button>
      {menu ? (
        <div role="menu">
          <button type="button" role="menuitem" onClick={onAction}>
            one
          </button>
          <button type="button" role="menuitem" disabled>
            off
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenu(false);
              setOuter(true);
            }}
          >
            to dialog
          </button>
        </div>
      ) : null}
      {outer ? (
        <Dialog label="outer" onClose={() => setOuter(false)}>
          <button type="button" onClick={() => setInner(true)}>
            open inner
          </button>
        </Dialog>
      ) : null}
      {inner ? <Dialog label="inner" onClose={() => setInner(false)} /> : null}
    </>
  );
}

it('focus moves into an opened dialog, Tab stays inside, Escape returns it to the button', async () => {
  render(<App />);
  await click('open dialog');
  expect(document.activeElement).toBe(screen.getByRole('dialog'));

  await press('Tab', { shiftKey: true });
  expect(document.activeElement).toBe(screen.getByText('outer last'));
  await press('Tab');
  expect(document.activeElement).toBe(screen.getByText('outer first'));

  await press('Escape');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(screen.getByText('open dialog'));
});

it('Escape closes only the upper dialog and focus returns to the lower one', async () => {
  render(<App />);
  await click('open dialog');
  await click('open inner');
  expect(document.activeElement).toBe(screen.getByRole('dialog', { name: 'inner' }));

  await press('Escape');
  expect(screen.queryByRole('dialog', { name: 'inner' })).toBeNull();
  expect(document.activeElement).toBe(screen.getByText('open inner'));
});

it('a menu opened from the keyboard is walked with the arrows and gives focus back', async () => {
  render(<App />);
  await click('open menu');
  expect(document.activeElement).toBe(screen.getByText('one'));
  await press('ArrowDown');
  expect(document.activeElement).toBe(screen.getByText('to dialog'));
  await press('ArrowDown');
  expect(document.activeElement).toBe(screen.getByText('one'));
  await press('End');
  expect(document.activeElement).toBe(screen.getByText('to dialog'));
  await press('Escape');
  expect(document.activeElement).toBe(screen.getByText('open menu'));
});

it('a dialog opened from a menu gives focus back to the button of the menu', async () => {
  render(<App />);
  await click('open menu');
  await click('to dialog');
  expect(document.activeElement).toBe(screen.getByRole('dialog'));
  await press('Escape');
  expect(document.activeElement).toBe(screen.getByText('open menu'));
});
