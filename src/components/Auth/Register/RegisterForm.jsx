import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useAuthStore } from '../../../zustand/useAuthStore';
import { resolvedApiBaseUrl } from '../../../services/api';
import { useForceDarkTheme } from '../../../hooks/useForceDarkTheme';
import {
  validateRegister,
  translateRegisterValidation,
  isEmptyErrors,
  PASSWORD_REGEX,
} from '../../../utils/validationRegister';
import { getApiErrorCode, getApiErrorMessage } from '../../../utils/getApiErrorMessage';
import { normalizePersonName } from '../../../utils/personName';
import LanguageSwitcher from '../../LanguageSwitcher/LanguageSwitcher';
import BrandLogo from '../../BrandLogo/BrandLogo';
import { fieldErrorProps, useFormErrors } from '../../../hooks/useFormErrors';
import FormErrorsAlert from '../FormErrorsAlert';
import './RegisterForm.scss';

/** The server no longer lets this visitor register: the page shows the pre-launch screen instead of the form. */
const REFUSED_CODES = new Set(['REGISTRATION_CLOSED', 'INVITATION_REQUIRED', 'INVITATION_INVALID']);

/** `invitation`: `{ email, name, token }` of a checked personal invitation (REGISTRATION_MODE=INVITE_ONLY). */
export default function RegisterForm({
  invitation,
  onRegistrationRefused,
  onBack,
  onGoLogin,
  onSuccess,
}) {
  useForceDarkTheme();
  const { t, i18n } = useTranslation();
  const register = useAuthStore((s) => s.register);

  const [form, setForm] = useState({
    firstName: invitation?.name || '',
    email: invitation?.email || '',
    password: '',
    confirmPassword: '',
    acceptPolicy: false,
    ageConfirmed: false,
  });

  const [touched, setTouched] = useState({
    firstName: false,
    email: false,
    password: false,
    confirmPassword: false,
    acceptPolicy: false,
    ageConfirmed: false,
  });

  const [focused, setFocused] = useState({
    firstName: false,
    email: false,
    password: false,
    confirmPassword: false,
  });

  const [submitError, setSubmitError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { formRef, report, reportErrors } = useFormErrors();

  const errorCodes = useMemo(() => validateRegister(form), [form]);
  const errors = useMemo(() => translateRegisterValidation(errorCodes, t), [errorCodes, t]);

  const password = form.password;
  const confirmPassword = form.confirmPassword;

  const passwordRequirements = [
    {
      key: 'minLength',
      valid: password.length >= 8,
    },

    {
      key: 'uppercase',
      valid: /[A-Z]/.test(password),
    },
    {
      key: 'lowercase',
      valid: /[a-z]/.test(password),
    },
    {
      key: 'number',
      valid: /\d/.test(password),
    },
    {
      key: 'maxLength',
      valid: password.length <= 64,
    },
  ];

  const isPasswordValid =
    password.length >= 8 && password.length <= 64 && PASSWORD_REGEX.test(password);

  const passwordStatus = !password ? '' : isPasswordValid ? 'is-valid' : 'is-error';

  const confirmPasswordStatus = !confirmPassword
    ? ''
    : confirmPassword === password
      ? 'is-valid'
      : 'is-error';

  const handleGoogle = () => {
    if (!form.acceptPolicy) {
      setTouched((prev) => ({ ...prev, acceptPolicy: true }));
      setSubmitError(t('auth.validation.acceptPolicy'));
      formRef.current?.elements.acceptPolicy.focus();
      return;
    }
    window.location.href = `${resolvedApiBaseUrl}/auth/google`;
  };

  const onChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    setSubmitError('');
  };

  const onFocus = (e) => {
    const name = e.target.name;
    setFocused((prev) => ({ ...prev, [name]: true }));
  };

  const onBlur = (e) => {
    const name = e.target.name;
    setFocused((prev) => ({ ...prev, [name]: false }));
    setTouched((prev) => ({ ...prev, [name]: true }));
  };

  const fieldError = (key) => (touched[key] ? errors[key] : '');
  const isFieldError = (key) => Boolean(fieldError(key));
  const shouldShowHint = (key) =>
    Boolean(focused[key]) || Boolean(touched[key]) || String(form[key] ?? '').length > 0;

  const showRequirements = shouldShowHint('password') && passwordStatus !== 'is-valid';

  const onSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');

    setTouched({
      firstName: true,
      email: true,
      password: true,
      confirmPassword: true,
      acceptPolicy: true,
      ageConfirmed: true,
    });

    const currentErrors = translateRegisterValidation(validateRegister(form), t);
    if (!isEmptyErrors(validateRegister(form))) {
      const checkboxErrors = [currentErrors.acceptPolicy, currentErrors.ageConfirmed].filter(Boolean);
      setSubmitError(checkboxErrors.join('. ') || t('auth.register.errors.checkForm'));
      // The message above already says the errors of the two checkboxes.
      reportErrors({ ...currentErrors, acceptPolicy: '', ageConfirmed: '' });
      return;
    }

    const payload = {
      firstName: normalizePersonName(form.firstName),
      email: form.email.trim(),
      password: form.password,
      confirmPassword: form.confirmPassword,
      acceptedTerms: true,
      ageConfirmed: true,
      language: (i18n.language || 'en').split('-')[0].toLowerCase(),
      ...(invitation ? { invitationToken: invitation.token } : {}),
    };

    setIsSubmitting(true);

    try {
      const res = await register(payload);

      if (!res?.ok) {
        const msg = getApiErrorMessage(res?.error) || t('auth.register.errors.registerFailed');
        toast.error(msg);
        if (REFUSED_CODES.has(getApiErrorCode(res?.error))) {
          onRegistrationRefused?.();
          return;
        }
        setSubmitError(msg);
        return;
      }

      toast.success(t('auth.register.toastSuccess'));
      onSuccess?.(payload.email);
    } catch (err) {
      const msg = getApiErrorMessage(err) || t('auth.register.errors.registerFailed');
      toast.error(msg);
      setSubmitError(msg || t('auth.common.somethingWentWrong'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // const passwordHint = `*${t('auth.validation.passwordHint')}`;

  return (
    <section className="auth auth--register">
      <div className="auth__langSwitchWrap">
        <LanguageSwitcher />
      </div>
      <button type="button" className="back-arrow" onClick={onBack} aria-label={t('common.back')}>
        <img src="/icon1/Vector.png" alt="" aria-hidden="true" className="back-arrow__icon" />
      </button>

      <div className="auth__logoCard" aria-hidden="true">
        <BrandLogo className="auth__logoImg" decorative />
      </div>

      <h1 className="auth__title">{t('auth.register.title')}</h1>

      {invitation ? <p className="auth__invitation">{t('prelaunch.invitation.formNote')}</p> : null}

      <form ref={formRef} className="auth__form" onSubmit={onSubmit} noValidate>
        <FormErrorsAlert report={report} />
        <div className={`authField ${isFieldError('firstName') ? 'is-error' : ''}`}>
          <div className="authField__control">
            <span className="authField__iconLeft" aria-hidden="true">
              <img className="authField__iconImg" src="/icon1/name.png" alt="" aria-hidden="true" />
            </span>

            <input
              className="authField__input"
              type="text"
              name="firstName"
              placeholder={t('auth.register.firstNamePlaceholder')}
              aria-label={t('auth.register.firstNamePlaceholder')}
              aria-invalid={isFieldError('firstName') || undefined}
              aria-describedby={shouldShowHint('firstName') ? 'register-name-hint' : undefined}
              value={form.firstName}
              onChange={onChange}
              onFocus={onFocus}
              onBlur={onBlur}
              autoComplete="name"
              required
            />
          </div>

          {shouldShowHint('firstName') && (
            <p id="register-name-hint" className="authField__hint">
              {fieldError('firstName') || t('auth.register.firstNameHint')}
            </p>
          )}
        </div>

        <div className={`authField ${isFieldError('email') ? 'is-error' : ''}`}>
          <div className="authField__control">
            <span className="authField__iconLeft" aria-hidden="true">
              <img
                className="authField__iconImg"
                src="/icon1/emeil.png"
                alt=""
                aria-hidden="true"
              />
            </span>

            <input
              className="authField__input"
              type="email"
              name="email"
              placeholder={t('auth.register.emailPlaceholder')}
              aria-label={t('auth.register.emailPlaceholder')}
              aria-invalid={isFieldError('email') || undefined}
              aria-describedby={shouldShowHint('email') ? 'register-email-hint' : undefined}
              value={form.email}
              onChange={onChange}
              onFocus={onFocus}
              onBlur={onBlur}
              autoComplete="email"
              readOnly={Boolean(invitation)}
              required
            />
          </div>

          {shouldShowHint('email') && (
            <p id="register-email-hint" className="authField__hint">
              {fieldError('email') || t('auth.register.emailHint')}
            </p>
          )}
        </div>

        <div
          className={`authField ${passwordStatus ? `authField--password-${passwordStatus}` : isFieldError('password') ? 'is-error' : ''}`}
        >
          {passwordStatus && (
            <p className={`authField__status ${passwordStatus}`}>
              {passwordStatus === 'is-valid' && <span className="authField__statusIcon">✓</span>}

              {t(
                passwordStatus === 'is-valid'
                  ? 'auth.validation.passwordValid'
                  : 'auth.validation.passwordInvalid'
              )}
            </p>
          )}
          <div className="authField__control">
            <span className="authField__iconLeft" aria-hidden="true">
              <img
                className="authField__iconImg"
                src="/icon1/password.svg"
                alt=""
                aria-hidden="true"
              />
            </span>

            <input
              className="authField__input"
              type={showPassword ? 'text' : 'password'}
              name="password"
              placeholder={t('auth.register.passwordPlaceholder')}
              aria-label={t('auth.register.passwordPlaceholder')}
              aria-invalid={isFieldError('password') || undefined}
              aria-describedby={showRequirements ? 'register-password-rules' : undefined}
              value={form.password}
              onChange={onChange}
              onFocus={onFocus}
              onBlur={onBlur}
              autoComplete="new-password"
              required
            />

            <button
              type="button"
              className="authField__iconRight"
              aria-label={
                showPassword ? t('auth.common.hidePassword') : t('auth.common.showPassword')
              }
              onClick={() => setShowPassword((v) => !v)}
            >
              <img
                src={showPassword ? '/icon1/oko-off.svg' : '/icon1/oko.svg'}
                alt=""
                aria-hidden="true"
                className="authField__iconImg"
              />
            </button>
          </div>

          {showRequirements && (
            <ul id="register-password-rules" className="passwordRequirements">
              {passwordRequirements.map(({ key, valid }) => (
                <li
                  key={key}
                  className={`passwordRequirements__item ${valid ? 'is-valid' : 'is-error'}`}
                >
                  {t(`auth.validation.passwordRequirements.${key}`)}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div
          className={`authField ${
            confirmPasswordStatus
              ? `authField--confirm-${confirmPasswordStatus}`
              : isFieldError('confirmPassword')
                ? 'is-error'
                : ''
          }`}
        >
          {confirmPasswordStatus && (
            <p id="register-confirm-error" className={`authField__status ${confirmPasswordStatus}`}>
              {confirmPasswordStatus === 'is-valid' && (
                <span className="authField__statusIcon">✓</span>
              )}

              {t(
                confirmPasswordStatus === 'is-valid'
                  ? 'auth.validation.confirmMatch'
                  : 'auth.validation.confirmMismatch'
              )}
            </p>
          )}
          <div className="authField__control">
            <span className="authField__iconLeft" aria-hidden="true">
              <img
                className="authField__iconImg"
                src="/icon1/password.svg"
                alt=""
                aria-hidden="true"
              />
            </span>

            <input
              className="authField__input"
              type={showConfirmPassword ? 'text' : 'password'}
              name="confirmPassword"
              placeholder={t('auth.register.confirmPasswordPlaceholder')}
              aria-label={t('auth.register.confirmPasswordPlaceholder')}
              {...fieldErrorProps('register-confirm-error', fieldError('confirmPassword'))}
              value={form.confirmPassword}
              onChange={onChange}
              onFocus={onFocus}
              onBlur={onBlur}
              autoComplete="new-password"
              required
            />

            <button
              type="button"
              className="authField__iconRight"
              aria-label={
                showConfirmPassword ? t('auth.common.hidePassword') : t('auth.common.showPassword')
              }
              onClick={() => setShowConfirmPassword((v) => !v)}
            >
              <img
                src={showConfirmPassword ? '/icon1/oko-off.svg' : '/icon1/oko.svg'}
                alt=""
                aria-hidden="true"
                className="authField__iconImg"
              />
            </button>
          </div>
          {/* A wrong repeat has its message above the field; an empty one had none. */}
          {!confirmPassword && isFieldError('confirmPassword') && (
            <p id="register-confirm-error" className="authField__hint">
              {fieldError('confirmPassword')}
            </p>
          )}
          {/* {confirmPasswordStatus === 'is-valid' && (
            <p className="authField__status is-valid">
              <span className="authField__statusIcon">✓</span>
              {t('auth.validation.confirmMatch')}
            </p>
          )} */}
          {/* {shouldShowHint('confirmPassword') && (
            <p className="authField__hint">
              {fieldError('confirmPassword') || t('auth.register.confirmPasswordHint')}
            </p>
          )} */}
        </div>

        <div
          className={`authPolicy ${touched.acceptPolicy && errors.acceptPolicy ? 'is-error' : ''}`}
        >
          <input
            className="authPolicy__checkbox"
            type="checkbox"
            name="acceptPolicy"
            checked={form.acceptPolicy}
            aria-labelledby="register-policy"
            aria-invalid={isFieldError('acceptPolicy') || undefined}
            aria-describedby={submitError ? 'register-submit-error' : undefined}
            onChange={onChange}
            onBlur={onBlur}
          />
          <p id="register-policy" className="authPolicy__text">
            {t('auth.register.policyPrefix')}{' '}
            <Link className="authPolicy__link" to="/legal/privacy">
              {t('auth.register.policyPrivacyLink')}
            </Link>{' '}
            {t('auth.register.policyAnd')}{' '}
            <Link className="authPolicy__link" to="/legal/terms">
              {t('auth.register.policyTermsLink')}
            </Link>
            .
          </p>
        </div>

        <label className={`authPolicy ${isFieldError('ageConfirmed') ? 'is-error' : ''}`}>
          <input
            className="authPolicy__checkbox"
            type="checkbox"
            name="ageConfirmed"
            checked={form.ageConfirmed}
            aria-required="true"
            aria-invalid={isFieldError('ageConfirmed') || undefined}
            aria-describedby={submitError ? 'register-submit-error' : undefined}
            onChange={onChange}
            onBlur={onBlur}
          />
          <span className="authPolicy__text">{t('profile.completeForm.ageConfirm')}</span>
        </label>

        {submitError && (
          <div id="register-submit-error" className="auth__error" role="alert">
            {submitError}
          </div>
        )}

        <div className="authActions">
          <button
            className="btn-gradient btn-gradient--auth-primary"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? t('auth.register.submitting') : t('auth.register.submit')}
          </button>

          <button
            type="button"
            className="btn-gradient btn-gradient--auth-google"
            onClick={handleGoogle}
            aria-label={t('auth.common.googleAlt')}
          >
            <img
              src="/icon1/google.png"
              alt=""
              className="google-auth-btn__icon"
              aria-hidden="true"
            />
          </button>
        </div>

        <button
          type="button"
          className="btn-gradient btn-gradient--auth-bottom"
          onClick={onGoLogin}
        >
          {t('auth.register.hasAccount')}
        </button>
      </form>
    </section>
  );
}
