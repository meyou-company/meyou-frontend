import { useId } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronRight, LuCrown } from "react-icons/lu";
import { Link } from "react-router-dom";
import profileIcons from "../../constants/profileIcons";
import { useOwnVipEnabled } from "../../hooks/useOwnVipEnabled";
import { usePricing } from "../../hooks/usePricing";
import { getApiErrorMessage } from "../../utils/getApiErrorMessage";
import { formatPrice } from "../../utils/lunaCredits";
import "./Wallet.scss";

const RULES = ["rulesOnce", "rulesNoRefund", "rulesNoRemove", "rulesModeration"];

/**
 * «My balance», the web version of Mobile `WalletScreen`. The server has no balance, payments, referral links or
 * payouts yet, so every amount is «—» (never a zero), nothing is requested from routes that do not exist and there are
 * no buttons without an effect. The only real state is the VIP switch of my own profile.
 */
export default function Wallet({ onGoBack, onGoNotifications }) {
  const { t } = useTranslation();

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
        <Balance />
        <div className="wallet__columns">
          <div className="wallet__column">
            <Earnings />
            <Card title={t("walletPage.payoutTitle")}>
              <p className="wallet__text">{t("walletPage.payoutText")}</p>
            </Card>
          </div>
          <div className="wallet__column">
            <Card title={t("walletPage.historyTitle")}>
              <p className="wallet__text">{t("walletPage.historyText")}</p>
            </Card>
            <Rules />
          </div>
        </div>
      </main>
    </div>
  );
}

/** The four amounts. All unknown until the server has a balance. */
function Balance() {
  const { t } = useTranslation();
  return (
    <section className="wallet__balance" aria-label={t("profile.myBalance")}>
      <div className="wallet-hero">
        <Amount label={t("walletPage.available")} large />
        <div className="wallet-hero__notice" role="note">
          <p className="wallet-hero__noticeTitle">{t("walletPage.offTitle")}</p>
          <p className="wallet-hero__noticeText">{t("walletPage.offText")}</p>
        </div>
      </div>
      <Tiles keys={["pending", "total", "withdrawable"]} />
    </section>
  );
}

function Earnings() {
  const { t } = useTranslation();
  const { vipEnabled, failure, retry } = useOwnVipEnabled();

  let body;
  if (vipEnabled) {
    body = (
      <>
        <Tiles keys={["subscribers", "payments", "earned"]} />
        <PerSubscriber />
        {/* No link is made up: nobody would count a plain profile link as a referral. */}
        <div className="wallet-referral">
          <h3 className="wallet__strong">{t("walletPage.referralTitle")}</h3>
          <p className="wallet__text">{t("walletPage.referralText")}</p>
        </div>
      </>
    );
  } else if (vipEnabled === false) {
    body = (
      <>
        <p className="wallet__text">{t("walletPage.vipOff")}</p>
        <Link className="wallet__primaryBtn" to="/settings/vip-access">
          {t("walletPage.vipEnable")}
        </Link>
      </>
    );
  } else if (failure) {
    body = (
      <div className="wallet__state" role="alert">
        <p className="wallet__text">{getApiErrorMessage(failure.error)}</p>
        <button type="button" className="wallet__primaryBtn" onClick={retry}>
          {t("common.retry")}
        </button>
      </div>
    );
  } else {
    body = (
      <div className="wallet__state" role="status">
        <span className="wallet__spinner" aria-hidden="true" />
        <span className="wallet__text">{t("common.loading")}</span>
      </div>
    );
  }

  return (
    <Card title={t("walletPage.vipTitle")} icon={<LuCrown className="wallet-card__crown" aria-hidden="true" />}>
      {body}
    </Card>
  );
}

/**
 * What the profile owner earns from one new paying VIP subscriber (a term of the server, not a balance). The price of VIP
 * is not named here: how a payment is divided is not shown to users.
 */
function PerSubscriber() {
  const { t, i18n } = useTranslation();
  const pricing = usePricing();
  return (
    <div className="wallet-earn">
      <div className="wallet-earn__head">
        <div className="wallet-earn__copy">
          <h3 className="wallet__strong">{t("walletPage.perSubscriberTitle")}</h3>
          {pricing ? (
            <bdi className="wallet-earn__value">
              {formatPrice(i18n.language, { priceCents: pricing.rewardCents, currency: pricing.currency })}
            </bdi>
          ) : (
            <>
              <span className="wallet-earn__value" aria-hidden="true">
                —
              </span>
              <span className="wallet__srOnly">{t("walletPage.unknown")}</span>
            </>
          )}
        </div>
        <span className="wallet-earn__icon" aria-hidden="true">
          <LuCrown />
        </span>
      </div>
      <p className="wallet-earn__text">{t("walletPage.perSubscriberText")}</p>
    </div>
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

function Tiles({ keys }) {
  const { t } = useTranslation();
  return (
    <div className="wallet-tiles">
      {keys.map((key) => (
        <div key={key} className="wallet-tile">
          <Amount label={t(`walletPage.${key}`)} />
        </div>
      ))}
    </div>
  );
}

/** A value the server does not have yet: «—», read aloud as «not available yet». */
function Amount({ label, large = false }) {
  const { t } = useTranslation();
  return (
    <div className={`wallet-amount${large ? " wallet-amount--large" : ""}`}>
      <span className="wallet-amount__label">{label}</span>
      <span className="wallet-amount__value" aria-hidden="true">
        —
      </span>
      <span className="wallet__srOnly">{t("walletPage.unknown")}</span>
    </div>
  );
}
