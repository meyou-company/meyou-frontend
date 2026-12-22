import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { normalizeLocale } from '../../i18n/config';
import { prelaunchApi } from '../../services/prelaunchApi';
import { getApiErrorCode, getApiErrorMessage } from '../../utils/getApiErrorMessage';
import { normalizePersonName } from '../../utils/personName';
import { EMAIL_REGEX } from '../../utils/validationRegister';

const NAME_MAX = 80;
/** The server refuses forms sent faster than a person can fill them; a password manager can be that fast. */
const MIN_FILL_MS = 1700;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export default function EarlyAccessForm({ onSaved, onRegistrationOpen }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const shownAt = useRef(0);
  const emailRef = useRef(null);
  const [form, setForm] = useState({ name: '', email: '', news: false, website: '' });
  const [emailError, setEmailError] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    shownAt.current = Date.now();
  }, []);

  const change = (key) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((prev) => ({ ...prev, [key]: value }));
    setError('');
    if (key === 'email') setEmailError('');
  };

  const submit = async (e) => {
    e.preventDefault();
    if (sending) return;
    const email = form.email.trim();
    if (!EMAIL_REGEX.test(email)) {
      setEmailError(email ? 'prelaunch.form.emailInvalid' : 'prelaunch.form.emailRequired');
      emailRef.current?.focus();
      return;
    }
    setSending(true);
    setError('');
    try {
      const early = MIN_FILL_MS - (Date.now() - shownAt.current);
      if (early > 0) await wait(early);
      const name = normalizePersonName(form.name);
      const result = await prelaunchApi.requestEarlyAccess({
        email,
        ...(name ? { name } : {}),
        language: normalizeLocale(i18n.resolvedLanguage || i18n.language),
        // The notice under the form was shown; its version is stored on the server.
        privacyAccepted: true,
        marketingConsent: form.news,
        elapsedMs: Date.now() - shownAt.current,
        ...(form.website ? { website: form.website } : {}),
      });
      if (result?.accepted !== true) throw new Error('not saved');
      onSaved(email);
    } catch (err) {
      const code = getApiErrorCode(err);
      if (code === 'EARLY_ACCESS_CLOSED') {
        onRegistrationOpen();
        return;
      }
      setError(
        code && code !== 'VALIDATION_ERROR'
          ? getApiErrorMessage(err, 'prelaunch.form.failed')
          : t('prelaunch.form.failed'),
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <form className="prelaunchForm" onSubmit={submit} noValidate>
      <label className="prelaunchForm__field" htmlFor={`${id}-name`}>
        <span>
          {t('prelaunch.form.name')} <small>{t('prelaunch.form.optional')}</small>
        </span>
        <input
          id={`${id}-name`}
          type="text"
          autoComplete="given-name"
          maxLength={NAME_MAX}
          value={form.name}
          onChange={change('name')}
        />
      </label>

      <label className="prelaunchForm__field" htmlFor={`${id}-email`}>
        <span>{t('prelaunch.form.email')}</span>
        <input
          ref={emailRef}
          id={`${id}-email`}
          type="email"
          inputMode="email"
          autoComplete="email"
          dir="ltr"
          maxLength={254}
          required
          value={form.email}
          onChange={change('email')}
          aria-invalid={Boolean(emailError)}
          aria-describedby={emailError ? `${id}-email-error` : undefined}
        />
      </label>
      {emailError ? (
        <p className="prelaunchForm__error" id={`${id}-email-error`} role="alert">
          {t(emailError)}
        </p>
      ) : null}

      {/* Only programs fill this field. */}
      <div className="prelaunchForm__trap" aria-hidden="true">
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          value={form.website}
          onChange={change('website')}
        />
      </div>

      <label className="prelaunchForm__check">
        <input type="checkbox" checked={form.news} onChange={change('news')} />
        <span>{t('prelaunch.form.news')}</span>
      </label>

      {error ? (
        <p className="prelaunchForm__error" role="alert">
          {error}
        </p>
      ) : null}

      <button type="submit" className="btn-gradient prelaunchForm__submit" disabled={sending}>
        {sending ? t('prelaunch.form.sending') : t('prelaunch.form.submit')}
      </button>

      <p className="prelaunchForm__notice">
        {t('prelaunch.form.notice')}{' '}
        <Link to="/legal/privacy">{t('prelaunch.form.privacyLink')}</Link>
      </p>
      <p className="prelaunchForm__notice">{t('prelaunch.form.noGuarantee')}</p>
    </form>
  );
}
