import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuArrowLeft, LuChevronRight, LuSparkles, LuTrash2, LuX } from "react-icons/lu";
import { useLunaAssistantStore } from "../../../zustand/useLunaAssistantStore";
import { useAuthStore } from "../../../zustand/useAuthStore";
import { useLunaReportPolling } from "../../../hooks/useLunaReportPolling";
import { lunaAvatarSrc } from "../../../utils/lunaAssets";
import {
  LUNA_SCOPES, errorCode, errorDetails, factsOf, formatCount, formatDate, formatDateTime, known, reportLanguage,
  usedUpLimit,
} from "../../../utils/lunaAssistant";
import { useCreditCost, useCredits } from "../../../hooks/useLunaCredits";
import { CreditCost } from "./CreditsUi";
import { limitationText, notCharged, periodName } from "./assistantText";
import { Dialog, ErrorNote, Facts, Note, PeriodPicker, ScopeChips, ScopeIcon, Skeleton } from "./AssistantUi";
import { useLunaStore } from "../../../zustand/useLunaStore";

/** Waiting for a report or, with `refresh`, for something else the AI writes. Being on the screen is what keeps the polling alive. */
export function ReportProgress({ id, refresh, title, hint }) {
  const { t } = useTranslation();
  const appearance = useLunaStore((s) => s.appearance);
  const userAppearance = useAuthStore((s) => s.user?.lunaAppearance);
  useLunaReportPolling(id, refresh);
  return (
    <div className="lunaAs__progress" role="status">
      <img src={lunaAvatarSrc(appearance || userAppearance)} alt="" width="56" height="56" />
      <div>
        <strong>{title ?? t("lunaAssistant.reports.preparing")}</strong>
        <p>{hint ?? t("lunaAssistant.reports.preparingHint")}</p>
        <i className="lunaAs__progressBar" aria-hidden="true" />
      </div>
    </div>
  );
}

export function FailedReport() {
  const { t } = useTranslation();
  const failed = useLunaAssistantStore((s) => s.failedReport);
  const dismiss = useLunaAssistantStore((s) => s.dismissFailedReport);
  const credits = useCredits();
  if (!failed) return null;
  return (
    <div className="lunaAs__failed" role="alert">
      <Note tone="warn">{failureText(t, failed.failure, credits)}</Note>
      <button type="button" className="lunaAs__iconBtn" aria-label={t("luna.close")} onClick={dismiss}>
        <LuX size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

const failureText = (t, failure, credits) =>
  `${known(t, `lunaAssistant.failures.${failure}`) || t("lunaAssistant.failures.AI_UNAVAILABLE")} ${notCharged(t, credits)}`;

/** Only what the server has said about the limits; without an answer nothing is shown. */
export function Quota() {
  const { t, i18n } = useTranslation();
  const limits = useLunaAssistantStore((s) => s.limits);
  if (!limits?.available) return null;
  const row = (name) =>
    limits[name] ? (
      <li key={name}>
        {t(`lunaAssistant.reports.quota.${name}`, {
          used: formatCount(i18n.language, limits[name].used),
          limit: formatCount(i18n.language, limits[name].limit),
        })}
      </li>
    ) : null;
  const usedUp = usedUpLimit(limits);
  return (
    <div className="lunaAs__quota">
      <ul>{["day", "month"].map(row)}</ul>
      {usedUp ? (
        <p>
          {t(`lunaAssistant.errors.LIMIT_${usedUp.name.toUpperCase()}`)}{" "}
          {usedUp.resetAt
            ? t("lunaAssistant.errors.again", { date: formatDateTime(i18n.language, usedUp.resetAt) })
            : null}
        </p>
      ) : null}
    </div>
  );
}

/** The last step before anything is sent to the AI: period, used data, limits. */
export function NewReport({ onClose }) {
  const { t, i18n } = useTranslation();
  const assistant = useLunaAssistantStore((s) => s.assistant);
  const period = useLunaAssistantStore((s) => s.period);
  const limits = useLunaAssistantStore((s) => s.limits);
  const creating = useLunaAssistantStore((s) => s.creating);
  const createError = useLunaAssistantStore((s) => s.createError);
  const setPeriod = useLunaAssistantStore((s) => s.setPeriod);
  const setView = useLunaAssistantStore((s) => s.setView);
  const createReport = useLunaAssistantStore((s) => s.createReport);
  const clearCreateError = useLunaAssistantStore((s) => s.clearCreateError);
  useEffect(() => clearCreateError, [clearCreateError]);

  const price = useCreditCost("REPORT");
  const consent = assistant.consent;
  if (!consent) return null;
  const left = LUNA_SCOPES.filter((scope) => !consent.scopes.includes(scope));
  const blocked = Boolean(usedUpLimit(limits)) || limits?.available === false || price?.blocked;
  const insufficient = errorCode(createError) === "LUNA_REPORT_DATA_INSUFFICIENT";
  const reasons = insufficient
    ? (errorDetails(createError).limitations ?? [])
        .filter((l) => ["NO_DATA", "TOO_LITTLE_DATA", "FOLLOWER_HISTORY_TOO_SHORT"].includes(l.code))
        .map((l) => limitationText(t, i18n.language, l))
        .filter(Boolean)
    : [];

  return (
    <Dialog
      title={t("lunaAssistant.reports.new")}
      busy={creating}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="lunaAs__btn" onClick={onClose} disabled={creating}>
            {t("luna.cancel")}
          </button>
          <button
            type="button"
            className="lunaAs__btn lunaAs__btn--primary"
            disabled={creating || blocked}
            onClick={async () => {
              if (await createReport(reportLanguage(i18n.language))) onClose();
            }}
          >
            {t(creating ? "luna.confirming" : "lunaAssistant.reports.create")}
          </button>
        </>
      }
    >
      <div className="lunaAs__field">
        <strong>{t("lunaAssistant.period")}</strong>
        <PeriodPicker value={period} onChange={setPeriod} disabled={creating} />
      </div>
      <div className="lunaAs__field">
        <strong>{t("lunaAssistant.reports.usedData")}</strong>
        <ScopeChips scopes={consent.scopes} restrictedContent={consent.restrictedContent} />
        <p className="lunaAs__muted">
          {t(left.length ? "lunaAssistant.reports.usedDataSome" : "lunaAssistant.reports.usedDataAll")}
        </p>
        <button type="button" className="lunaAs__link" disabled={creating} onClick={() => setView("permissions")}>
          {t("lunaAssistant.home.managePermissions")}
        </button>
      </div>
      <p>{t("lunaAssistant.consent.aiBody")}</p>
      <Quota />
      {limits?.available === false ? null : <CreditCost operation="REPORT" onLeave={onClose} />}
      {limits?.available === false ? <Note>{t("lunaAssistant.reports.unavailable")}</Note> : null}
      {price?.blocked ? null : <ErrorNote error={createError} />}
      {reasons.length ? (
        <ul className="lunaAs__bullets">
          {reasons.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      ) : null}
    </Dialog>
  );
}

function DeleteDialog({ all, onClose }) {
  const { t } = useTranslation();
  const mutating = useLunaAssistantStore((s) => s.mutating);
  const reportId = useLunaAssistantStore((s) => s.reportId);
  const deleteReport = useLunaAssistantStore((s) => s.deleteReport);
  const deleteAllReports = useLunaAssistantStore((s) => s.deleteAllReports);
  return (
    <Dialog
      alert
      busy={mutating}
      onClose={onClose}
      title={t(all ? "lunaAssistant.reports.deleteAllTitle" : "lunaAssistant.reports.deleteTitle")}
      actions={
        <>
          <button type="button" className="lunaAs__btn" onClick={onClose} disabled={mutating}>
            {t("luna.cancel")}
          </button>
          <button
            type="button"
            className="lunaAs__btn lunaAs__btn--danger"
            disabled={mutating}
            onClick={async () => {
              await (all ? deleteAllReports() : deleteReport(reportId));
              onClose();
            }}
          >
            {t(mutating ? "luna.confirming" : "lunaAssistant.reports.deleteConfirm")}
          </button>
        </>
      }
    >
      <p>{t("lunaAssistant.reports.deleteBody")}</p>
      <p>{t("lunaAssistant.withdraw.provider")}</p>
    </Dialog>
  );
}

export function AssistantReports() {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const reports = useLunaAssistantStore((s) => s.reports);
  const nextCursor = useLunaAssistantStore((s) => s.nextCursor);
  const loading = useLunaAssistantStore((s) => s.reportsLoading);
  const error = useLunaAssistantStore((s) => s.reportsError);
  const actionError = useLunaAssistantStore((s) => s.actionError);
  const pendingId = useLunaAssistantStore((s) => s.pendingId);
  const available = useLunaAssistantStore((s) => s.assistant.aiAnalysisAvailable);
  const loadReports = useLunaAssistantStore((s) => s.loadReports);
  const loadMoreReports = useLunaAssistantStore((s) => s.loadMoreReports);
  const openReport = useLunaAssistantStore((s) => s.openReport);
  const [dialog, setDialog] = useState(null);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  return (
    <div className="lunaAs__stack">
      <h2 tabIndex={-1}>{t("lunaAssistant.reports.title")}</h2>
      {pendingId ? <ReportProgress id={pendingId} /> : null}
      <FailedReport />
      <section className="lunaAs__card lunaAs__card--accent">
        <p>{t("lunaAssistant.reports.lead")}</p>
        <Quota />
        <button
          type="button"
          className="lunaAs__btn lunaAs__btn--primary"
          disabled={!available || Boolean(pendingId)}
          onClick={() => setDialog("new")}
        >
          <LuSparkles size={16} aria-hidden="true" />
          {t("lunaAssistant.reports.new")}
        </button>
        {available ? null : <p className="lunaAs__muted">{t("lunaAssistant.reports.unavailable")}</p>}
      </section>
      <ErrorNote error={actionError} />
      <ErrorNote error={error} onRetry={() => void loadReports()} />
      {!reports && !error ? <Skeleton cards={2} /> : null}
      {reports && !reports.length ? <p className="lunaAs__empty">{t("lunaAssistant.reports.empty")}</p> : null}
      {reports?.length ? (
        <ul className="lunaAs__history" aria-label={t("lunaAssistant.reports.title")}>
          {reports.map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => openReport(item.id)}>
                <span>
                  <strong>{formatDateTime(language, item.createdAt)}</strong>
                  <small>
                    {periodName(language, item.period.code)} ·{" "}
                    {item.scopes.map((scope) => known(t, `lunaAssistant.scopes.${scope}`)).filter(Boolean).join(", ")}
                  </small>
                </span>
                <em className={`is-${item.status.toLowerCase()}`}>{known(t, `lunaAssistant.statuses.${item.status}`)}</em>
                <LuChevronRight size={18} aria-hidden="true" className="lunaAs__flip" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {nextCursor ? (
        <button type="button" className="lunaAs__btn" disabled={loading} onClick={() => void loadMoreReports()}>
          {t("lunaAssistant.reports.more")}
        </button>
      ) : null}
      {reports?.length ? (
        <button type="button" className="lunaAs__btn lunaAs__btn--dangerText" onClick={() => setDialog("deleteAll")}>
          <LuTrash2 size={16} aria-hidden="true" />
          {t("lunaAssistant.reports.deleteAll")}
        </button>
      ) : null}
      {dialog === "new" ? <NewReport onClose={() => setDialog(null)} /> : null}
      {dialog === "deleteAll" ? <DeleteDialog all onClose={() => setDialog(null)} /> : null}
    </div>
  );
}

function Points({ title, points, content, lang }) {
  if (!points?.length) return null;
  return (
    <section className="lunaAs__card">
      <h3>{title}</h3>
      <ul className="lunaAs__reportPoints">
        {points.map((point, i) => (
          <li key={i}>
            <p lang={lang} dir="auto">
              {point.text}
            </p>
            <Facts facts={factsOf(content, [point])} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function ReportBody({ report }) {
  const reused = useLunaAssistantStore((s) => s.reusedId === report.id);
  const { t, i18n } = useTranslation();
  const { content, language: lang } = report;
  const limitations = (content.limitations ?? [])
    .filter((l) => l.code !== "WRITTEN_BY_AI") // said at the top of the report
    .map((l) => limitationText(t, i18n.language, l))
    .filter(Boolean);
  return (
    <>
      {reused ? <Note>{t("lunaAssistant.report.reused")}</Note> : null}
      <Note>{t("lunaAssistant.report.writtenByAi")}</Note>
      <section className="lunaAs__card lunaAs__card--accent">
        <h3>{t("lunaAssistant.report.summary")}</h3>
        <p lang={lang} dir="auto" className="lunaAs__summary">
          {(content.summary ?? []).map((s) => s.text).join(" ")}
        </p>
        <Facts facts={factsOf(content, content.summary ?? [])} />
      </section>
      {content.recommendations?.length ? (
        <section className="lunaAs__card">
          <h3>{t("lunaAssistant.report.recommendations")}</h3>
          <ol className="lunaAs__recs">
            {content.recommendations.map((rec, i) => (
              <li key={i}>
                <span className={`lunaAs__priority is-${rec.priority.toLowerCase()}`}>
                  {known(t, `lunaAssistant.priorities.${rec.priority}`)}
                </span>
                <div lang={lang}>
                  <h4 dir="auto">{rec.title}</h4>
                  <p dir="auto">{rec.action}</p>
                  <p dir="auto" className="lunaAs__muted">
                    {rec.reason}
                  </p>
                </div>
                <Facts facts={factsOf(content, [rec])} />
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      <Points title={t("lunaAssistant.report.strengths")} points={content.strengths} content={content} lang={lang} />
      <Points
        title={t("lunaAssistant.report.opportunities")}
        points={content.opportunities}
        content={content}
        lang={lang}
      />
      <section className="lunaAs__card">
        <h3>{t("lunaAssistant.report.facts")}</h3>
        <p className="lunaAs__muted">{t("lunaAssistant.report.factsHint")}</p>
        {LUNA_SCOPES.map((scope) => {
          const facts = (content.facts ?? []).filter((fact) => fact.category === scope);
          return facts.length ? (
            <details key={scope} className="lunaAs__more">
              <summary>
                <ScopeIcon scope={scope} size={16} />
                {t(`lunaAssistant.scopes.${scope}`)}
              </summary>
              <Facts facts={facts} showCategory={false} />
            </details>
          ) : null;
        })}
      </section>
      {limitations.length ? (
        <section className="lunaAs__card">
          <h3>{t("lunaAssistant.report.limitations")}</h3>
          <ul className="lunaAs__bullets">
            {limitations.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

export function AssistantReport() {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const reportId = useLunaAssistantStore((s) => s.reportId);
  const report = useLunaAssistantStore((s) => s.report);
  const error = useLunaAssistantStore((s) => s.reportError);
  const actionError = useLunaAssistantStore((s) => s.actionError);
  const setView = useLunaAssistantStore((s) => s.setView);
  const refreshReport = useLunaAssistantStore((s) => s.refreshReport);
  const credits = useCredits();
  const [deleting, setDeleting] = useState(false);

  return (
    <div className="lunaAs__stack">
      <div className="lunaAs__viewHead">
        <button
          type="button"
          className="lunaAs__back"
          aria-label={t("lunaAssistant.back")}
          onClick={() => setView("reports")}
        >
          <LuArrowLeft size={20} aria-hidden="true" />
        </button>
        <h2 tabIndex={-1}>{t("lunaAssistant.report.title")}</h2>
        {report ? (
          <button
            type="button"
            className="lunaAs__iconBtn"
            aria-label={t("lunaAssistant.reports.deleteOne")}
            onClick={() => setDeleting(true)}
          >
            <LuTrash2 size={18} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {report ? (
        <div className="lunaAs__meta">
          <p>
            {t("lunaAssistant.report.created", { date: formatDateTime(language, report.createdAt) })}
            {" · "}
            {t("lunaAssistant.report.period", {
              period: periodName(language, report.period.code),
              from: formatDate(language, report.period.from),
              to: formatDate(language, report.period.to),
            })}
          </p>
          <ScopeChips scopes={report.scopes} restrictedContent={report.restrictedContent} />
        </div>
      ) : null}
      <ErrorNote error={actionError} />
      <ErrorNote error={error} onRetry={() => void refreshReport(reportId)} />
      {!report && !error ? <Skeleton cards={3} /> : null}
      {report?.status === "PENDING" ? <ReportProgress id={report.id} /> : null}
      {report?.status === "FAILED" ? <Note tone="warn">{failureText(t, report.failure, credits)}</Note> : null}
      {report?.status === "READY" && report.content ? <ReportBody report={report} /> : null}
      {deleting ? <DeleteDialog onClose={() => setDeleting(false)} /> : null}
    </div>
  );
}
