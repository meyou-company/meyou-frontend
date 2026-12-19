import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuCalendarDays, LuChartColumn, LuChevronRight, LuLightbulb, LuPenLine, LuSparkles } from "react-icons/lu";
import { useLunaAssistantStore } from "../../../zustand/useLunaAssistantStore";
import { formatDate } from "../../../utils/lunaAssistant";
import { periodName } from "./assistantText";
import { ErrorNote } from "./AssistantUi";
import { FailedReport, NewReport, ReportProgress } from "./AssistantReports";
import { CreditsCard } from "./CreditsUi";
import { StrategyCard } from "./AssistantStrategy";

const TOOLS = [
  { view: "stats", icon: LuChartColumn },
  { view: "plan", icon: LuCalendarDays },
  { view: "ideas", icon: LuLightbulb },
  { view: "drafts", icon: LuPenLine },
];

/** The newest advice with the way to the whole report. Nothing is started without a tap. */
function AdviceCard({ onNew }) {
  const { t, i18n } = useTranslation();
  const latest = useLunaAssistantStore((s) => s.latest);
  const pendingId = useLunaAssistantStore((s) => s.pendingId);
  const reports = useLunaAssistantStore((s) => s.reports);
  const openReport = useLunaAssistantStore((s) => s.openReport);
  const available = useLunaAssistantStore((s) => s.assistant.aiAnalysisAvailable);
  const advice = latest?.content?.recommendations?.slice(0, 2) ?? [];

  return (
    <section className="lunaAs__card lunaAs__card--accent">
      <div className="lunaAs__cardHead">
        <h3>
          <LuSparkles size={18} aria-hidden="true" className="lunaAs__scopeIcon" />
          {t("lunaAssistant.home.adviceTitle")}
        </h3>
        {latest ? (
          <small className="lunaAs__muted">
            {formatDate(i18n.language, latest.createdAt)} · {periodName(i18n.language, latest.period.code)}
          </small>
        ) : null}
      </div>
      {pendingId ? <ReportProgress id={pendingId} /> : null}
      <FailedReport />
      {advice.length ? (
        <>
          <ul className="lunaAs__advice" lang={latest.language}>
            {advice.map((item, i) => (
              <li key={i} dir="auto">
                <strong>{item.title}</strong>
                <span>{item.action}</span>
              </li>
            ))}
          </ul>
          <button type="button" className="lunaAs__link" onClick={() => openReport(latest.id)}>
            {t("lunaAssistant.home.openReport")}
            <LuChevronRight size={16} aria-hidden="true" className="lunaAs__flip" />
          </button>
          <p className="lunaAs__muted">{t("lunaAssistant.report.writtenByAi")}</p>
        </>
      ) : !pendingId && reports ? (
        <p>{t("lunaAssistant.home.noAdvice")}</p>
      ) : null}
      {pendingId ? null : (
        <button type="button" className="lunaAs__btn lunaAs__btn--primary" disabled={!available} onClick={onNew}>
          <LuSparkles size={16} aria-hidden="true" />
          {t("lunaAssistant.reports.new")}
        </button>
      )}
      {available ? null : <p className="lunaAs__muted">{t("lunaAssistant.reports.unavailable")}</p>}
    </section>
  );
}

export default function AssistantHome() {
  const { t } = useTranslation();
  const reportsError = useLunaAssistantStore((s) => s.reportsError);
  const grantedAt = useLunaAssistantStore((s) => s.assistant.consent?.grantedAt);
  const loadReports = useLunaAssistantStore((s) => s.loadReports);
  const setView = useLunaAssistantStore((s) => s.setView);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    void loadReports();
  }, [loadReports, grantedAt]);

  return (
    <div className="lunaAs__stack">
      <h2 tabIndex={-1}>{t("lunaAssistant.home.title")}</h2>
      <ErrorNote error={reportsError} onRetry={() => void loadReports()} />
      <CreditsCard />
      <AdviceCard onNew={() => setCreating(true)} />
      <StrategyCard key={grantedAt} />
      <ul className="lunaAs__tools" aria-label={t("lunaAssistant.creations.tools")}>
        {TOOLS.map(({ view, icon: Icon }) => (
          <li key={view}>
            <button type="button" onClick={() => setView(view)}>
              <Icon size={20} aria-hidden="true" className="lunaAs__scopeIcon" />
              {t(`lunaAssistant.nav.${view}`)}
            </button>
          </li>
        ))}
      </ul>
      {creating ? <NewReport onClose={() => setCreating(false)} /> : null}
    </div>
  );
}
