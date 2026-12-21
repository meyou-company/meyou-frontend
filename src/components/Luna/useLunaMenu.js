import { useCallback, useEffect, useRef, useState } from "react";
import { placeLunaMenu } from "../../utils/lunaMenu";

/** Position, keyboard and closing of a menu that opens at a button and is drawn over the whole page. */
export function useLunaMenu({ dir, width, height: estimatedHeight }) {
  const anchorRef = useRef(null);
  const menuRef = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState(null);

  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const toggleMenu = () => setMenuOpen((open) => !open);

  const positionMenu = useCallback(() => {
    const rect = anchorRef.current?.getBoundingClientRect();
    if (!rect) return;
    const height = menuRef.current?.offsetHeight || estimatedHeight;
    setMenuPos(
      placeLunaMenu(
        rect,
        { width: window.innerWidth, height: window.innerHeight },
        { height, width, rtl: dir === "rtl" },
      ),
    );
  }, [dir, width, estimatedHeight]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    positionMenu();
    const onPointer = (event) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (anchorRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      closeMenu();
    };
    const onKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeMenu();
        anchorRef.current?.focus();
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Home" && event.key !== "End") {
        return;
      }
      const items = [...(menuRef.current?.querySelectorAll('[role="menuitem"]:not(:disabled)') ?? [])];
      if (!items.length) return;
      event.preventDefault();
      const current = items.indexOf(document.activeElement);
      let next = 0;
      if (event.key === "ArrowDown") next = current < 0 ? 0 : (current + 1) % items.length;
      if (event.key === "ArrowUp") next = current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
      if (event.key === "End") next = items.length - 1;
      items[next]?.focus();
    };
    const onReposition = () => positionMenu();
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);
    requestAnimationFrame(() => {
      menuRef.current?.querySelector('[role="menuitem"]:not(:disabled)')?.focus();
      positionMenu();
    });
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [menuOpen, closeMenu, positionMenu]);

  const menuStyle = menuPos
    ? {
        position: "fixed",
        top: menuPos.top,
        left: menuPos.left,
        width: menuPos.width,
        maxHeight: menuPos.maxHeight,
        zIndex: 11050,
      }
    : { position: "fixed", visibility: "hidden" };

  return { anchorRef, menuRef, menuOpen, menuStyle, setMenuOpen, toggleMenu, closeMenu };
}
