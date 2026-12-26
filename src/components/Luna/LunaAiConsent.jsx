import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { LuExternalLink } from "react-icons/lu";
import { useLunaStore } from "../../zustand/useLunaStore";
import { LUNA_AI_CONSENT_TEXT_VERSION } from "../../utils/lunaAiConsent";
import { LUNA_CONSENT_LEGAL_REVIEW_PENDING } from "../../utils/lunaAssistant";
import { lunaAvatarSrc } from "../../utils/lunaAssets";
import { getApiErrorMessage } from "../../utils/getApiErrorMessage";
import { Note } from "./assistant/AssistantUi";
import "./LunaAiConsent.scss";

/** In a new tab: the text that is being read stays where it is. */
export function PrivacyPolicyLink() {
  const { t } = useTranslation();
  return (
    <a className="lunaConsent__policy" href="/legal/privacy" target="_blank" rel="noopener">
      {t("luna.aiConsent.policy")}
      <LuExternalLink size={14} aria-hidden="true" />
    </a>
  );
}

/** What the user agrees to. The same text in the chat and in the privacy settings. */
export function LunaAiConsentText() {
  const { t } = useTranslation();
  const c = (key, options) => t(`luna.aiConsent.${key}`, options);
  return (
    <div className="lunaConsent__text">
      <p>{c("lead")}</p>
      <section>
        <h3>{c("sentTitle")}</h3>
        <ul>
          <li>{c("sentMessages")}</li>
          <li>{c("sentPhotos")}</li>
          <li>{c("sentVoice")}</li>
          <li>{c("sentLanguage")}</li>
        </ul>
        <p>{c("notAdded")}</p>
      </section>
      <section>
        <h3>{c("whyTitle")}</h3>
        <p>{c("why")}</p>
      </section>
      <section>
        <h3>{c("keepsTitle")}</h3>
        <p>{c("keeps")}</p>
        <PrivacyPolicyLink />
      </section>
      <section>
        <h3>{c("withdrawTitle")}</h3>
        <p>{c("withdraw", { place: t("settings.privacy.title") })}</p>
        <p>{c("stays")}</p>
        <p>{c("record")}</p>
        <p>{c("separate")}</p>
      </section>
    </div>
  );
}

/** Text, notes and the two buttons. `buttonClass` gives the look of the place it is shown in. */
export function LunaAiConsentForm({ onDecline, onAccepted, buttonClass }) {
  const { t } = useTranslation();
  const consent = useLunaStore((s) => s.aiConsent);
  const busy = useLunaStore((s) => s.consentBusy);
  const error = useLunaStore((s) => s.consentError);
  // The server asks for a consent to a text this version of the app does not have.
  const textMissing = consent?.textVersion !== LUNA_AI_CONSENT_TEXT_VERSION;
  const accept = async () => {
    if (await useLunaStore.getState().grantAiConsent()) onAccepted?.();
  };
  return (
    <>
      {LUNA_CONSENT_LEGAL_REVIEW_PENDING && import.meta.env.DEV ? (
        <Note tone="warn">{t("lunaAssistant.consent.draft")}</Note>
      ) : null}
      {consent?.status === "OUTDATED" ? <Note tone="warn">{t("luna.aiConsent.outdated")}</Note> : null}
      {textMissing ? (
        <Note tone="warn">
          <p>{t("lunaAssistant.consent.reload")}</p>
          <button type="button" className={buttonClass()} onClick={() => window.location.reload()}>
            {t("lunaAssistant.consent.reloadAction")}
          </button>
        </Note>
      ) : (
        <LunaAiConsentText />
      )}
      <div className="lunaConsent__foot">
        {error ? (
          <p className="lunaConsent__error" role="alert">
            {getApiErrorMessage(error, "luna.error")}
          </p>
        ) : null}
        <div className="lunaConsent__actions">
          {textMissing ? null : (
            <button type="button" className={buttonClass("primary")} disabled={busy} onClick={() => void accept()}>
              {t(busy ? "luna.confirming" : "luna.aiConsent.accept")}
            </button>
          )}
          <button type="button" className={buttonClass()} disabled={busy} onClick={onDecline}>
            {t("luna.aiConsent.decline")}
          </button>
        </div>
      </div>
    </>
  );
}

const panelButton = (kind) => `lunaAs__btn${kind ? ` lunaAs__btn--${kind}` : ""}`;

/** Shown instead of the chat until the user decides. Nothing is chosen in advance. */
export default function LunaAiConsent({ appearance, onDecline, onAccepted }) {
  const { t } = useTranslation();
  const headingRef = useRef(null);
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="lunaAs">
      <div className="lunaAs__scroll lunaConsent">
        <img className="lunaConsent__avatar" src={lunaAvatarSrc(appearance)} alt="" width="72" height="72" />
        <h2 ref={headingRef} tabIndex={-1}>
          {t("luna.aiConsent.title")}
        </h2>
        <LunaAiConsentForm onDecline={onDecline} onAccepted={onAccepted} buttonClass={panelButton} />
      </div>
    </div>
  );
}

/** In place of the message field: the history can be read without a consent, writing needs one. */
export function LunaAiConsentBar({ onRead }) {
  const { t } = useTranslation();
  return (
    <div className="lunaConsentBar">
      <p>{t("luna.aiConsent.bar")}</p>
      <button type="button" onClick={onRead}>
        {t("luna.aiConsent.barAction")}
      </button>
    </div>
  );
}
