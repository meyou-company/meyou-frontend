import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { LuFileText, LuLayoutDashboard, LuMessageCircle, LuShieldCheck, LuSparkles } from "react-icons/lu";
import { useLunaAssistantStore } from "../../../zustand/useLunaAssistantStore";
import AssistantConsent from "./AssistantConsent";
import AssistantHome from "./AssistantHome";
import AssistantPermissions from "./AssistantPermissions";
import { AssistantReport, AssistantReports } from "./AssistantReports";
import "./LunaAssistant.scss";

const TABS = [
  { view: "home", icon: LuLayoutDashboard },
  { view: "reports", icon: LuFileText },
  { view: "permissions", icon: LuShieldCheck },
];
const RECHECK_MS = 5000;

/** Chat or personal assistant. Not there at all while the server has the assistant switched off. */
export function LunaModeSwitch() {
  const { t } = useTranslation();
  const available = useLunaAssistantStore((s) => Boolean(s.assistant?.available));
  const mode = useLunaAssistantStore((s) => s.mode);
  const setMode = useLunaAssistantStore((s) => s.setMode);
  if (!available) return null;
  return (
    <div className="lunaAsMode" role="group" aria-label={t("lunaAssistant.switch.label")}>
      <button type="button" aria-pressed={mode === "chat"} onClick={() => setMode("chat")}>
        <LuMessageCircle size={16} aria-hidden="true" />
        {t("lunaAssistant.switch.chat")}
      </button>
      <button type="button" aria-pressed={mode === "assistant"} onClick={() => setMode("assistant")}>
        <LuSparkles size={16} aria-hidden="true" />
        {t("lunaAssistant.switch.assistant")}
      </button>
    </div>
  );
}

/** The consent may have been changed in another tab or on another device: look again when the user comes back. */
function useRecheckOnReturn() {
  useEffect(() => {
    let last = Date.now();
    const check = () => {
      if (document.hidden || Date.now() - last < RECHECK_MS) return;
      last = Date.now();
      void useLunaAssistantStore.getState().load();
    };
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
}

export default function LunaAssistant({ appearance }) {
  const { t } = useTranslation();
  // Gone at sign-out, a moment before the panel closes.
  const known = useLunaAssistantStore((s) => Boolean(s.assistant));
  const active = useLunaAssistantStore((s) => s.assistant?.status === "ACTIVE" && Boolean(s.assistant.consent));
  const view = useLunaAssistantStore((s) => s.view);
  const reportId = useLunaAssistantStore((s) => s.reportId);
  const setView = useLunaAssistantStore((s) => s.setView);
  const scrollerRef = useRef(null);
  const screen = active ? `${view}:${reportId ?? ""}` : "consent";
  const shownRef = useRef(screen);
  useRecheckOnReturn();

  // Another screen starts at its top, and the pressed button may be gone: go on from the heading.
  useEffect(() => {
    if (shownRef.current === screen) return;
    shownRef.current = screen;
    const scroller = scrollerRef.current;
    if (!scroller) return;
    scroller.scrollTop = 0;
    if (document.activeElement === document.body || scroller.contains(document.activeElement)) {
      scroller.querySelector("h2")?.focus({ preventScroll: true });
    }
  }, [screen]);

  if (!known) return null;
  return (
    <div className="lunaAs">
      {active ? (
        <nav className="lunaAs__nav" aria-label={t("lunaAssistant.switch.assistant")}>
          {TABS.map(({ view: name, icon: Icon }) => (
            <button
              key={name}
              type="button"
              aria-current={view === name || (name === "reports" && view === "report") ? "page" : undefined}
              onClick={() => setView(name)}
            >
              <Icon size={16} aria-hidden="true" />
              {t(`lunaAssistant.nav.${name}`)}
            </button>
          ))}
        </nav>
      ) : null}
      <div className="lunaAs__scroll" ref={scrollerRef}>
        {!active ? (
          <AssistantConsent appearance={appearance} />
        ) : view === "permissions" ? (
          <AssistantPermissions />
        ) : view === "reports" ? (
          <AssistantReports />
        ) : view === "report" ? (
          <AssistantReport key={reportId} />
        ) : (
          <AssistantHome />
        )}
      </div>
    </div>
  );
}
