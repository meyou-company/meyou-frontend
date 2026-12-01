import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useCallOverlayScrollLock } from '../../hooks/useCallOverlayScrollLock';
import './MusicModals.scss';

/** Open shells, top-most last: Escape closes only the top one (nested modals). */
const openStack = [];

/**
 * Follows the visual viewport so the panel stays above the mobile keyboard
 * (iOS Safari / Android Chrome shrink the visual, not the layout, viewport).
 */
function useVisualViewportBox(active) {
  const [box, setBox] = useState(null);
  useEffect(() => {
    if (!active || typeof window === 'undefined' || !window.visualViewport) return undefined;
    const vv = window.visualViewport;
    const sync = () => {
      const keyboardOpen = window.innerHeight - vv.height > 80;
      setBox(keyboardOpen ? { top: `${vv.offsetTop}px`, height: `${vv.height}px`, bottom: 'auto' } : null);
    };
    sync();
    vv.addEventListener('resize', sync);
    vv.addEventListener('scroll', sync);
    return () => {
      vv.removeEventListener('resize', sync);
      vv.removeEventListener('scroll', sync);
    };
  }, [active]);
  return box;
}

/**
 * Shared shell for music modals: portal to <body> (no parent stacking context can put a
 * player above it), own styles + theme tokens, RTL, scroll lock, Escape, keyboard-safe
 * height. Music keeps playing — nothing here touches the player.
 */
export default function MusicModalShell({
  isOpen,
  onClose,
  labelledBy,
  panelClassName = '',
  children,
}) {
  const { i18n } = useTranslation();
  const panelRef = useRef(null);
  const tokenRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const box = useVisualViewportBox(isOpen);

  useCallOverlayScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return undefined;
    const token = {};
    tokenRef.current = token;
    openStack.push(token);
    const previouslyFocused = document.activeElement;
    const focusTarget =
      panelRef.current?.querySelector('[data-autofocus]') ??
      panelRef.current?.querySelector('input, textarea, button');
    focusTarget?.focus?.({ preventScroll: true });

    const onKey = (e) => {
      if (e.key === 'Escape' && openStack[openStack.length - 1] === token) {
        e.stopPropagation();
        onCloseRef.current?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      const ix = openStack.indexOf(token);
      if (ix >= 0) openStack.splice(ix, 1);
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  const dir = typeof i18n?.dir === 'function' ? i18n.dir(i18n.language) : undefined;

  return createPortal(
    <div
      className="musicModal"
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      dir={dir}
      style={box ?? undefined}
    >
      <button
        type="button"
        className="musicModal__backdrop"
        tabIndex={-1}
        aria-hidden="true"
        onClick={() => onCloseRef.current?.()}
      />
      <div ref={panelRef} className={`musicModal__panel${panelClassName ? ` ${panelClassName}` : ''}`}>
        {children}
      </div>
    </div>,
    document.body,
  );
}
