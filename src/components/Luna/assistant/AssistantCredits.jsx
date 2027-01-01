import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCredits } from "../../../hooks/useLunaCredits";
import { usePricing } from "../../../hooks/usePricing";
import { useLunaCreditsStore } from "../../../zustand/useLunaCreditsStore";
import { formatChange, formatCount, formatDateTime, known } from "../../../utils/lunaAssistant";
import {
  CREDIT_HISTORY, CREDIT_PRICES, CREDIT_TIERS, CREDITS_NAME, PACKAGE_NAMES, TIER_MONTHLY_CREDITS, TIER_NAMES, creditStop,
  formatPrice,
} from "../../../utils/lunaCredits";
import { ErrorNote, Note, Skeleton } from "./AssistantUi";
import { CreditStop, MonthlyUsage } from "./CreditsUi";

const K = "lunaAssistant.credits";

/** "up to 5 – 4, up to 10 – 6"; a long list of steps (a plan) only says where it begins. */
function priceText(t, language, steps) {
  const count = (value) => formatCount(language, value);
  if (steps.length === 1) return count(steps[0].credits);
  if (steps.length > 3) return t(`${K}.from`, { credits: count(steps[0].credits) });
  return new Intl.ListFormat(language, { type: "unit" }).format(
    steps.map(({ upTo, credits }) =>
      upTo === null ? count(credits) : t(`${K}.upTo`, { size: count(upTo), credits: count(credits) }),
    ),
  );
}

function Prices() {
  const { t, i18n } = useTranslation();
  const { prices } = useCredits();
  return (
    <section className="lunaAs__card">
      <h3>{t(`${K}.prices`)}</h3>
      <ul className="lunaAs__facts">
        {CREDIT_PRICES.filter((operation) => prices?.[operation]?.length).map((operation) => (
          <li key={operation}>
            <span>{t(`${K}.operations.${operation}`)}</span>
            <strong>{priceText(t, i18n.language, prices[operation])}</strong>
          </li>
        ))}
      </ul>
      <p className="lunaAs__muted">{t(`${K}.pricesHint`)}</p>
    </section>
  );
}

/** What Free and VIP get. Says nothing about buying: that is not possible here. */
function Plans() {
  const { t, i18n } = useTranslation();
  const { tier, monthly } = useCredits();
  return (
    <section className="lunaAs__card">
      <h3>{t(`${K}.plans`)}</h3>
      <ul className="lunaAs__plans">
        {CREDIT_TIERS.map((name) => {
          const mine = tier === name;
          // The own number is always the one of the server.
          const credits = formatCount(i18n.language, mine ? monthly.limit : TIER_MONTHLY_CREDITS[name]);
          return (
            <li key={name} className={mine ? "is-mine" : undefined}>
              <strong>{TIER_NAMES[name]}</strong>
              <span>{t(`${K}.perMonth`, { credits })}</span>
              {mine ? <em>{t(`${K}.currentPlan`)}</em> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Prices of Luna AI, as the server says. Only information: it cannot be bought, and nobody has Premium yet. */
function AiPlans() {
  const { t, i18n } = useTranslation();
  const pricing = usePricing();
  if (!pricing) return null;
  const { currency, lunaFreeCents, lunaPremiumCents, lunaPremiumDays } = pricing;
  const price = (priceCents) => formatPrice(i18n.language, { priceCents, currency });
  return (
    <section className="lunaAs__card">
      <h3>Luna AI</h3>
      <ul className="lunaAs__facts">
        <li>
          <span>Luna AI Free</span>
          <strong>{lunaFreeCents ? price(lunaFreeCents) : t(`${K}.aiFree`)}</strong>
        </li>
        <li>
          <span>Luna AI Premium</span>
          <strong dir="auto">
            {t(`${K}.aiPeriod`, { price: price(lunaPremiumCents), days: formatCount(i18n.language, lunaPremiumDays) })}
          </strong>
        </li>
      </ul>
      <p className="lunaAs__muted">{t(`${K}.aiUnavailable`)}</p>
    </section>
  );
}

/** The monthly budget of the whole platform. */
function Budget() {
  const { t } = useTranslation();
  return (
    <section className="lunaAs__card">
      <h3>{t(`${K}.budget`)}</h3>
      <p className="lunaAs__muted">{t(`${K}.budgetHint`)}</p>
    </section>
  );
}

/** Attempts without a result cost no credits, but there is a limit. */
function FailedAttempts() {
  const { t, i18n } = useTranslation();
  const { failedAttempts } = useCredits();
  if (!failedAttempts) return null;
  return (
    <section className="lunaAs__card">
      <h3>{t(`${K}.failed`)}</h3>
      <ul className="lunaAs__facts">
        {["day", "month"].map((name) => (
          <li key={name}>
            <span>{t(`${K}.failedIn.${name}`)}</span>
            <strong>
              {t(`${K}.failedOf`, {
                used: formatCount(i18n.language, failedAttempts[name].used),
                limit: formatCount(i18n.language, failedAttempts[name].limit),
              })}
            </strong>
          </li>
        ))}
      </ul>
      <p className="lunaAs__muted">{t(`${K}.failedHint`)}</p>
    </section>
  );
}

/** Only the place for a later purchase. Nothing can be paid here: no buttons, no payment provider. */
function Packages() {
  const { t, i18n } = useTranslation();
  const { purchase } = useCredits();
  if (!purchase?.packages?.length) return null;
  return (
    <section className="lunaAs__card">
      <div className="lunaAs__cardHead">
        <h3>{t(`${K}.packages`)}</h3>
        <span className="lunaAs__soon">{t(`${K}.soon`)}</span>
      </div>
      <ul className="lunaAs__packages">
        {purchase.packages.map((item) => (
          <li key={item.id}>
            <span>{PACKAGE_NAMES[item.id] ?? item.id}</span>
            <strong>{formatCount(i18n.language, item.credits)}</strong>
            <small>{formatPrice(i18n.language, item)}</small>
          </li>
        ))}
      </ul>
      <p className="lunaAs__muted">{t(`${K}.packagesHint`)}</p>
    </section>
  );
}

/** "" for an entry this version does not know. */
function entryName(t, { type, operation }) {
  const name = operation ? known(t, `${K}.operations.${operation}`) : "";
  if (type === "SPEND") return name || t(`${K}.entries.SPEND`);
  const text = known(t, `${K}.entries.${type}`);
  return text && name ? `${text}: ${name}` : text;
}

function History() {
  const { t, i18n } = useTranslation();
  const [type, setType] = useState(CREDIT_HISTORY[0]);
  const credits = useCredits();
  const list = useLunaCreditsStore((s) => s.history[type]);
  const loading = useLunaCreditsStore((s) => Boolean(s.historyLoading[type]));
  const error = useLunaCreditsStore((s) => s.historyError[type]);
  const loadHistory = useLunaCreditsStore((s) => s.loadHistory);
  // Every new balance may have a new entry.
  useEffect(() => {
    void loadHistory(type);
  }, [loadHistory, type, credits]);
  const items = list?.items;
  return (
    <section className="lunaAs__card">
      <h3>{t(`${K}.history`)}</h3>
      <div className="lunaAs__segments" role="group" aria-label={t(`${K}.history`)}>
        {CREDIT_HISTORY.map((code) => (
          <button key={code} type="button" aria-pressed={type === code} onClick={() => setType(code)}>
            {t(`${K}.historyTypes.${code}`)}
          </button>
        ))}
      </div>
      <ErrorNote error={error} onRetry={() => void loadHistory(type)} />
      {!items && !error ? <Skeleton cards={1} /> : null}
      {items && !items.length ? <p className="lunaAs__muted">{t(`${K}.historyEmpty.${type}`)}</p> : null}
      {items?.length ? (
        <ul className="lunaAs__ledger" aria-label={t(`${K}.historyTypes.${type}`)}>
          {items.map((entry) => (
            <li key={entry.id}>
              <span>
                {entryName(t, entry)}
                <small>{formatDateTime(i18n.language, entry.createdAt)}</small>
              </span>
              <strong className={entry.credits > 0 ? "is-plus" : undefined}>
                <bdi>{formatChange(i18n.language, entry.credits)}</bdi>
              </strong>
            </li>
          ))}
        </ul>
      ) : null}
      {list?.nextCursor ? (
        <button
          type="button"
          className="lunaAs__btn lunaAs__btn--small"
          disabled={loading}
          onClick={() => void loadHistory(type, { more: true })}
        >
          {t("lunaAssistant.reports.more")}
        </button>
      ) : null}
    </section>
  );
}

export default function AssistantCredits() {
  const { t, i18n } = useTranslation();
  const credits = useCredits();
  const stop = creditStop(credits);
  const known = useLunaCreditsStore((s) => Boolean(s.credits));
  const error = useLunaCreditsStore((s) => s.error);
  const load = useLunaCreditsStore((s) => s.load);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <div className="lunaAs__stack">
      <h2 tabIndex={-1}>{t(`${K}.title`)}</h2>
      <ErrorNote error={error} onRetry={() => void load()} />
      {!known && !error ? <Skeleton cards={2} /> : null}
      {known && !credits ? <Note>{t(`${K}.off`)}</Note> : null}
      {credits ? (
        <>
          {stop ? <CreditStop stop={stop} /> : null}
          <section className="lunaAs__card lunaAs__card--accent">
            <p className="lunaAs__muted">{t(`${K}.available`)}</p>
            <p className="lunaAs__total">
              <strong>{formatCount(i18n.language, credits.total)}</strong> <span>{CREDITS_NAME}</span>
            </p>
            <MonthlyUsage />
            <ul className="lunaAs__facts">
              <li>
                <span>{t(`${K}.monthlyLeft`)}</span>
                <strong>{formatCount(i18n.language, credits.monthly.balance)}</strong>
              </li>
              <li>
                <span>{t(`${K}.purchased`)}</span>
                <strong>{formatCount(i18n.language, credits.purchased)}</strong>
              </li>
            </ul>
            <p className="lunaAs__muted">{t(`${K}.rules`)}</p>
          </section>
          <Prices />
          <Plans />
          <AiPlans />
          <FailedAttempts />
          <Budget />
          <Packages />
          <History />
        </>
      ) : null}
    </div>
  );
}
