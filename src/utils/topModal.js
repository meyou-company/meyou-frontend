export const MODALS = '[aria-modal="true"]:not([hidden]):not([aria-hidden="true"]), dialog[open]';

export const isVisible = (el) =>
  el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';

export const isOpenModal = (el) => el.isConnected && el.matches(MODALS) && isVisible(el);

/** The visible dialog on top (the last one in the document), or undefined. */
export const topModal = () => [...document.querySelectorAll(MODALS)].reverse().find(isVisible);
