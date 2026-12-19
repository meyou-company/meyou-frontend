import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  LuCalendarDays, LuChartColumn, LuCoins, LuFileText, LuLayoutDashboard, LuLightbulb, LuMessageCircle, LuPenLine, LuShieldCheck,
  LuSparkles,
} from "react-icons/lu";
import { useCredits } from "../../../hooks/useLunaCredits";
import { useLunaAssistantStore } from "../../../zustand/useLunaAssistantStore";
import { useLunaCreationsStore } from "../../../zustand/useLunaCreationsStore";
import { useLunaCreditsStore } from "../../../zustand/useLunaCreditsStore";
import AssistantConsent from "./AssistantConsent";
import AssistantCredits from "./AssistantCredits";
import AssistantDrafts from "./AssistantDrafts";
import AssistantHome from "./AssistantHome";
import AssistantIdeas from "./AssistantIdeas";
import AssistantPermissions from "./AssistantPermissions";
import AssistantPlans from "./AssistantPlans";
import { AssistantReport, AssistantReports } from "./AssistantReports";
import AssistantStats from "./AssistantStats";
import { StrategyDetail } from "./AssistantStrategy";
import "./LunaAssistant.scss";

const TABS = [
  { view: "home", icon: LuLayoutDashboard },
  { view: "stats", icon: LuChartColumn },
  { view: "reports", icon: LuFileText },
  { view: "plan", icon: LuCalendarDays },
  { view: "ideas", icon: LuLightbulb },
  { view: "drafts", icon: LuPenLine },
  { view: "credits", icon: LuCoins },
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
      void useLunaCreditsStore.getState().load();
    };
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
}

const SCREENS = {
  stats: AssistantStats,
  plan: AssistantPlans,
  ideas: AssistantIdeas,
  drafts: AssistantDrafts,
  credits: AssistantCredits,
  permissions: AssistantPermissions,
  reports: AssistantReports,
};

/** Sections of the assistant. They do not fit next to each other on a phone: the row scrolls to the chosen one. */
function Nav() {
  const { t } = useTranslation();
  const view = useLunaAssistantStore((s) => s.view);
  const setView = useLunaAssistantStore((s) => s.setView);
  const credits = Boolean(useCredits());
  const navRef = useRef(null);
  useEffect(() => {
    const nav = navRef.current;
    const chosen = nav?.querySelector("[aria-current]");
    if (!chosen) return;
    // Not `scrollIntoView`: it would also move the page behind the panel.
    const button = chosen.getBoundingClientRect();
    const row = nav.getBoundingClientRect();
    nav.scrollLeft += button.left + button.width / 2 - (row.left + row.width / 2);
  }, [view]);
  return (
    <nav className="lunaAs__nav" ref={navRef} aria-label={t("lunaAssistant.switch.assistant")}>
      {TABS.filter(({ view: name }) => name !== "credits" || credits).map(({ view: name, icon: Icon }) => (
        <button
          key={name}
          type="button"
          aria-current={view === name || (name === "reports" && view === "report") ? "page" : undefined}
          onClick={() => {
            useLunaCreationsStore.getState().close();
            setView(name);
          }}
        >
          <Icon size={16} aria-hidden="true" />
          {t(`lunaAssistant.nav.${name}`)}
        </button>
      ))}
    </nav>
  );
}

export default function LunaAssistant({ appearance }) {
  // Gone at sign-out, a moment before the panel closes.
  const known = useLunaAssistantStore((s) => Boolean(s.assistant));
  const active = useLunaAssistantStore((s) => s.assistant?.status === "ACTIVE" && Boolean(s.assistant.consent));
  const view = useLunaAssistantStore((s) => s.view);
  const reportId = useLunaAssistantStore((s) => s.reportId);
  const creationId = useLunaCreationsStore((s) => s.openId);
  const ownDrafts = useLunaAssistantStore((s) => Boolean(s.assistant?.available && s.assistant.ownDrafts));
  const ownOnly = !active && ownDrafts && view === "drafts";
  const scrollerRef = useRef(null);
  const screen = active || ownOnly ? `${view}:${reportId ?? creationId ?? ""}` : "consent";
  const shownRef = useRef(screen);
  useRecheckOnReturn();
  useEffect(() => {
    if (active) void useLunaCreditsStore.getState().load();
  }, [active]);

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
  const Screen = SCREENS[view];
  return (
    <div className="lunaAs">
      {active ? <Nav /> : null}
      <div className="lunaAs__scroll" ref={scrollerRef}>
        {ownOnly ? (
          <AssistantDrafts ownOnly />
        ) : !active ? (
          <AssistantConsent appearance={appearance} />
        ) : view === "report" ? (
          <AssistantReport key={reportId} />
        ) : Screen ? (
          <Screen />
        ) : creationId ? (
          <StrategyDetail key={creationId} />
        ) : (
          <AssistantHome />
        )}
      </div>
    </div>
  );
}
