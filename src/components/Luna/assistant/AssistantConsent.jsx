import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuArrowLeft, LuBan, LuCalendarDays, LuCheck, LuLightbulb, LuPenLine } from "react-icons/lu";
import { useLunaAssistantStore } from "../../../zustand/useLunaAssistantStore";
import {
  LUNA_CONSENT_LEGAL_REVIEW_PENDING, LUNA_CONSENT_TEXT_VERSION, LUNA_CONTENT_SCOPES, LUNA_RESTRICTED, LUNA_SCOPES,
  formatCount, known,
} from "../../../utils/lunaAssistant";
import { lunaAvatarSrc } from "../../../utils/lunaAssets";
import { PrivacyPolicyLink } from "../LunaAiConsent";
import { Dialog, ErrorNote, Note, ScopeIcon, Switch } from "./AssistantUi";

/** What Luna can never read. A list without switches: the limit is in the server, nobody can open it. */
export function NeverAccessed({ codes }) {
  const { t } = useTranslation();
  const names = (codes ?? []).map((code) => [code, known(t, `lunaAssistant.never.${code}`)]).filter(([, name]) => name);
  return (
    <section className="lunaAs__card">
      <h3>{t("lunaAssistant.consent.neverTitle")}</h3>
      <p>{t("lunaAssistant.consent.neverBody")}</p>
      <ul className="lunaAs__never">
        {names.map(([code, name]) => (
          <li key={code}>
            <LuBan size={15} aria-hidden="true" />
            {name}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AiProcessing() {
  const { t } = useTranslation();
  return (
    <section className="lunaAs__card">
      <h3>{t("lunaAssistant.consent.aiTitle")}</h3>
      <p>{t("lunaAssistant.consent.aiBody")}</p>
      <p>{t("lunaAssistant.consent.aiNotAnonymous")}</p>
      <p>{t("lunaAssistant.consent.aiMedia")}</p>
      <PrivacyPolicyLink />
    </section>
  );
}

export function ScopeRow({ scope, checked, onChange, disabled, note }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <li className="lunaAs__scope">
      <ScopeIcon scope={scope} size={20} />
      <div id={id}>
        <strong>{t(`lunaAssistant.scopes.${scope}`)}</strong>
        <p>{t(`lunaAssistant.consent.data.${scope}`)}</p>
        {note ? <p className="lunaAs__muted">{note}</p> : null}
      </div>
      <Switch
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        label={t(`lunaAssistant.scopes.${scope}`)}
        describedBy={id}
      />
    </li>
  );
}

/** Drafts the user has edited stay after a withdrawal: the way to them without a consent. */
function OwnDraftsLink() {
  const { t, i18n } = useTranslation();
  const count = useLunaAssistantStore((s) => s.assistant?.ownDrafts ?? 0);
  const setView = useLunaAssistantStore((s) => s.setView);
  if (!count) return null;
  return (
    <button type="button" className="lunaAs__btn" onClick={() => setView("drafts")}>
      <LuPenLine size={16} aria-hidden="true" />
      {t("lunaAssistant.creations.draft.ownLink", { drafts: formatCount(i18n.language, count) })}
    </button>
  );
}

function Intro({ appearance, onStart, onLater }) {
  const { t } = useTranslation();
  const creations = useLunaAssistantStore((s) => Boolean(s.assistant?.creationsAvailable));
  return (
    <div className="lunaAs__intro">
      <img src={lunaAvatarSrc(appearance)} alt="" width="104" height="104" />
      <h2 tabIndex={-1}>{t("lunaAssistant.intro.title")}</h2>
      <p>{t("lunaAssistant.intro.lead")}</p>
      <ul className="lunaAs__points">
        {LUNA_SCOPES.map((scope) => (
          <li key={scope}>
            <ScopeIcon scope={scope} size={20} />
            {t(`lunaAssistant.intro.points.${scope}`)}
          </li>
        ))}
        <li>
          <LuLightbulb size={20} aria-hidden="true" className="lunaAs__scopeIcon" />
          {t("lunaAssistant.intro.points.ADVICE")}
        </li>
        {creations ? (
          <>
            <li>
              <LuCalendarDays size={20} aria-hidden="true" className="lunaAs__scopeIcon" />
              {t("lunaAssistant.intro.points.PLAN")}
            </li>
            <li>
              <LuPenLine size={20} aria-hidden="true" className="lunaAs__scopeIcon" />
              {t("lunaAssistant.intro.points.DRAFT")}
            </li>
          </>
        ) : null}
      </ul>
      <Note>{t("lunaAssistant.intro.honest")}</Note>
      <p className="lunaAs__muted">{t("lunaAssistant.intro.off")}</p>
      <OwnDraftsLink />
      <div className="lunaAs__actions">
        <button type="button" className="lunaAs__btn lunaAs__btn--primary" onClick={onStart}>
          {t("lunaAssistant.intro.start")}
        </button>
        <button type="button" className="lunaAs__btn" onClick={onLater}>
          {t("lunaAssistant.intro.later")}
        </button>
      </div>
    </div>
  );
}

/** First start, or the text has changed. Every switch is off until the user turns it on. */
export default function AssistantConsent({ appearance }) {
  const { t } = useTranslation();
  const assistant = useLunaAssistantStore((s) => s.assistant);
  const mutating = useLunaAssistantStore((s) => s.mutating);
  const actionError = useLunaAssistantStore((s) => s.actionError);
  const grant = useLunaAssistantStore((s) => s.grant);
  const withdraw = useLunaAssistantStore((s) => s.withdraw);
  const setMode = useLunaAssistantStore((s) => s.setMode);
  const outdated = assistant.status === "OUTDATED";
  const [choosing, setChoosing] = useState(outdated);
  const [scopes, setScopes] = useState([]);
  const [restricted, setRestricted] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);

  if (!choosing) {
    return <Intro appearance={appearance} onStart={() => setChoosing(true)} onLater={() => setMode("chat")} />;
  }

  const hasContent = scopes.some((scope) => LUNA_CONTENT_SCOPES.includes(scope));
  const toggle = (scope, on) => {
    const next = LUNA_SCOPES.filter((s) => (s === scope ? on : scopes.includes(s)));
    setScopes(next);
    if (!next.some((s) => LUNA_CONTENT_SCOPES.includes(s))) setRestricted(false);
  };
  // The server asks for a consent to a text this version of the app does not have.
  const textMissing = assistant.textVersion !== LUNA_CONSENT_TEXT_VERSION;

  return (
    <div className="lunaAs__stack">
      <div className="lunaAs__viewHead">
        {outdated ? null : (
          <button
            type="button"
            className="lunaAs__back"
            aria-label={t("lunaAssistant.back")}
            onClick={() => setChoosing(false)}
          >
            <LuArrowLeft size={20} aria-hidden="true" />
          </button>
        )}
        <h2 tabIndex={-1}>{t("lunaAssistant.consent.title")}</h2>
      </div>
      {LUNA_CONSENT_LEGAL_REVIEW_PENDING && import.meta.env.DEV ? (
        <Note tone="warn">{t("lunaAssistant.consent.draft")}</Note>
      ) : null}
      {outdated ? <Note tone="warn">{t("lunaAssistant.consent.outdated")}</Note> : null}
      {textMissing ? (
        <Note tone="warn">
          <p>{t("lunaAssistant.consent.reload")}</p>
          <button type="button" className="lunaAs__btn lunaAs__btn--small" onClick={() => window.location.reload()}>
            {t("lunaAssistant.consent.reloadAction")}
          </button>
        </Note>
      ) : (
        <>
          <p>{t("lunaAssistant.consent.lead")}</p>
          <section className="lunaAs__card">
            <div className="lunaAs__cardHead">
              <h3>{t("lunaAssistant.consent.categories")}</h3>
              <button
                type="button"
                className="lunaAs__btn lunaAs__btn--small"
                disabled={mutating || scopes.length === LUNA_SCOPES.length}
                onClick={() => setScopes(LUNA_SCOPES)}
              >
                <LuCheck size={14} aria-hidden="true" />
                {t("lunaAssistant.consent.all")}
              </button>
            </div>
            <ul className="lunaAs__scopes">
              {LUNA_SCOPES.map((scope) => (
                <ScopeRow
                  key={scope}
                  scope={scope}
                  checked={scopes.includes(scope)}
                  disabled={mutating}
                  onChange={(on) => toggle(scope, on)}
                />
              ))}
            </ul>
          </section>
          <section className="lunaAs__card">
            <h3>{t("lunaAssistant.consent.restrictedTitle")}</h3>
            <ul className="lunaAs__scopes">
              <ScopeRow
                scope={LUNA_RESTRICTED}
                checked={restricted}
                disabled={mutating || !hasContent}
                onChange={setRestricted}
                note={t(hasContent ? "lunaAssistant.consent.onlyMe" : "lunaAssistant.consent.restrictedNeeds")}
              />
            </ul>
          </section>
          <NeverAccessed codes={assistant.catalog?.neverAccessed} />
          <AiProcessing />
          <section className="lunaAs__card">
            <h3>{t("lunaAssistant.consent.withdrawTitle")}</h3>
            <p>{t("lunaAssistant.consent.withdrawBody")}</p>
            <p>{t("lunaAssistant.consent.record")}</p>
          </section>
        </>
      )}
      <ErrorNote error={actionError} />
      <div className="lunaAs__actions lunaAs__actions--sticky">
        {textMissing ? null : (
          <button
            type="button"
            className="lunaAs__btn lunaAs__btn--primary"
            disabled={mutating || !scopes.length}
            onClick={() => void grant({ scopes, restrictedContent: restricted })}
          >
            {t(mutating ? "luna.confirming" : scopes.length ? "lunaAssistant.consent.submit" : "lunaAssistant.consent.chooseOne")}
          </button>
        )}
        {outdated ? (
          <button type="button" className="lunaAs__btn" disabled={mutating} onClick={() => setWithdrawing(true)}>
            {t("lunaAssistant.permissions.withdrawAll")}
          </button>
        ) : (
          <button type="button" className="lunaAs__btn" disabled={mutating} onClick={() => setMode("chat")}>
            {t("lunaAssistant.intro.later")}
          </button>
        )}
      </div>
      {withdrawing ? (
        <WithdrawDialog
          kind="all"
          busy={mutating}
          onClose={() => setWithdrawing(false)}
          onConfirm={async () => {
            await withdraw(null);
            setWithdrawing(false);
          }}
        />
      ) : null}
    </div>
  );
}

/** Says what is deleted before it is deleted. `kind`: "scope" | "restricted" | "all". */
export function WithdrawDialog({ kind, scope, busy, onClose, onConfirm }) {
  const { t } = useTranslation();
  const name = scope ? t(`lunaAssistant.scopes.${scope}`) : "";
  return (
    <Dialog
      alert
      busy={busy}
      onClose={onClose}
      title={t(`lunaAssistant.withdraw.${kind}Title`, { name })}
      actions={
        <>
          <button type="button" className="lunaAs__btn" onClick={onClose} disabled={busy}>
            {t("luna.cancel")}
          </button>
          <button type="button" className="lunaAs__btn lunaAs__btn--danger" onClick={onConfirm} disabled={busy}>
            {t(busy ? "luna.confirming" : "lunaAssistant.withdraw.confirm")}
          </button>
        </>
      }
    >
      <ul className="lunaAs__bullets">
        <li>{t(`lunaAssistant.withdraw.${kind}Deleted`)}</li>
        <li>{t("lunaAssistant.withdraw.chatStays")}</li>
        <li>{t("lunaAssistant.withdraw.provider")}</li>
      </ul>
    </Dialog>
  );
}
