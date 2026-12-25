/** A table row that opens its details: with the mouse, and with Enter or Space when it has focus. */
export const clickableRow = (open) => ({
  tabIndex: 0,
  onClick: open,
  onKeyDown: (event) => {
    if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    open();
  },
});
