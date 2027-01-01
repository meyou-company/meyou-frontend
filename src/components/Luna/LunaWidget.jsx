import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import { useImmersiveHidden } from "../../hooks/useImmersiveHidden";
import { useAuthStore } from "../../zustand/useAuthStore";
import { useLunaStore } from "../../zustand/useLunaStore";
import {
  lunaFabAvatarSrc,
  normalizeLunaAppearance,
  prefersReducedMotion,
} from "../../utils/lunaAssets";
import { needsAgeConfirmation } from "../../utils/ageConfirmation";
import { bindLunaTabSync } from "../../utils/lunaConversations";
import { WidgetChunkErrorBoundary } from "../WidgetChunkErrorBoundary";
import { lazyWidget } from "../../utils/lazyWidget";
import LunaFigure from "./LunaFigure";
import "./LunaWidget.scss";

const FAB_HELLO_KEY = "lunmeyo.luna.fabHello";
const MOBILE_MQ = "(max-width: 768px)";

function useShowLunaFab() {
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const isAuthed = useAuthStore((s) => s.isAuthed);
  const isAuthRoute =
    location.pathname.startsWith("/auth") || location.pathname === "/auth/callback";
  const hideRoute =
    isAuthRoute ||
    location.pathname.startsWith("/legal") ||
    location.pathname.startsWith("/features") ||
    location.pathname.startsWith("/admin") ||
    location.pathname.startsWith("/live") ||
    location.pathname === "/earn" ||
    location.pathname === "/users/profile/complete" ||
    location.pathname === "/";
  return Boolean(
    isAuthed && user?.profileCompleted && !needsAgeConfirmation(user) && !hideRoute,
  );
}

function useChosenAppearance() {
  const storeAppearance = useLunaStore((s) => s.appearance);
  const userAppearance = useAuthStore((s) => s.user?.lunaAppearance);
  return storeAppearance || normalizeLunaAppearance(userAppearance);
}

function LunaFab({ onOpen, appearance, hidden, panelOpen }) {
  const { t } = useTranslation();
  const inChat = /^\/messages\/[^/]+/.test(useLocation().pathname);
  const buttonRef = useRef(null);
  const wasOpenRef = useRef(panelOpen);

  // The closed panel took the focus with it: go on from the button that opens it.
  useEffect(() => {
    if (wasOpenRef.current && !panelOpen && document.activeElement === document.body) {
      buttonRef.current?.focus({ preventScroll: true });
    }
    wasOpenRef.current = panelOpen;
  }, [panelOpen]);
  const userId = useAuthStore((s) => s.user?.id);
  const [mobile, setMobile] = useState(
    () => typeof window !== "undefined" && window.matchMedia(MOBILE_MQ).matches,
  );
  const [hello, setHello] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_MQ);
    const onChange = () => setMobile(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!userId || prefersReducedMotion()) return undefined;
    const key = `${FAB_HELLO_KEY}.${userId}`;
    try {
      if (sessionStorage.getItem(key)) return undefined;
      sessionStorage.setItem(key, "1");
    } catch {
      /* ignore */
    }
    setHello(true);
    const id = window.setTimeout(() => setHello(false), 1200);
    return () => window.clearTimeout(id);
  }, [userId]);

  return (
    <button
      ref={buttonRef}
      type="button"
      className={`lunaFab${mobile ? " lunaFab--mobile" : " lunaFab--desktop"}${
        hidden ? " is-hidden" : ""
      }${inChat ? " is-inChat" : ""}`}
      aria-label={t("luna.fabAria")}
      onClick={onOpen}
      hidden={hidden}
    >
      <LunaFigure
        appearance={appearance}
        className={`lunaFab__avatar${hello ? " is-hello" : ""}`}
        src={lunaFabAvatarSrc(appearance)}
        decoding="async"
      />
      {!mobile ? <span>{t("luna.fabLabel")}</span> : null}
    </button>
  );
}

export default function LunaWidget() {
  const showFab = useShowLunaFab();
  const immersiveHidden = useImmersiveHidden();
  const isOpen = useLunaStore((s) => s.isOpen);
  const appearance = useChosenAppearance();
  const open = useLunaStore((s) => s.open);
  const close = useLunaStore((s) => s.close);
  const [loadPanelChunk, setLoadPanelChunk] = useState(isOpen);
  const [panelImportAttempt, setPanelImportAttempt] = useState(0);
  const LunaWidgetPanel = useMemo(
    () => lazyWidget(() => import("./LunaWidgetPanel")),
    [panelImportAttempt],
  );

  const onOpen = useCallback(() => {
    setLoadPanelChunk(true);
    open();
  }, [open]);

  useEffect(() => bindLunaTabSync(() => useLunaStore.getState()), []);

  // Signing out resets Luna. The user may also change without it (expired session, sign-in over another account).
  useEffect(
    () =>
      useAuthStore.subscribe((state, prev) => {
        if (prev.user?.id && prev.user.id !== state.user?.id) useLunaStore.getState().resetSession();
      }),
    [],
  );

  useEffect(() => {
    if (isOpen) setLoadPanelChunk(true);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (event) => {
      if (event.key !== "Escape" || event.isComposing) return;
      // Close the top layer only: dialog, then history/search, then the panel.
      const { confirm, cancelConfirm, sheet, setSheet, reportMessageId } = useLunaStore.getState();
      if (reportMessageId) return; // that dialog closes itself
      if (confirm) cancelConfirm();
      else if (sheet) setSheet(null);
      else close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, close]);

  if (!showFab) return null;

  return (
    <>
      {createPortal(
        <LunaFab onOpen={onOpen} appearance={appearance} hidden={immersiveHidden || isOpen} panelOpen={isOpen} />,
        document.body,
      )}
      {isOpen && loadPanelChunk
        ? createPortal(
            <WidgetChunkErrorBoundary
              resetKey={panelImportAttempt}
              onRetry={() => setPanelImportAttempt((n) => n + 1)}
            >
              <Suspense fallback={null}>
                <LunaWidgetPanel onClose={close} />
              </Suspense>
            </WidgetChunkErrorBoundary>,
            document.body,
          )
        : null}
    </>
  );
}