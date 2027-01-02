import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronRight, LuCrown } from "react-icons/lu";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import profileIcons from "../../constants/profileIcons";
import { useLoad } from "../../hooks/useLoad";
import { useOwnVipEnabled } from "../../hooks/useOwnVipEnabled";
import { walletApi } from "../../services/walletApi";
import { copyText } from "../../utils/copyText";
import { canUseSystemShare, shareViaSystem } from "../../utils/externalShareLinks";
import { getApiErrorMessage } from "../../utils/getApiErrorMessage";
import { formatPrice } from "../../utils/lunaCredits";
import { HISTORY_TYPES, PERIODS, shortId, timeZone } from "../../utils/wallet";
import { useAuthStore } from "../../zustand/useAuthStore";
import WalletChart from "./WalletChart";
import WithdrawForm from "./WithdrawForm";
import "./Wallet.scss";

const RULES = ["rulesOnce", "rulesNoRefund", "rulesNoRemove", "rulesModeration", "rulesRights"];

/**
 * «My balance»: what the server has counted (docs/WALLET.md of the backend). The page counts nothing itself. Sales, the
 * earning and the money for a payout are three different things and are never shown as one. No answer is «—», never a zero.
 */
export default function Wallet({ onGoBack, onGoNotifications }) {
  const { t } = useTranslation();
  const userId = useAuthStore((s) => s.user?.id ?? "");
  const overview = useLoad(userId, walletApi.overview);
  // After a payout the history is asked again too.
  const [version, setVersion] = useState(0);

  return (
    <div className="wallet">
      <header className="wallet__topbar">
        <button type="button" className="wallet__iconBtn" onClick={onGoBack} aria-label={t("common.back")}>
          <img className="wallet__backIcon" src={profileIcons.arrowLeftBlack} alt="" />
        </button>
        <h1 className="wallet__title">{t("profile.myBalance")}</h1>
        <button
          type="button"
          className="wallet__iconBtn"
          onClick={onGoNotifications}
          aria-label={t("navigation.notifications")}
        >
          <img className="wallet__bellIcon" src={profileIcons.bellBlack} alt="" />
        </button>
      </header>

      <main className="wallet__content">
        {overview.error ? <Failure error={overview.error} onRetry={overview.reload} /> : null}
        <Balance
          overview={overview.data}
          onPaidOut={() => {
            overview.reload();
            setVersion((n) => n + 1);
          }}
        />
        <VipSwitch />
        <Statistics key={`s-${userId}`} userId={userId} overview={overview.data} />
        <div className="wallet__columns">
          <div className="wallet__column">
            <Referral userId={userId} />
            <Info overview={overview.data} />
          </div>
          <div className="wallet__column">
            <History key={`h-${userId}-${version}`} userId={userId} />
            <Rules />
          </div>
        </div>
      </main>
    </div>
  );
}

const useMoney = () => {
  const { i18n } = useTranslation();
  return (wallet, cents) =>
    wallet && Number.isInteger(cents)
      ? formatPrice(i18n.language, { priceCents: cents, currency: wallet.currency })
      : null;
};

/** What can be paid out now, apart from everything that only looks like it. */
function Balance({ overview, onPaidOut }) {
  const { t } = useTranslation();
  const money = useMoney();
  const [open, setOpen] = useState(false);
  const wallet = overview?.wallets[0];
  const balance = wallet?.balance;
  const payoutsOpen = overview?.payouts.available === true;
  return (
    <section className="wallet__balance" aria-label={t("profile.myBalance")}>
      <div className="wallet-hero">
        <div className="wallet-hero__main">
          <Amount label={t("walletPage.available")} value={money(wallet, balance?.availableCents)} large />
          <button
            type="button"
            className="wallet-hero__btn"
            disabled={!payoutsOpen || open}
            aria-describedby={payoutsOpen ? undefined : "wallet-withdraw-off"}
            onClick={() => setOpen(true)}
          >
            {t("walletPage.withdraw")}
          </button>
        </div>
        {overview && !(payoutsOpen && overview.payments.available) ? (
          <div className="wallet-hero__notice" role="note">
            {overview.payments.available ? null : (
              <>
                <p className="wallet-hero__noticeTitle">{t("walletPage.offTitle")}</p>
                <p className="wallet-hero__noticeText">{t("walletPage.offText")}</p>
              </>
            )}
            {payoutsOpen ? null : (
              <p className="wallet-hero__noticeText" id="wallet-withdraw-off">
                {t("walletPage.withdrawOff")}
              </p>
            )}
          </div>
        ) : null}
      </div>
      {open && wallet ? (
        <WithdrawForm
          currency={wallet.currency}
          onCancel={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            toast.success(t("walletPage.payout.sent"));
            onPaidOut();
          }}
        />
      ) : null}
      <Tiles
        items={[
          ["pending", money(wallet, balance?.pendingCents)],
          ["reserved", money(wallet, balance?.reservedCents)],
          ["withdrawn", money(wallet, balance?.withdrawnCents)],
        ]}
      />
      {/* Another currency is another wallet, never a part of this sum. */}
      {overview?.wallets.slice(1).map((w) => (
        <Tiles
          key={w.currency}
          items={[
            ["available", money(w, w.balance.availableCents)],
            ["pending", money(w, w.balance.pendingCents)],
            ["totalSales", money(w, w.totals.salesCents)],
          ]}
        />
      ))}
    </section>
  );
}

/** Only when there is something to do: selling needs the VIP switch of my own profile. */
function VipSwitch() {
  const { t } = useTranslation();
  const { vipEnabled, failure, retry } = useOwnVipEnabled();
  if (failure) return <Failure error={failure.error} onRetry={retry} />;
  if (vipEnabled !== false) return null;
  return (
    <Card title={t("walletPage.vipTitle")} icon={<LuCrown className="wallet-card__crown" aria-hidden="true" />}>
      <p className="wallet__text">{t("walletPage.vipOff")}</p>
      <Link className="wallet__primaryBtn" to="/settings/vip-access">
        {t("walletPage.vipEnable")}
      </Link>
    </Card>
  );
}

function Statistics({ userId, overview }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const [range, setRange] = useState({ period: "LAST_30_DAYS" });
  const [draft, setDraft] = useState(null);
  const [dateError, setDateError] = useState(false);
  const stats = useLoad(`${userId}|${range.period}|${range.from ?? ""}|${range.to ?? ""}`, () =>
    walletApi.statistics({ ...range, timeZone: timeZone() }),
  );
  const wallet = overview?.wallets[0];
  const totals = stats.data?.totals;
  const sum = (key) => money(stats.data, totals?.[key]);
  const count = (n) => (Number.isInteger(n) ? new Intl.NumberFormat(i18n.language).format(n) : null);

  const choose = (period) => {
    setDateError(false);
    setDraft(period === "CUSTOM" ? { from: range.from ?? "", to: range.to ?? "" } : null);
    if (period !== "CUSTOM") setRange({ period });
  };
  const applyDates = (event) => {
    event.preventDefault();
    const valid = Boolean(draft.from && draft.to && draft.from <= draft.to);
    setDateError(!valid);
    if (valid) setRange({ period: "CUSTOM", ...draft });
  };
  const selected = draft ? "CUSTOM" : range.period;

  return (
    <Card title={t("walletPage.statsTitle")} icon={<LuCrown className="wallet-card__crown" aria-hidden="true" />}>
      <div className="wallet-sales">
        <Amount label={t("walletPage.totalSales")} value={money(wallet, wallet?.totals.salesCents)} large />
        <p className="wallet__text">{t("walletPage.totalSalesHint")}</p>
      </div>
      <Tiles
        items={[
          ["activeSubscribers", count(overview?.activeVipSubscribers)],
          ["purchases", count(wallet?.totals.purchases)],
          ["net", money(wallet, wallet?.totals.netCents)],
        ]}
      />
      <Choices
        label={t("walletPage.periodLabel")}
        options={PERIODS.map((id) => [id, t(`walletPage.period.${id}`)])}
        value={selected}
        onChange={choose}
      />
      {draft ? (
        <form className="wallet-dates" onSubmit={applyDates} noValidate>
          {["from", "to"].map((side) => (
            <label key={side} className="wallet-field">
              <span>{t(`walletPage.${side}`)}</span>
              <input
                type="date"
                value={draft[side]}
                onChange={(e) => setDraft({ ...draft, [side]: e.target.value })}
              />
            </label>
          ))}
          <button type="submit" className="wallet__secondaryBtn">
            {t("walletPage.apply")}
          </button>
          {dateError ? (
            <p className="wallet__error" role="alert">
              {t("walletPage.dateInvalid")}
            </p>
          ) : null}
        </form>
      ) : null}
      {stats.error ? <Failure error={stats.error} onRetry={stats.reload} /> : null}
      <div className="wallet-period" aria-busy={stats.loading} data-testid="wallet-period">
        <Tiles
          items={[
            ["sales", sum("salesCents")],
            ["refunds", sum("refundsCents")],
            ["netSales", sum("netSalesCents")],
          ]}
        />
        <Tiles
          items={[
            ["gross", sum("grossCents")],
            ["deductions", sum("deductionsCents")],
            ...(totals?.reversedCents ? [["reversed", sum("reversedCents")]] : []),
            ...(totals?.adjustmentsCents ? [["adjustments", sum("adjustmentsCents")]] : []),
            ["net", sum("netCents")],
          ]}
        />
        <Tiles
          items={[
            ["purchases", count(totals?.purchases)],
            ["withdrawn", sum("withdrawnCents")],
          ]}
        />
        {stats.data ? <WalletChart series={stats.data.series} currency={stats.data.currency} /> : null}
      </div>
      <p className="wallet__text">{t("walletPage.netHint")}</p>
    </Card>
  );
}

function Referral({ userId }) {
  const { t, i18n } = useTranslation();
  const { data, error, reload } = useLoad(userId, walletApi.referral);
  const count = (n) => (Number.isInteger(n) ? new Intl.NumberFormat(i18n.language).format(n) : null);

  const copy = async () => {
    if (await copyText(data.url)) toast.success(t("posts.share.linkCopied"));
    else toast.error(t("walletPage.copyFailed"));
  };
  const share = () => {
    if (!canUseSystemShare()) return void copy();
    shareViaSystem({ postUrl: data.url, title: "LunMeYo", text: t("walletPage.referralShare") }).catch((e) => {
      if (e?.name !== "AbortError") void copy();
    });
  };

  return (
    <Card title={t("walletPage.referralTitle")}>
      <p className="wallet__text">{t("walletPage.referralText")}</p>
      {error ? <Failure error={error} onRetry={reload} /> : null}
      {data ? (
        <>
          <label className="wallet-field">
            <span>{t("walletPage.referralLink")}</span>
            <input readOnly dir="ltr" value={data.url} onFocus={(e) => e.target.select()} />
          </label>
          <div className="wallet__actions">
            <button type="button" className="wallet__primaryBtn" onClick={() => void copy()}>
              {t("live.copyLink")}
            </button>
            <button type="button" className="wallet__secondaryBtn" onClick={share}>
              {t("live.share")}
            </button>
          </div>
        </>
      ) : null}
      <Tiles
        items={[
          ["invited", count(data?.stats.invitedUsers)],
          ["registrations", count(data?.stats.successfulRegistrations)],
          ["referralPurchases", count(data?.stats.vipPurchases)],
          [
            "referralSales",
            data ? formatPrice(i18n.language, { priceCents: data.stats.vipSalesCents, currency: data.currency }) : null,
          ],
        ]}
      />
      <p className="wallet__text">{t("walletPage.referralNote")}</p>
    </Card>
  );
}

function History({ userId }) {
  const { t, i18n } = useTranslation();
  const [type, setType] = useState("");
  const params = { limit: 20, ...(type ? { type } : {}) };
  const first = useLoad(`${userId}|${type}`, () => walletApi.entries(params));
  const [more, setMore] = useState({ of: null, items: [], nextCursor: null, error: null, busy: false });
  // Further pages belong to the first page they follow.
  const rest = more.of === first.data ? more : { items: [], nextCursor: first.data?.nextCursor ?? null, error: null, busy: false };
  const items = [...(first.data?.items ?? []), ...rest.items];

  const loadMore = async () => {
    const of = first.data;
    setMore({ of, ...rest, error: null, busy: true });
    try {
      const page = await walletApi.entries({ ...params, cursor: rest.nextCursor });
      setMore({ of, items: [...rest.items, ...page.items], nextCursor: page.nextCursor, error: null, busy: false });
    } catch (error) {
      setMore({ of, ...rest, error, busy: false });
    }
  };

  return (
    <Card title={t("walletPage.historyTitle")}>
      <Choices
        label={t("walletPage.historyFilter")}
        options={[["", t("walletPage.filter.all")], ...HISTORY_TYPES.map((id) => [id, t(`walletPage.filter.${id}`)])]}
        value={type}
        onChange={setType}
      />
      {first.error ? <Failure error={first.error} onRetry={first.reload} /> : null}
      {first.loading && !first.data ? <Loading /> : null}
      {first.data && !items.length ? <p className="wallet__text">{t("walletPage.historyEmpty")}</p> : null}
      {items.length ? (
        <ul className="wallet-history">
          {items.map((item) => (
            <li key={item.id} className="wallet-history__item">
              <div className="wallet-history__main">
                <span className="wallet__strong">{t(`walletPage.entry.${item.type}`)}</span>
                <bdi className={`wallet-history__amount${item.affectsBalance ? "" : " is-fact"}`}>
                  {item.affectsBalance && item.amountCents > 0 ? "+" : ""}
                  {formatPrice(i18n.language, { priceCents: item.amountCents, currency: item.currency })}
                </bdi>
              </div>
              <p className="wallet__text">
                {[
                  new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(
                    new Date(item.createdAt),
                  ),
                  t(`walletPage.status.${item.status}`),
                  ...(item.affectsBalance ? [] : [t("walletPage.notBalance")]),
                ].join(" · ")}
              </p>
              <p className="wallet__text wallet-history__ids">
                {[
                  t("walletPage.operationNo", { id: shortId(item.id) }),
                  ...(item.purchaseId ? [t("walletPage.purchaseNo", { id: shortId(item.purchaseId) })] : []),
                  ...(item.payoutId ? [t("walletPage.payoutNo", { id: shortId(item.payoutId) })] : []),
                ].join(" · ")}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
      {rest.error ? (
        <p className="wallet__error" role="alert">
          {getApiErrorMessage(rest.error)}
        </p>
      ) : null}
      {rest.nextCursor ? (
        <button type="button" className="wallet__secondaryBtn" disabled={rest.busy} onClick={() => void loadMore()}>
          {t("walletPage.more")}
        </button>
      ) : null}
    </Card>
  );
}

/** Only rules the server uses now. Without an approved rule no percentage, amount, fee or date is named. */
function Info({ overview }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const wallet = overview?.wallets[0];
  const terms = overview?.terms;
  const payout = overview?.payouts.terms;
  return (
    <Card title={t("walletPage.infoTitle")}>
      <div>
        <h3 className="wallet__strong">{t("walletPage.infoReward")}</h3>
        {terms ? (
          <>
            <p className="wallet__text">
              {terms.reward.kind === "FIXED"
                ? t("walletPage.infoRewardFixed", { amount: money(wallet, terms.reward.amountCents) })
                : t("walletPage.infoRewardPercent", {
                    percent: new Intl.NumberFormat(i18n.language, {
                      style: "percent",
                      maximumFractionDigits: 2,
                    }).format(terms.reward.basisPoints / 10000),
                  })}
            </p>
            <p className="wallet__text">{t("walletPage.infoHold", { days: terms.holdDays })}</p>
          </>
        ) : (
          <p className="wallet__text">{t("walletPage.infoRewardNone")}</p>
        )}
      </div>
      <div>
        <h3 className="wallet__strong">{t("walletPage.infoPayouts")}</h3>
        <p className="wallet__text">
          {payout
            ? t("walletPage.infoPayoutTerms", { min: money(wallet, payout.minCents) })
            : t("walletPage.withdrawOff")}
        </p>
      </div>
      <p className="wallet__actions">
        <Link className="wallet__link" to="/legal/terms">
          {t("menu.terms")}
        </Link>
        <Link className="wallet__link" to="/legal/privacy">
          {t("menu.privacyPolicy")}
        </Link>
      </p>
    </Card>
  );
}

/** The rules, and the existing VIP list: its people open their profile, where a report can be sent. */
function Rules() {
  const { t } = useTranslation();
  return (
    <Card title={t("walletPage.rulesTitle")}>
      <p className="wallet__text">{t("walletPage.rulesHint")}</p>
      <ul className="wallet-rules">
        {RULES.map((key) => (
          <li key={key}>{t(`walletPage.${key}`)}</li>
        ))}
      </ul>
      <Link className="wallet-row" to="/friends?tab=vip">
        <span className="wallet-row__copy">
          <span className="wallet__strong">{t("friends.page.tabVip")}</span>
          <span className="wallet__text">{t("walletPage.reportHint")}</span>
        </span>
        <LuChevronRight className="wallet-row__arrow" aria-hidden="true" />
      </Link>
    </Card>
  );
}

function Card({ title, icon, children }) {
  const titleId = useId();
  return (
    <section className="wallet-card" aria-labelledby={titleId}>
      <h2 id={titleId} className="wallet-card__title">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

function Choices({ label, options, value, onChange }) {
  return (
    <div className="wallet-choices" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** An API without the wallet (404) is an older one: the same words as for an outage, no zero. */
function Failure({ error, onRetry }) {
  const { t } = useTranslation();
  const old = error?.response?.status === 404;
  return (
    <div className="wallet__state" role="alert">
      <p className="wallet__text">{old || !error ? t("walletPage.unavailable") : getApiErrorMessage(error)}</p>
      <button type="button" className="wallet__secondaryBtn" onClick={onRetry}>
        {t("common.retry")}
      </button>
    </div>
  );
}

function Loading() {
  const { t } = useTranslation();
  return (
    <div className="wallet__state" role="status">
      <span className="wallet__spinner" aria-hidden="true" />
      <span className="wallet__text">{t("common.loading")}</span>
    </div>
  );
}

function Tiles({ items }) {
  const { t } = useTranslation();
  return (
    <div className="wallet-tiles">
      {items.map(([key, value]) => (
        <div key={key} className="wallet-tile">
          <Amount label={t(`walletPage.${key}`)} value={value} />
        </div>
      ))}
    </div>
  );
}

/** Null is «—», read aloud as «not available yet». */
function Amount({ label, value, large = false }) {
  const { t } = useTranslation();
  return (
    <div className={`wallet-amount${large ? " wallet-amount--large" : ""}`}>
      <span className="wallet-amount__label">{label}</span>
      {value === null || value === undefined ? (
        <>
          <span className="wallet-amount__value" aria-hidden="true">
            —
          </span>
          <span className="wallet__srOnly">{t("walletPage.unknown")}</span>
        </>
      ) : (
        <bdi className="wallet-amount__value">{value}</bdi>
      )}
    </div>
  );
}
