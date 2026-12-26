import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import './AccountLifecycleModal.scss';
import './LunaConsentSettings.scss';

/** Says what a withdrawal does before it is done. */
export default function WithdrawModal({ title, items, confirmLabel, busy, onClose, onConfirm }) {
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
          {title}
        </h2>
        <ul id={`${id}-body`} className="accountLifecycleModal__list">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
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
            {busy ? t('luna.confirming') : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
