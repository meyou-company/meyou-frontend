import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronRight, LuCoins } from "react-icons/lu";
import { useLunaAssistantStore } from "../../../zustand/useLunaAssistantStore";
import { useCreditCost, useCredits } from "../../../hooks/useLunaCredits";
import { useLunaCreditsStore } from "../../../zustand/useLunaCreditsStore";
import { formatCount, formatDateTime } from "../../../utils/lunaAssistant";
import { formatRenewal } from "../../../utils/lunaCredits";
import { Note } from "./AssistantUi";

const K = "lunaAssistant.credits";

/** Why nothing can be created now although there may be enough credits. */
export function CreditStop({ stop }) {
  const { t, i18n } = useTranslation();
  return (
    <Note tone="warn">
      <p>{t(`lunaAssistant.${stop.key}`)}</p>
      <p>{t("lunaAssistant.errors.again", { date: formatDateTime(i18n.language, stop.resetAt) })}</p>
    </Note>
  );
}

/** Before every request to the AI: the price and the balance, or why it is not possible. */
export function CreditCost({ operation, size, onLeave }) {
  const { t, i18n } = useTranslation();
  const credits = useCredits();
  const price = useCreditCost(operation, size);
  const load = useLunaCreditsStore((s) => s.load);
  const setView = useLunaAssistantStore((s) => s.setView);
  useEffect(() => {
    void load();
  }, [load]);
  if (!price) return null;
  const count = (value) => formatCount(i18n.language, value);
  return (
    <div className="lunaAs__cost">
      <p aria-live="polite">
        <LuCoins size={16} aria-hidden="true" />
        <strong>{t(`${K}.cost`, { credits: count(price.cost) })}</strong>
        <span>{t(`${K}.left`, { credits: count(price.total) })}</span>
      </p>
      {price.stop ? (
        <CreditStop stop={price.stop} />
      ) : price.missing ? (
        <Note tone="warn">
          <p>{t(`${K}.insufficient`, { required: count(price.cost), available: count(price.total) })}</p>
          <p>{t(`${K}.renews`, { date: formatRenewal(i18n.language, credits.monthly.resetAt) })}</p>
          <button
            type="button"
            className="lunaAs__link"
            onClick={() => {
              onLeave();
              setView("credits");
            }}
          >
            {t(`${K}.open`)}
          </button>
        </Note>
      ) : (
        <p className="lunaAs__muted">{t(`${K}.refundHint`)}</p>
      )}
    </div>
  );
}

/** Used part of the free credits of this month. */
export function MonthlyUsage() {
  const { t, i18n } = useTranslation();
  const credits = useCredits();
  if (!credits) return null;
  const { used, limit, resetAt } = credits.monthly;
  const text = t(`${K}.monthlyUsed`, { used: formatCount(i18n.language, used), limit: formatCount(i18n.language, limit) });
  return (
    <div className="lunaAs__usage">
      <p>{text}</p>
      <div
        role="meter"
        aria-label={t(`${K}.monthly`)}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={used}
        aria-valuetext={text}
      >
        <i style={{ inlineSize: `${limit ? Math.min(100, (used / limit) * 100) : 0}%` }} />
      </div>
      <p className="lunaAs__muted">{t(`${K}.renews`, { date: formatRenewal(i18n.language, resetAt) })}</p>
    </div>
  );
}

/** On the overview: the balance, and the way to prices and history. */
export function CreditsCard() {
  const { t, i18n } = useTranslation();
  const credits = useCredits();
  const setView = useLunaAssistantStore((s) => s.setView);
  if (!credits) return null;
  return (
    <section className="lunaAs__card">
      <div className="lunaAs__cardHead">
        <h3>
          <LuCoins size={18} aria-hidden="true" className="lunaAs__scopeIcon" />
          {t(`${K}.title`)}
        </h3>
        <strong className="lunaAs__balance">{formatCount(i18n.language, credits.total)}</strong>
      </div>
      <MonthlyUsage />
      <button type="button" className="lunaAs__link" onClick={() => setView("credits")}>
        {t(`${K}.open`)}
        <LuChevronRight size={16} aria-hidden="true" className="lunaAs__flip" />
      </button>
    </section>
  );
}
