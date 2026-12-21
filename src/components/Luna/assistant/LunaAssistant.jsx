import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  LuCalendarDays, LuChartColumn, LuCoins, LuFileText, LuLayoutDashboard, LuLightbulb, LuMessageCircle, LuPenLine, LuShieldCheck,
  LuSparkles,
} from "react-icons/lu";
import { useCredits } from "../../../hooks/useLunaCredits";
import { useLunaAssistantStore } from "../../../zustand/useLunaAssistantStore";
import { useLunaCreationsStore } from "../../../zustand/useLunaCreationsStore";
import { useLunaCreditsStore } from "../../../zustand/useLunaCreditsStore";
import { useLunaStore } from "../../../zustand/useLunaStore";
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
import { ErrorNote, Skeleton } from "./AssistantUi";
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

/** Chat or personal assistant: the two sections of the one Luna space. */
export function LunaModeSwitch() {
  const { t } = useTranslation();
  const mode = useLunaAssistantStore((s) => s.mode);
  const setMode = useLunaAssistantStore((s) => s.setMode);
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

/** Not read yet, could not be read, or switched off by the server: then nothing of the user is shown. */
function NotReady() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const assistant = useLunaAssistantStore((s) => s.assistant);
  const error = useLunaAssistantStore((s) => s.error);
  if (!assistant) return error ? null : <Skeleton cards={2} />;
  const { scopes, restrictedContent } = assistant.consent ?? {};
  return (
    <section className="lunaAs__card">
      <p>{t("lunaAssistant.errors.LUNA_ASSISTANT_DISABLED")}</p>
      {scopes?.length || restrictedContent ? (
        <button
          type="button"
          className="lunaAs__btn"
          onClick={() => {
            useLunaStore.getState().close();
            navigate("/settings/privacy");
          }}
        >
          <LuShieldCheck size={16} aria-hidden="true" />
          {t("lunaAssistant.home.managePermissions")}
        </button>
      ) : null}
    </section>
  );
}

export default function LunaAssistant({ appearance }) {
  const available = useLunaAssistantStore((s) => Boolean(s.assistant?.available));
  const active = useLunaAssistantStore(
    (s) => Boolean(s.assistant?.available) && s.assistant.status === "ACTIVE" && Boolean(s.assistant.consent),
  );
  const loading = useLunaAssistantStore((s) => s.loading);
  const error = useLunaAssistantStore((s) => s.error);
  const load = useLunaAssistantStore((s) => s.load);
  const view = useLunaAssistantStore((s) => s.view);
  const reportId = useLunaAssistantStore((s) => s.reportId);
  const creationId = useLunaCreationsStore((s) => s.openId);
  const ownDrafts = useLunaAssistantStore((s) => Boolean(s.assistant?.available && s.assistant.ownDrafts));
  const ownOnly = !active && ownDrafts && view === "drafts";
  const scrollerRef = useRef(null);
  const screen = active || ownOnly ? `${view}:${reportId ?? creationId ?? ""}` : available ? "consent" : "off";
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

  const Screen = SCREENS[view];
  return (
    <div className="lunaAs">
      {active ? <Nav /> : null}
      <div className="lunaAs__scroll" ref={scrollerRef}>
        {/* Without a connection what is already here stays, with one manual retry. */}
        <ErrorNote error={error} onRetry={loading ? undefined : () => void load()} />
        {!available ? (
          <NotReady />
        ) : ownOnly ? (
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
