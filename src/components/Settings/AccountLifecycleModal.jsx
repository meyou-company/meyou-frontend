import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import MfaCodeField from '../Auth/MfaCodeField';
import { accountLifecycleApi, ACCOUNT_OPERATIONS } from '../../services/accountLifecycleApi';
import {
  getApiErrorCode,
  getApiErrorMessage,
  getRetryAfterSeconds,
} from '../../utils/getApiErrorMessage';
import './AccountLifecycleModal.scss';

const PREFIX = 'settings.security.accountManagement';
const EMAIL_CODE_LENGTH = 6;
const TOTP_LENGTH = 6;
const BACKUP_MIN_LENGTH = 6;
const EMAIL_CODE_RESEND_COOLDOWN_SEC = 60;

const KNOWN_REQUIREMENTS = new Set(['password', 'emailCode', 'mfaCode']);

/** `details.required` of `401 REAUTH_REQUIRED`, or null for any other answer. */
function readRequirements(error) {
  if (getApiErrorCode(error) !== 'REAUTH_REQUIRED') return null;
  const required = error?.response?.data?.details?.required;
  if (!Array.isArray(required)) return null;
  const known = required.filter((r) => KNOWN_REQUIREMENTS.has(r));
  return known.length ? known : null;
}

/**
 * Confirmation of a lifecycle action of the signed-in owner (deactivate / request deletion):
 * 1. explanation of the consequences;
 * 2. identity confirmation exactly as the server asks for it (`401 REAUTH_REQUIRED` → `details.required`):
 *    password or email code, plus TOTP / backup code when 2FA is on.
 * Success is reported only from a 2xx answer of the action itself; every refusal (including a disabled feature)
 * stays in the dialog as an error.
 */
export default function AccountLifecycleModal({ operation, isOpen, onClose, onCompleted }) {
  const { t } = useTranslation();
  const titleId = useId();
  const descId = useId();
  const passwordId = useId();

  const isDeletion = operation === ACCOUNT_OPERATIONS.REQUEST_DELETION;
  const opKey = isDeletion ? 'deletion' : 'deactivate';

  /** explain | identity */
  const [step, setStep] = useState('explain');
  const [required, setRequired] = useState([]);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailCode, setEmailCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [mfaMethod, setMfaMethod] = useState('totp');
  const [mfaCode, setMfaCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  // Fresh state every time the dialog opens (nothing typed survives a close).
  useEffect(() => {
    if (isOpen) return;
    setStep('explain');
    setRequired([]);
    setPassword('');
    setShowPassword(false);
    setEmailCode('');
    setCodeSent(false);
    setCooldown(0);
    setMfaMethod('totp');
    setMfaCode('');
    setBusy(false);
    setError('');
    inFlight.current = false;
  }, [isOpen]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const close = useCallback(() => {
    if (!inFlight.current) onClose?.();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (ev) => {
      if (ev.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, close]);

  /** One request at a time; returns the action's result or throws. */
  const guarded = async (fn) => {
    if (inFlight.current) return undefined;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      return await fn();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const describeError = (err) => {
    const code = getApiErrorCode(err);
    if (code === 'INVALID_CREDENTIALS') return t(`${PREFIX}.errors.wrongPassword`);
    if (code === 'MFA_INVALID_CODE') return t(`${PREFIX}.errors.wrongMfaCode`);
    return getApiErrorMessage(err, `${PREFIX}.errors.generic`);
  };

  const handleActionError = (err) => {
    const nextRequired = readRequirements(err);
    if (nextRequired) {
      // What the server needs (also when 2FA was switched on meanwhile).
      setRequired(nextRequired);
      if (step === 'identity') setError(t(`${PREFIX}.identity.fillAll`));
      setStep('identity');
      return;
    }
    const code = getApiErrorCode(err);
    if (code === 'MFA_INVALID_CODE') setMfaCode('');
    if (code === 'INVALID_VERIFICATION_CODE' || code === 'VERIFICATION_CODE_EXPIRED') setEmailCode('');
    setError(describeError(err));
  };

  const runAction = (input) =>
    guarded(async () => {
      let result;
      try {
        result = await accountLifecycleApi.run(operation, input);
      } catch (err) {
        handleActionError(err);
        return;
      }
      onCompleted?.(operation, result ?? {});
    });

  /** Step 1 → 2: an empty request tells which confirmation this account needs (nothing is consumed). */
  const onContinue = () => runAction({});

  const onSendCode = () =>
    guarded(async () => {
      try {
        await accountLifecycleApi.sendReauthCode(operation);
        setCodeSent(true);
        setEmailCode('');
        setCooldown(EMAIL_CODE_RESEND_COOLDOWN_SEC);
      } catch (err) {
        if (getApiErrorCode(err) === 'VERIFICATION_RESEND_COOLDOWN') {
          setCodeSent(true);
          setCooldown(getRetryAfterSeconds(err) ?? EMAIL_CODE_RESEND_COOLDOWN_SEC);
        }
        setError(describeError(err));
      }
    });

  const needsPassword = required.includes('password');
  const needsEmailCode = required.includes('emailCode');
  const needsMfa = required.includes('mfaCode');

  const onSubmit = (ev) => {
    ev.preventDefault();
    const code = emailCode.replace(/\s+/g, '');
    const second = mfaCode.replace(/\s+/g, '');
    const missing =
      (needsPassword && !password) ||
      (needsEmailCode && code.length !== EMAIL_CODE_LENGTH) ||
      (needsMfa &&
        (mfaMethod === 'totp' ? second.length !== TOTP_LENGTH : second.length < BACKUP_MIN_LENGTH));
    if (missing) {
      setError(t(`${PREFIX}.identity.fillAll`));
      return;
    }
    runAction({
      password: needsPassword ? password : undefined,
      emailCode: needsEmailCode ? code : undefined,
      mfaCode: needsMfa ? second : undefined,
      mfaMethod: needsMfa ? mfaMethod : undefined,
    });
  };

  if (!isOpen) return null;

  const errorNode = error ? (
    <p className="accountLifecycleModal__error" role="alert">
      {error}
    </p>
  ) : null;

  const dangerClass = isDeletion
    ? 'accountLifecycleModal__btn accountLifecycleModal__btn--danger'
    : 'accountLifecycleModal__btn accountLifecycleModal__btn--primary';

  const renderExplain = () => (
    <>
      <p id={descId} className="accountLifecycleModal__lead">
        {t(`${PREFIX}.${opKey}.modalLead`)}
      </p>
      <ul className="accountLifecycleModal__list">
        {(isDeletion
          ? ['pointHidden', 'pointGrace', 'pointCancel', 'pointFinal']
          : ['pointHidden', 'pointSessions', 'pointRestore']
        ).map((key) => (
          <li key={key}>{t(`${PREFIX}.${opKey}.${key}`)}</li>
        ))}
      </ul>
      {errorNode}
      <div className="accountLifecycleModal__actions">
        <button
          type="button"
          className="accountLifecycleModal__btn accountLifecycleModal__btn--cancel"
          onClick={close}
          disabled={busy}
        >
          {t(`${PREFIX}.cancel`)}
        </button>
        <button type="button" className={dangerClass} onClick={onContinue} disabled={busy}>
          {busy ? t(`${PREFIX}.checking`) : t(`${PREFIX}.continue`)}
        </button>
      </div>
    </>
  );

  const renderIdentity = () => (
    <form className="accountLifecycleModal__form" onSubmit={onSubmit} noValidate>
      <p id={descId} className="accountLifecycleModal__lead">
        {t(`${PREFIX}.identity.lead`)}
      </p>

      {needsPassword ? (
        <div className="accountLifecycleModal__field">
          <label className="accountLifecycleModal__label" htmlFor={passwordId}>
            {t(`${PREFIX}.identity.passwordLabel`)}
          </label>
          <div className="accountLifecycleModal__passwordWrap">
            <input
              id={passwordId}
              type={showPassword ? 'text' : 'password'}
              className="accountLifecycleModal__input accountLifecycleModal__input--password"
              value={password}
              onChange={(ev) => {
                setPassword(ev.target.value);
                setError('');
              }}
              autoComplete="current-password"
              disabled={busy}
              autoFocus
            />
            <button
              type="button"
              className={`accountLifecycleModal__eye${showPassword ? ' is-visible' : ''}`}
              aria-label={showPassword ? t('auth.common.hidePassword') : t('auth.common.showPassword')}
              aria-pressed={showPassword}
              aria-controls={passwordId}
              onClick={() => setShowPassword((v) => !v)}
              disabled={busy}
            >
              <span className="accountLifecycleModal__eyeIcon" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      {needsEmailCode ? (
        <div className="accountLifecycleModal__field">
          <p className="accountLifecycleModal__hint">{t(`${PREFIX}.identity.emailCodeLead`)}</p>
          {codeSent ? (
            <>
              <MfaCodeField
                label={t(`${PREFIX}.identity.emailCodeLabel`)}
                value={emailCode}
                onChange={(v) => {
                  setEmailCode(v);
                  setError('');
                }}
                mode="totp"
                variant="cells"
                disabled={busy}
              />
              <p className="accountLifecycleModal__hint">{t(`${PREFIX}.identity.codeSent`)}</p>
            </>
          ) : null}
          <button
            type="button"
            className="accountLifecycleModal__link"
            onClick={onSendCode}
            disabled={busy || cooldown > 0}
          >
            {cooldown > 0
              ? t(`${PREFIX}.identity.resendIn`, { seconds: cooldown })
              : t(codeSent ? `${PREFIX}.identity.resendCode` : `${PREFIX}.identity.sendCode`)}
          </button>
        </div>
      ) : null}

      {needsMfa ? (
        <div className="accountLifecycleModal__field">
          <p className="accountLifecycleModal__hint">{t(`${PREFIX}.identity.mfaLead`)}</p>
          <div className="accountLifecycleModal__segmented" role="group" aria-label={t(`${PREFIX}.identity.mfaLead`)}>
            {['totp', 'backup'].map((method) => (
              <button
                key={method}
                type="button"
                className={`accountLifecycleModal__segment${mfaMethod === method ? ' is-active' : ''}`}
                aria-pressed={mfaMethod === method}
                onClick={() => {
                  setMfaMethod(method);
                  setMfaCode('');
                  setError('');
                }}
                disabled={busy}
              >
                {t(method === 'totp' ? `${PREFIX}.identity.mfaMethodTotp` : `${PREFIX}.identity.mfaMethodBackup`)}
              </button>
            ))}
          </div>
          <MfaCodeField
            label={t(mfaMethod === 'totp' ? `${PREFIX}.identity.mfaCodeLabel` : `${PREFIX}.identity.backupCodeLabel`)}
            value={mfaCode}
            onChange={(v) => {
              setMfaCode(v);
              setError('');
            }}
            mode={mfaMethod === 'totp' ? 'totp' : 'backup'}
            variant={mfaMethod === 'totp' ? 'cells' : 'single'}
            disabled={busy}
          />
        </div>
      ) : null}

      {errorNode}
      <div className="accountLifecycleModal__actions">
        <button
          type="button"
          className="accountLifecycleModal__btn accountLifecycleModal__btn--cancel"
          onClick={close}
          disabled={busy}
        >
          {t(`${PREFIX}.cancel`)}
        </button>
        <button type="submit" className={dangerClass} disabled={busy}>
          {busy ? t(`${PREFIX}.${opKey}.submitting`) : t(`${PREFIX}.${opKey}.submit`)}
        </button>
      </div>
    </form>
  );

  return (
    <div className="accountLifecycleModalOverlay" role="presentation" onClick={close}>
      <div
        className="accountLifecycleModal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        onClick={(ev) => ev.stopPropagation()}
      >
        <h2 id={titleId} className="accountLifecycleModal__title">
          {t(`${PREFIX}.${opKey}.modalTitle`)}
        </h2>
        {step === 'explain' ? renderExplain() : renderIdentity()}
      </div>
    </div>
  );
}
