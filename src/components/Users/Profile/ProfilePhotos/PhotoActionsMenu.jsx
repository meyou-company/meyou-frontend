import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { getLocaleDirection } from "../../../../i18n/config";
import { useDialogKeys } from "./useDialogKeys";

const GAP = 8;
const PHONE = "(max-width: 767px)";

/** What may be done with a photo: a bottom sheet on phones, a menu beside the «⋮» button on wider screens. */
export default function PhotoActionsMenu({ actions, anchor, onClose }) {
  const { t, i18n } = useTranslation();
  const panelRef = useRef(null);
  const [sheet] = useState(() => window.matchMedia(PHONE).matches);
  const [place, setPlace] = useState(null);

  useDialogKeys(panelRef, {
    onClose,
    onKey: (event) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      const items = [...panelRef.current.querySelectorAll('[role="menuitem"]')];
      const step = event.key === "ArrowDown" ? 1 : -1;
      const at = items.indexOf(document.activeElement);
      items[at < 0 ? 0 : (at + step + items.length) % items.length]?.focus();
    },
  });

  useLayoutEffect(() => {
    if (sheet || !anchor) return;
    const button = anchor.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = panelRef.current;
    const below = button.bottom + GAP;
    const left = button.left + button.width / 2 > window.innerWidth / 2 ? button.right - width : button.left;
    setPlace({
      top: Math.max(GAP, below + height > window.innerHeight - GAP ? button.top - GAP - height : below),
      left: Math.min(Math.max(GAP, left), window.innerWidth - width - GAP),
    });
  }, [anchor, sheet]);

  useEffect(() => {
    // The menu does not follow its photo: another window size or a scrolled page closes it.
    window.addEventListener("resize", onClose);
    if (!sheet) window.addEventListener("scroll", onClose, { passive: true });
    return () => {
      window.removeEventListener("resize", onClose);
      window.removeEventListener("scroll", onClose);
    };
  }, [onClose, sheet]);

  return createPortal(
    <div
      className={`photoMenu${sheet ? " photoMenu--sheet" : ""}`}
      dir={getLocaleDirection(i18n.language)}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        className="photoMenu__panel"
        style={sheet ? undefined : (place ?? { opacity: 0 })}
        role="menu"
        aria-modal={sheet || undefined}
        aria-label={t("profile.photos.actions")}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        {sheet ? <span className="photoMenu__handle" aria-hidden="true" /> : null}
        {actions.map((action) => (
          <button
            key={action.id}
            type="button"
            role="menuitem"
            className={`photoMenu__item${action.id === "delete" ? " is-danger" : ""}`}
            onClick={() => {
              onClose();
              action.run();
            }}
          >
            <PhotoActionIcon src={action.icon} />
            <span className="photoMenu__texts">
              {action.label}
              {action.hint ? <small>{action.hint}</small> : null}
            </span>
          </button>
        ))}
      </div>
    </div>,
    document.body,
  );
}

/** The project's icon file in the colour of the text around it. */
export function PhotoActionIcon({ src }) {
  return <span className="photoActionIcon" style={{ "--icon": `url("${src}")` }} aria-hidden="true" />;
}
