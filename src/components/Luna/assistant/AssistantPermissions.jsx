import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLunaAssistantStore } from "../../../zustand/useLunaAssistantStore";
import {
  LUNA_CONTENT_SCOPES, LUNA_RESTRICTED, LUNA_SCOPES, formatDate, withdrawalKind,
} from "../../../utils/lunaAssistant";
import { AiProcessing, NeverAccessed, ScopeRow, WithdrawDialog } from "./AssistantConsent";
import { Dialog, ErrorNote } from "./AssistantUi";

export default function AssistantPermissions() {
  const { t, i18n } = useTranslation();
  const assistant = useLunaAssistantStore((s) => s.assistant);
  const mutating = useLunaAssistantStore((s) => s.mutating);
  const actionError = useLunaAssistantStore((s) => s.actionError);
  const allow = useLunaAssistantStore((s) => s.allow);
  const withdraw = useLunaAssistantStore((s) => s.withdraw);
  const clearActionError = useLunaAssistantStore((s) => s.clearActionError);
  /** { scope, on }; scope null means everything. */
  const [asked, setAsked] = useState(null);
  const { consent } = assistant;
  const hasContent = consent.scopes.some((scope) => LUNA_CONTENT_SCOPES.includes(scope));

  const ask = (scope, on) => {
    clearActionError();
    setAsked({ scope, on });
  };
  const close = () => setAsked(null);

  return (
    <div className="lunaAs__stack">
      <h2 tabIndex={-1}>{t("lunaAssistant.permissions.title")}</h2>
      <p className="lunaAs__muted">
        {t("lunaAssistant.permissions.since", { date: formatDate(i18n.language, consent.grantedAt) })}
      </p>
      <ErrorNote error={actionError} />
      <section className="lunaAs__card">
        <ul className="lunaAs__scopes">
          {LUNA_SCOPES.map((scope) => (
            <ScopeRow
              key={scope}
              scope={scope}
              checked={consent.scopes.includes(scope)}
              disabled={mutating}
              onChange={(on) => ask(scope, on)}
            />
          ))}
          <ScopeRow
            scope={LUNA_RESTRICTED}
            checked={Boolean(consent.restrictedContent)}
            disabled={mutating || !hasContent}
            onChange={(on) => ask(LUNA_RESTRICTED, on)}
            note={t(hasContent ? "lunaAssistant.consent.onlyMe" : "lunaAssistant.consent.restrictedNeeds")}
          />
        </ul>
      </section>
      <section className="lunaAs__card">
        <h3>{t("lunaAssistant.permissions.offTitle")}</h3>
        <p>{t("lunaAssistant.permissions.offBody")}</p>
        <button
          type="button"
          className="lunaAs__btn lunaAs__btn--danger"
          disabled={mutating}
          onClick={() => ask(null, false)}
        >
          {t("lunaAssistant.permissions.withdrawAll")}
        </button>
      </section>
      <NeverAccessed codes={assistant.catalog?.neverAccessed} />
      <AiProcessing />
      {asked && !asked.on ? (
        <WithdrawDialog
          kind={asked.scope ? withdrawalKind(consent, asked.scope) : "all"}
          scope={asked.scope}
          busy={mutating}
          onClose={close}
          onConfirm={async () => {
            await withdraw(asked.scope);
            close();
          }}
        />
      ) : null}
      {asked?.on ? (
        <Dialog
          busy={mutating}
          onClose={close}
          title={t("lunaAssistant.permissions.allowTitle", { name: t(`lunaAssistant.scopes.${asked.scope}`) })}
          actions={
            <>
              <button type="button" className="lunaAs__btn" onClick={close} disabled={mutating}>
                {t("luna.cancel")}
              </button>
              <button
                type="button"
                className="lunaAs__btn lunaAs__btn--primary"
                disabled={mutating}
                onClick={async () => {
                  await allow(asked.scope);
                  close();
                }}
              >
                {t(mutating ? "luna.confirming" : "lunaAssistant.permissions.allow")}
              </button>
            </>
          }
        >
          <p>{t(`lunaAssistant.consent.data.${asked.scope}`)}</p>
          <p>{t("lunaAssistant.consent.aiBody")}</p>
        </Dialog>
      ) : null}
    </div>
  );
}
