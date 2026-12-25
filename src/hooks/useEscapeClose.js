import { useEffect, useRef } from 'react';

const layers = [];

/** Escape closes the dialog like its close button; of several open dialogs only the one opened last. */
export function useEscapeClose(isOpen, onClose) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (!isOpen) return undefined;
    const layer = {};
    layers.push(layer);
    const onKeyDown = (event) => {
      // `isComposing`: Escape cancels the input method, not the dialog.
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      if (layers.at(-1) !== layer) return;
      event.preventDefault();
      close.current?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      layers.splice(layers.indexOf(layer), 1);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);
}
