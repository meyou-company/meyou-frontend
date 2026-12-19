import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { LuCheck, LuLock, LuPlus, LuTrendingDown, LuTrendingUp } from "react-icons/lu";
import { useLunaAssistantStore } from "../../../zustand/useLunaAssistantStore";
import {
  LUNA_SCOPES, formatChange, formatCount, formatDate, formatPercent, known, metricName,
} from "../../../utils/lunaAssistant";
import { ErrorNote, Note, PeriodPicker, ScopeIcon, Skeleton } from "./AssistantUi";
import FollowerChart from "./FollowerChart";

function Tile({ label, value, change }) {
  const Trend = change?.value > 0 ? LuTrendingUp : change?.value < 0 ? LuTrendingDown : null;
  return (
    <div className="lunaAs__tile">
      <span>{label}</span>
      <strong>{value}</strong>
      {change ? (
        <small className={change.value > 0 ? "is-up" : change.value < 0 ? "is-down" : undefined}>
          {Trend ? <Trend size={13} aria-hidden="true" /> : null}
          {change.text}
        </small>
      ) : null}
    </div>
  );
}

function CardHead({ scope }) {
  const { t } = useTranslation();
  return (
    <div className="lunaAs__cardHead">
      <h3>
        <ScopeIcon scope={scope} />
        {t(`lunaAssistant.scopes.${scope}`)}
      </h3>
    </div>
  );
}

function ProfileCard({ profile }) {
  const { t } = useTranslation();
  const name = (field) => known(t, `lunaAssistant.fields.${field}`);
  const total = profile.filled.length + profile.missing.length;
  return (
    <section className="lunaAs__card">
      <CardHead scope="PROFILE" />
      {total ? (
        <>
          <p>{t("lunaAssistant.home.profileFilled", { filled: profile.filled.length, total })}</p>
          <div className="lunaAs__meter" aria-hidden="true">
            <i style={{ width: `${(profile.filled.length / total) * 100}%` }} />
          </div>
        </>
      ) : null}
      <ul className="lunaAs__fields">
        {profile.missing.map((field) =>
          name(field) ? (
            <li key={field} className="is-missing">
              <LuPlus size={14} aria-hidden="true" />
              {name(field)}
              <span className="lunaAs__srOnly"> — {t("lunaAssistant.home.missing")}</span>
            </li>
          ) : null,
        )}
        {profile.filled.map((field) =>
          name(field) ? (
            <li key={field}>
              <LuCheck size={14} aria-hidden="true" />
              {name(field)}
            </li>
          ) : null,
        )}
      </ul>
      {profile.missing.length ? <p className="lunaAs__muted">{t("lunaAssistant.home.profileMissingHint")}</p> : null}
      {profile.hidden.length ? <p className="lunaAs__muted">{t("lunaAssistant.home.profileHidden")}</p> : null}
    </section>
  );
}

function ContentCard({ scope, data }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const metric = (name) => known(t, `lunaAssistant.metrics.${metricName(name, scope)}`);
  const format = (code) => known(t, `lunaAssistant.formats.${code}`);
  const count = (value) => formatCount(language, value);
  const previous = data.previousPeriod;
  const compared = data.byFormat.filter((f) => f.averagePerItem !== null && format(f.format));
  const widest = Math.max(...compared.map((f) => f.averagePerItem), 0) || 1;
  const empty = data.status === "NO_DATA";

  return (
    <section className="lunaAs__card">
      <CardHead scope={scope} />
      <div className="lunaAs__tiles">
        <Tile
          label={metric("published")}
          value={count(data.published)}
          change={
            previous
              ? { value: 0, text: t("lunaAssistant.home.before", { value: count(previous.published) }) }
              : undefined
          }
        />
        <Tile
          label={metric("interactions")}
          value={count(data.interactions)}
          change={
            data.interactionsChangePercent === null
              ? undefined
              : { value: data.interactionsChangePercent, text: formatPercent(language, data.interactionsChangePercent) }
          }
        />
        {data.averagePerItem === null ? null : (
          <Tile label={metric("averagePerItem")} value={count(data.averagePerItem)} />
        )}
        <Tile label={metric("total")} value={count(data.total)} />
      </div>
      {data.status === "SUFFICIENT" ? null : (
        <Note>
          <p>{t(empty ? "lunaAssistant.home.noData" : "lunaAssistant.home.littleData")}</p>
          <p>{t("lunaAssistant.home.needed", data.needed)}</p>
        </Note>
      )}
      {empty ? null : (
        <details className="lunaAs__more">
          <summary>{t("lunaAssistant.home.details")}</summary>
          <dl className="lunaAs__list">
            {Object.entries(data.received).map(([name, value]) =>
              metric(name) ? (
                <div key={name}>
                  <dt>{metric(name)}</dt>
                  <dd>{count(value)}</dd>
                </div>
              ) : null,
            )}
          </dl>
          {compared.length ? (
            <>
              <h4>{t("lunaAssistant.home.byFormat")}</h4>
              <ul className="lunaAs__bars">
                {compared.map((f) => (
                  <li key={f.format}>
                    <span>
                      {format(f.format)}
                      {data.bestFormat === f.format ? <em>{metric("bestFormat")}</em> : null}
                    </span>
                    <i aria-hidden="true">
                      <b style={{ width: `${(f.averagePerItem / widest) * 100}%` }} />
                    </i>
                    <strong>{count(f.averagePerItem)}</strong>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {data.top.length ? (
            <>
              <h4>{t("lunaAssistant.home.top")}</h4>
              <ol className="lunaAs__top">
                {data.top.map((item) => (
                  <li key={item.id}>
                    <p dir="auto">{item.text || item.media.map(format).filter(Boolean).join(", ") || format("TEXT")}</p>
                    <small>
                      {formatDate(language, item.publishedAt)}
                      {Object.entries(item.interactions)
                        .filter(([name, value]) => value > 0 && metric(name))
                        .map(([name, value]) => ` · ${metric(name)}: ${count(value)}`)
                        .join("")}
                    </small>
                  </li>
                ))}
              </ol>
            </>
          ) : null}
        </details>
      )}
      {scope !== "AUDIENCE" && !data.includesRestricted ? (
        <p className="lunaAs__muted">{t("lunaAssistant.home.publicOnly")}</p>
      ) : null}
    </section>
  );
}

function AudienceCard({ data }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { history } = data;
  return (
    <section className="lunaAs__card">
      <CardHead scope="AUDIENCE" />
      <div className="lunaAs__tiles">
        <Tile
          label={t("lunaAssistant.metrics.followers")}
          value={formatCount(language, data.followers)}
          change={history.change === null ? undefined : { value: history.change, text: formatChange(language, history.change) }}
        />
        <Tile label={t("lunaAssistant.metrics.newFollowers")} value={formatCount(language, data.newFollowers)} />
        <Tile label={t("lunaAssistant.metrics.following")} value={formatCount(language, data.following)} />
      </div>
      {history.days.length > 1 ? <FollowerChart key={history.days.length} days={history.days} /> : null}
      {history.status === "SUFFICIENT" ? null : (
        <Note>
          <p>{t("lunaAssistant.home.historyShort", { have: history.days.length, days: history.needed.days })}</p>
        </Note>
      )}
    </section>
  );
}

function LockedCard({ scope, onOpen }) {
  const { t } = useTranslation();
  return (
    <section className="lunaAs__card lunaAs__card--locked">
      <CardHead scope={scope} />
      <p className="lunaAs__muted">
        <LuLock size={14} aria-hidden="true" /> {t("lunaAssistant.home.locked")}
      </p>
      <button type="button" className="lunaAs__btn lunaAs__btn--small" onClick={onOpen}>
        {t("lunaAssistant.home.managePermissions")}
      </button>
    </section>
  );
}

export default function AssistantStats() {
  const { t, i18n } = useTranslation();
  const period = useLunaAssistantStore((s) => s.period);
  const stats = useLunaAssistantStore((s) => s.stats[s.period]);
  const statsLoading = useLunaAssistantStore((s) => s.statsLoading);
  const statsError = useLunaAssistantStore((s) => s.statsError);
  const grantedAt = useLunaAssistantStore((s) => s.assistant.consent?.grantedAt);
  const setPeriod = useLunaAssistantStore((s) => s.setPeriod);
  const setView = useLunaAssistantStore((s) => s.setView);
  const loadStats = useLunaAssistantStore((s) => s.loadStats);

  useEffect(() => {
    void loadStats();
  }, [loadStats, period, grantedAt]);

  const card = (scope) => {
    const data = stats[scope.toLowerCase()];
    if (!data) return <LockedCard key={scope} scope={scope} onOpen={() => setView("permissions")} />;
    if (scope === "PROFILE") return <ProfileCard key={scope} profile={data} />;
    if (scope === "AUDIENCE") return <AudienceCard key={`${scope}-${period}`} data={data} />;
    return <ContentCard key={scope} scope={scope} data={data} />;
  };
  const notMeasured = (stats?.notMeasured ?? []).map((code) => known(t, `lunaAssistant.notMeasured.${code}`)).filter(Boolean);

  return (
    <div className="lunaAs__stack">
      <div className="lunaAs__toolbar">
        <h2 tabIndex={-1}>{t("lunaAssistant.home.statsTitle")}</h2>
        <PeriodPicker value={period} onChange={setPeriod} />
      </div>
      <ErrorNote error={statsError} onRetry={() => void loadStats({ force: true })} />
      {stats ? (
        <>
          <div className="lunaAs__grid">{LUNA_SCOPES.map(card)}</div>
          <p className="lunaAs__muted">
            {t("lunaAssistant.home.source")}
            {notMeasured.length
              ? ` ${t("lunaAssistant.home.notMeasured", {
                  names: new Intl.ListFormat(i18n.language, { type: "unit" }).format(notMeasured),
                })}`
              : ""}
          </p>
        </>
      ) : statsLoading || !statsError ? (
        <Skeleton cards={4} />
      ) : null}
    </div>
  );
}
