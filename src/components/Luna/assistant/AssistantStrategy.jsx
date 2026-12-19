import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronRight, LuCompass } from "react-icons/lu";
import { useLunaCreationsStore } from "../../../zustand/useLunaCreationsStore";
import { factsOf, formatDate, known } from "../../../utils/lunaAssistant";
import { ErrorNote, Facts, Note } from "./AssistantUi";
import { BasedNote, CreationDetail, CreationProgress, FailedCreation, NewButton } from "./CreationUi";
import NewCreation from "./NewCreation";

const K = "lunaAssistant.creations";

/** On the overview: the newest strategy, or the way to the first one. */
export function StrategyCard() {
  const { t, i18n } = useTranslation();
  const list = useLunaCreationsStore((s) => s.lists.STRATEGY);
  const error = useLunaCreationsStore((s) => s.listError.STRATEGY);
  const { loadList, open } = useLunaCreationsStore.getState();
  const [creating, setCreating] = useState(false);
  const [all, setAll] = useState(false);
  useEffect(() => {
    void loadList("STRATEGY");
  }, [loadList]);
  const ready = list?.items.filter((item) => item.status === "READY") ?? [];
  return (
    <section className="lunaAs__card">
      <h3>
        <LuCompass size={18} aria-hidden="true" className="lunaAs__scopeIcon" />
        {t(`${K}.titles.STRATEGY`)}
      </h3>
      <CreationProgress kind="STRATEGY" />
      <FailedCreation kind="STRATEGY" />
      <ErrorNote error={error} area="creations" onRetry={() => void loadList("STRATEGY")} />
      {ready.length ? (
        <ul className="lunaAs__history" aria-label={t(`${K}.saved.STRATEGY`)}>
          {ready.slice(0, all ? undefined : 3).map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => open(item.id)}>
                <span>
                  <strong dir="auto" className="lunaAs__clamp">
                    {item.summary?.title}
                  </strong>
                  <small>
                    {known(t, `${K}.goals.${item.request?.goal}`)} · {formatDate(i18n.language, item.createdAt)}
                  </small>
                </span>
                <LuChevronRight size={18} aria-hidden="true" className="lunaAs__flip" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>{t(`${K}.lead.STRATEGY`)}</p>
      )}
      {ready.length > 3 && !all ? (
        <button type="button" className="lunaAs__link" onClick={() => setAll(true)}>
          {t("lunaAssistant.reports.more")}
        </button>
      ) : null}
      <NewButton label={t(`${K}.new.STRATEGY`)} onClick={() => setCreating(true)} />
      {creating ? <NewCreation kind="STRATEGY" onClose={() => setCreating(false)} /> : null}
    </section>
  );
}

function Point({ point, content, lang, children }) {
  return (
    <li>
      <div lang={lang}>
        <h4 dir="auto">{point.title}</h4>
        <p dir="auto">{point.text}</p>
      </div>
      {children}
      <Facts facts={factsOf(content, [point])} />
    </li>
  );
}

export function StrategyDetail() {
  const { t } = useTranslation();
  const [planning, setPlanning] = useState(null);
  return (
    <CreationDetail kind="STRATEGY" title={() => ""}>
      {({ content, language, request }) => (
        <>
          <p>
            <strong>{t(`${K}.form.goal`)}:</strong>{" "}
            <span dir="auto">{request.customGoal || known(t, `${K}.goals.${request.goal}`)}</span>
          </p>
          <section className="lunaAs__card lunaAs__card--accent">
            <p className="lunaAs__summary" lang={language} dir="auto">
              {content.summary}
            </p>
          </section>
          <section className="lunaAs__card">
            <h3>{t(`${K}.strategy.pillars`)}</h3>
            <ol className="lunaAs__recs">
              {content.pillars.map((pillar, i) => (
                <Point key={i} point={pillar} content={content} lang={language}>
                  {pillar.formats.length ? (
                    <ul className="lunaAs__chips">
                      {pillar.formats.map((code) => (
                        <li key={code}>{known(t, `${K}.formats.${code}`)}</li>
                      ))}
                    </ul>
                  ) : null}
                </Point>
              ))}
            </ol>
          </section>
          <section className="lunaAs__card">
            <h3>{t(`${K}.strategy.steps`)}</h3>
            <ol className="lunaAs__recs">
              {content.steps.map((step, i) => (
                <Point key={i} point={step} content={content} lang={language} />
              ))}
            </ol>
          </section>
          <Note>{t(`${K}.strategy.noPromise`)}</Note>
          <BasedNote content={content} />
          <NewButton
            label={t(`${K}.strategy.toPlan`)}
            onClick={() =>
              setPlanning({
                goal: request.goal, customGoal: request.customGoal ?? "",
                ...(request.formats ? { formats: request.formats } : {}),
              })
            }
          />
          {planning ? <NewCreation kind="PLAN" preset={planning} onClose={() => setPlanning(null)} /> : null}
        </>
      )}
    </CreationDetail>
  );
}
