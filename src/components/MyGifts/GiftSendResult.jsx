import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { formatWaitingTime } from "../../utils/getApiErrorMessage";
import {
  canRetryGiftJob,
  GIFT_KEY_CONFLICT,
  GIFTS_UNAVAILABLE,
  SESSION_UNAVAILABLE,
  useGiftSendStore,
} from "../../zustand/useGiftSendStore";

const FAILURE_KEYS = {
  NOT_FOUND: "gifts.recipientUnavailable",
  RATE_LIMITED: "errors.RATE_LIMITED",
  [GIFT_KEY_CONFLICT]: `errors.${GIFT_KEY_CONFLICT}`,
  [GIFTS_UNAVAILABLE]: `errors.${GIFTS_UNAVAILABLE}`,
  [SESSION_UNAVAILABLE]: "errors.NETWORK_ERROR",
};

function jobText(job, t, i18n) {
  if (job.status === "sent") return t("gifts.sent");
  if (job.status === "unknown") return t("gifts.resultUnknown");
  if (job.status === "failed" && job.code) {
    const key = FAILURE_KEYS[job.code] || `errors.${job.code}`;
    if (i18n.exists(key)) return t(key);
  }
  return t("gifts.notSent");
}

/** Seconds left until `until`, updated every second while there are any. */
function useSecondsLeft(until) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (until <= Date.now()) return undefined;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= until) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [until]);
  return Math.max(0, Math.ceil((until - now) / 1000));
}

/** Shown when not every gift was sent: what happened to each one, and a repeat of only the unsent ones. */
export default function GiftSendResult({ onRetry, onClose }) {
  const { t, i18n } = useTranslation();
  const jobs = useGiftSendStore((state) => state.jobs);
  const running = useGiftSendStore((state) => state.running);
  const retryAt = useGiftSendStore((state) => state.retryAt);
  const wait = useSecondsLeft(retryAt);
  const open = !running && jobs.length > 0;

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const anySent = jobs.some((job) => job.status === "sent");
  const anyUnknown = jobs.some((job) => job.status === "unknown");
  const title = anySent
    ? "gifts.sendPartialError"
    : anyUnknown
      ? "gifts.resultUnknown"
      : "gifts.notSent";

  return createPortal(
    <div className="my-gifts-page__confirm" role="dialog" aria-modal="true" aria-labelledby="gift-send-result">
      <button
        type="button"
        className="my-gifts-page__confirmBackdrop"
        onClick={onClose}
        aria-label={t("common.close")}
      />
      <div className="my-gifts-page__confirmPanel">
        <h3 id="gift-send-result" className="my-gifts-page__confirmTitle">{t(title)}</h3>
        <div className="my-gifts-page__friendsList" role="list">
          {jobs.map((job) => (
            <div
              key={job.clientId}
              className="my-gifts-page__friendRow is-static"
              role="listitem"
              data-status={job.status}
            >
              {job.image ? (
                <img className="my-gifts-page__resultImg" src={job.image} alt={job.nameKey ? t(job.nameKey) : ""} />
              ) : null}
              <span className="my-gifts-page__friendMeta">
                <span className="my-gifts-page__friendName">{job.name || t("common.user")}</span>
                <span className="my-gifts-page__resultText">{jobText(job, t, i18n)}</span>
              </span>
            </div>
          ))}
        </div>
        {wait > 0 ? (
          <p className="my-gifts-page__confirmBody">
            {t("gifts.retryIn", { time: formatWaitingTime(wait) })}
          </p>
        ) : null}
        <div className="my-gifts-page__confirmActions">
          <button type="button" className="my-gifts-page__action action--pink" onClick={onClose}>
            {t("common.close")}
          </button>
          {jobs.some(canRetryGiftJob) ? (
            <button
              type="button"
              className="my-gifts-page__action action--yellow my-gifts-page__sendBtn"
              onClick={onRetry}
              disabled={wait > 0}
            >
              {t("common.retry")}
            </button>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
