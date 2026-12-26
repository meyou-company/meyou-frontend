import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { getLocaleDirection } from '../../i18n/config';
import { useAuthStore } from '../../zustand/useAuthStore';
import { useLunaStore } from '../../zustand/useLunaStore';
import { formatDate } from '../../utils/lunaAssistant';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import { LunaAiConsentForm } from '../Luna/LunaAiConsent';
import WithdrawModal from './WithdrawModal';
import './LunaConsentSettings.scss';

const buttonClass = (kind) => `lunaConsentSettings__btn${kind ? ` lunaConsentSettings__btn--${kind}` : ''}`;

/** Consent to send the Luna chat to the AI provider: see, withdraw, give again. */
function ConsentCard() {
  const { t, i18n } = useTranslation();
  const consent = useLunaStore((s) => s.aiConsent);
  const busy = useLunaStore((s) => s.consentBusy);
  const error = useLunaStore((s) => s.consentError);
  const [asked, setAsked] = useState(false);
  const [reading, setReading] = useState(false);
  const headingRef = useRef(null);
  const load = () => void useLunaStore.getState().loadAiConsent();

  useEffect(load, []);

  // An older server, or one without an AI provider: there is nothing to agree to.
  if (!consent && !error) return null;
  if (consent && !consent.required && consent.status === 'OFF') return null;

  const given = consent && consent.status !== 'OFF';
  // The pressed button is gone.
  const focusHeading = () => requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }));
  const revoke = async () => {
    const done = await useLunaStore.getState().revokeAiConsent();
    setAsked(false);
    if (!done) return;
    toast.success(t('luna.aiConsent.revoked'));
    focusHeading();
  };
  const closeText = () => {
    setReading(false);
    focusHeading();
  };

  return (
    <section
      className="settings-card lunaConsentSettings"
      dir={getLocaleDirection(i18n.language)}
      aria-labelledby="luna-chat-consent-title"
    >
      <div className="lunaConsentSettings__head">
        <h2 id="luna-chat-consent-title" ref={headingRef} tabIndex={-1}>
          {t('luna.aiConsent.settingsTitle')}
        </h2>
        {consent?.status === 'OUTDATED' && !reading ? (
          <p className="lunaConsentSettings__note">{t('luna.aiConsent.outdated')}</p>
        ) : null}
        {consent && consent.status !== 'OUTDATED' ? <p>{t(`luna.aiConsent.${given ? 'on' : 'off'}`)}</p> : null}
        {consent?.status === 'ACTIVE' ? (
          <p>{t('lunaAssistant.permissions.since', { date: formatDate(i18n.language, consent.grantedAt) })}</p>
        ) : null}
        {error && !reading ? (
          <p className="settings-form__error" role="alert">
            {getApiErrorMessage(error, 'luna.error')}
          </p>
        ) : null}
        {reading ? (
          <div className="lunaConsentSettings__full">
            <LunaAiConsentForm buttonClass={buttonClass} onDecline={closeText} onAccepted={closeText} />
          </div>
        ) : (
          <div className="lunaConsentSettings__row">
            {!consent ? (
              <button type="button" className={buttonClass()} onClick={load}>
                {t('luna.retry')}
              </button>
            ) : null}
            {consent && consent.status !== 'ACTIVE' ? (
              <button type="button" className={buttonClass()} onClick={() => setReading(true)}>
                {t('luna.aiConsent.read')}
              </button>
            ) : null}
            {given ? (
              <button type="button" className={buttonClass('danger')} disabled={busy} onClick={() => setAsked(true)}>
                {t('luna.aiConsent.revoke')}
              </button>
            ) : null}
          </div>
        )}
      </div>
      {asked ? (
        <WithdrawModal
          title={t('luna.aiConsent.revokeTitle')}
          items={[t('luna.aiConsent.revokeStops'), t('luna.aiConsent.revokeStays'), t('lunaAssistant.withdraw.provider')]}
          confirmLabel={t('luna.aiConsent.revoke')}
          busy={busy}
          onClose={() => setAsked(false)}
          onConfirm={() => void revoke()}
        />
      ) : null}
    </section>
  );
}

/** Another account starts from nothing: the store drops its data, the key drops an open dialog. */
export default function LunaChatConsentSettings() {
  const userId = useAuthStore((s) => s.user?.id);
  return userId ? <ConsentCard key={userId} /> : null;
}
