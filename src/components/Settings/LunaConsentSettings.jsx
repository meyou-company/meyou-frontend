import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { getLocaleDirection } from '../../i18n/config';
import { useAuthStore } from '../../zustand/useAuthStore';
import { useLunaAssistantStore } from '../../zustand/useLunaAssistantStore';
import { LUNA_RESTRICTED, formatDate, withdrawalKind } from '../../utils/lunaAssistant';
import { assistantErrorText } from '../Luna/assistant/assistantText';
import './AccountLifecycleModal.scss';
import './LunaConsentSettings.scss';

const givenScopes = (consent) =>
  consent ? [...consent.scopes, ...(consent.restrictedContent ? [LUNA_RESTRICTED] : [])] : [];

/** Says what is deleted before it is deleted. The same texts as in the assistant itself. */
function WithdrawModal({ kind, scope, busy, onClose, onConfirm }) {
  const { t } = useTranslation();
  const id = useId();
  const cardRef = useRef(null);
  const closeRef = useRef(null);
  closeRef.current = busy ? null : onClose;

  useEffect(() => {
    const before = document.activeElement;
    const card = cardRef.current;
    card?.focus({ preventScroll: true });
    const onKey = (event) => {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        closeRef.current?.();
        return;
      }
      if (event.key !== 'Tab') return;
      const buttons = [...card.querySelectorAll('button:not(:disabled)')];
      const at = buttons.indexOf(document.activeElement);
      const next = buttons[at + (event.shiftKey ? -1 : 1)];
      event.preventDefault();
      (next ?? buttons.at(event.shiftKey ? -1 : 0) ?? card).focus();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  const name = scope ? t(`lunaAssistant.scopes.${scope}`) : '';
  return (
    <div className="accountLifecycleModalOverlay" role="presentation" onClick={busy ? undefined : onClose}>
      <div
        ref={cardRef}
        className="accountLifecycleModal lunaConsentSettings__modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-body`}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id={`${id}-title`} className="accountLifecycleModal__title">
          {t(`lunaAssistant.withdraw.${kind}Title`, { name })}
        </h2>
        <ul id={`${id}-body`} className="accountLifecycleModal__list">
          <li>{t(`lunaAssistant.withdraw.${kind}Deleted`)}</li>
          <li>{t('lunaAssistant.withdraw.chatStays')}</li>
          <li>{t('lunaAssistant.withdraw.provider')}</li>
        </ul>
        <div className="accountLifecycleModal__actions">
          <button
            type="button"
            className="accountLifecycleModal__btn accountLifecycleModal__btn--cancel"
            onClick={onClose}
            disabled={busy}
          >
            {t('luna.cancel')}
          </button>
          <button
            type="button"
            className="accountLifecycleModal__btn lunaConsentSettings__confirm"
            onClick={onConfirm}
            disabled={busy}
          >
            {t(busy ? 'luna.confirming' : 'lunaAssistant.withdraw.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Permissions of the Luna personal assistant: see and withdraw. Works also while the assistant is switched off on the
 * server, when the assistant itself is hidden. Giving a permission stays in the assistant, next to the full text.
 */
function ConsentCard() {
  const { t, i18n } = useTranslation();
  const assistant = useLunaAssistantStore((s) => s.assistant);
  const loading = useLunaAssistantStore((s) => s.loading);
  const error = useLunaAssistantStore((s) => s.error);
  const mutating = useLunaAssistantStore((s) => s.mutating);
  const actionError = useLunaAssistantStore((s) => s.actionError);
  /** { scope }; scope null means everything. */
  const [asked, setAsked] = useState(null);
  /** Something was withdrawn here: say that nothing is left instead of just disappearing. */
  const [withdrawn, setWithdrawn] = useState(false);
  const headingRef = useRef(null);

  useEffect(() => {
    useLunaAssistantStore.getState().clearActionError();
    void useLunaAssistantStore.getState().load();
  }, []);

  const consent = assistant?.consent ?? null;
  const given = givenScopes(consent);

  const ask = (scope) => {
    useLunaAssistantStore.getState().clearActionError();
    setAsked({ scope });
  };

  const confirm = async () => {
    const { scope } = asked;
    const store = useLunaAssistantStore;
    const ok = await store.getState().withdraw(scope);
    // The answer may have got lost: the store has read the permissions again.
    const { assistant: now } = store.getState();
    const left = givenScopes(now?.consent);
    const gone = now && (scope ? !left.includes(scope) : !left.length);
    setAsked(null);
    if (!ok && !gone) return;
    store.getState().clearActionError();
    setWithdrawn(true);
    toast.success(t('lunaAssistant.settings.withdrawn'));
    // The pressed button is gone.
    requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }));
  };

  // Nothing was ever allowed and there is no assistant: nothing to show here.
  if (assistant && !assistant.available && !given.length && !withdrawn) return null;
  if (!assistant && !error) return null;

  return (
    <section
      className="settings-card lunaConsentSettings"
      dir={getLocaleDirection(i18n.language)}
      aria-labelledby="luna-consent-title"
    >
      <div className="lunaConsentSettings__head">
        <h2 id="luna-consent-title" ref={headingRef} tabIndex={-1}>
          {t('lunaAssistant.settings.title')}
        </h2>
        {assistant ? (
          <p>{t(given.length ? 'lunaAssistant.settings.lead' : 'lunaAssistant.settings.none')}</p>
        ) : null}
        {given.length && !assistant.available ? (
          <p className="lunaConsentSettings__note">{t('lunaAssistant.settings.off')}</p>
        ) : null}
        {given.length && consent.grantedAt ? (
          <p>{t('lunaAssistant.permissions.since', { date: formatDate(i18n.language, consent.grantedAt) })}</p>
        ) : null}
        {actionError || (error && !assistant) ? (
          <p className="settings-form__error" role="alert">
            {assistantErrorText(t, i18n.language, actionError ?? error)}
          </p>
        ) : null}
        {!assistant ? (
          <button
            type="button"
            className="lunaConsentSettings__btn"
            disabled={loading}
            onClick={() => void useLunaAssistantStore.getState().load()}
          >
            {t('luna.retry')}
          </button>
        ) : null}
      </div>
      {given.length ? (
        <>
          <ul className="lunaConsentSettings__list">
            {given.map((scope) => (
              <li key={scope} className="settings-toggle">
                <div className="settings-toggle__meta">
                  <span className="settings-card__label">{t(`lunaAssistant.scopes.${scope}`)}</span>
                  <span className="settings-card__desc">{t(`lunaAssistant.consent.data.${scope}`)}</span>
                </div>
                <button
                  type="button"
                  className="lunaConsentSettings__btn"
                  aria-label={`${t('lunaAssistant.withdraw.confirm')}: ${t(`lunaAssistant.scopes.${scope}`)}`}
                  disabled={mutating}
                  onClick={() => ask(scope)}
                >
                  {t('lunaAssistant.withdraw.confirm')}
                </button>
              </li>
            ))}
          </ul>
          <div className="lunaConsentSettings__all">
            <p>{t('lunaAssistant.permissions.offBody')}</p>
            <button
              type="button"
              className="lunaConsentSettings__btn lunaConsentSettings__btn--danger"
              disabled={mutating}
              onClick={() => ask(null)}
            >
              {t('lunaAssistant.permissions.withdrawAll')}
            </button>
          </div>
        </>
      ) : null}
      {asked ? (
        <WithdrawModal
          kind={asked.scope ? withdrawalKind(consent, asked.scope) : 'all'}
          scope={asked.scope}
          busy={mutating}
          onClose={() => setAsked(null)}
          onConfirm={() => void confirm()}
        />
      ) : null}
    </section>
  );
}

/** Another account starts from nothing: the store drops its data, the key drops an open dialog. */
export default function LunaConsentSettings() {
  const userId = useAuthStore((s) => s.user?.id);
  return userId ? <ConsentCard key={userId} /> : null;
}
