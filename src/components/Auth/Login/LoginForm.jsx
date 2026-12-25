import { useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useAuthStore } from "../../../zustand/useAuthStore";
import { resolvedApiBaseUrl } from "../../../services/api";
import { useForceDarkTheme } from "../../../hooks/useForceDarkTheme";
import { getApiErrorCode, getApiErrorMessage } from "../../../utils/getApiErrorMessage";
import {
  PUBLIC_GUIDELINES_PATH,
  PUBLIC_SUPPORT_PATH,
  supportMailtoHref,
} from "../../../constants/supportContact";
import BrandLogo from "../../BrandLogo/BrandLogo";
import { fieldErrorProps, useFormErrors } from "../../../hooks/useFormErrors";
import FormErrorsAlert from "../FormErrorsAlert";
import { EMAIL_REGEX } from "../../../utils/validationRegister";
import { REACTIVATION_ROUTE } from "../../../utils/reactivationSession";
import "./LoginForm.scss";

/** Account state refusals: explain them instead of "invalid credentials" (the password was right). */
const ACCOUNT_STATE_CODES = new Set(["ACCOUNT_DELETED", "ACCOUNT_SUSPENDED"]);

/** `?oauth_error=` of a Google sign-up while registration is not open to everybody. */
const SIGN_UP_REFUSALS = {
  registration_closed: "REGISTRATION_CLOSED",
  invitation_required: "INVITATION_REQUIRED",
};

function getLoginErrorMessage(error, t) {
  const status = error?.response?.status || error?.status;
  const code = getApiErrorCode(error);

  if (ACCOUNT_STATE_CODES.has(code)) {
    return getApiErrorMessage(error) || t("auth.login.errors.loginFailed");
  }

  if (status === 401 || code === "UNAUTHORIZED") {
    return t("errors.INVALID_CREDENTIALS", {
      defaultValue: t("auth.login.errors.loginFailed"),
    });
  }

  return getApiErrorMessage(error) || t("auth.login.errors.loginFailed");
}

export default function LoginForm({ onBack, onForgot, onSuccess }) {
  useForceDarkTheme();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const login = useAuthStore((s) => s.login);

  // Google sign-in refused for an account state (code only, from GoogleOAuthSuccess).
  const oauthErrorCode = ACCOUNT_STATE_CODES.has(location.state?.authErrorCode)
    ? location.state.authErrorCode
    : "";

  const signUpRefusal =
    SIGN_UP_REFUSALS[new URLSearchParams(location.search).get("oauth_error")] || "";

  const [form, setForm] = useState({ email: "", password: "" });
  const [touched, setTouched] = useState({ email: false, password: false });
  const [submitError, setSubmitError] = useState(() =>
    oauthErrorCode || signUpRefusal ? t(`errors.${oauthErrorCode || signUpRefusal}`) : "",
  );
  const [offerEarlyAccess, setOfferEarlyAccess] = useState(Boolean(signUpRefusal));
  const [suspendedNotice, setSuspendedNotice] = useState(
    oauthErrorCode === "ACCOUNT_SUSPENDED",
  );

  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { formRef, report, reportErrors } = useFormErrors();

  const errors = useMemo(() => {
    const e = {};
    const email = form.email.trim();
    if (!email) e.email = t("auth.login.errors.emailRequired");
    else if (!EMAIL_REGEX.test(email)) e.email = t("auth.login.errors.emailInvalid");
    if (!form.password) e.password = t("auth.login.errors.passwordRequired");
    return e;
  }, [form, t]);

  const fieldError = (key) => (touched[key] ? errors[key] : "");
  const isFieldError = (key) => Boolean(fieldError(key));

  const onChange = (e) => {
    const { name, value } = e.target;
    setForm((p) => ({ ...p, [name]: value }));
    setSubmitError("");
    setSuspendedNotice(false);
    setOfferEarlyAccess(false);
  };

  const onBlur = (e) => setTouched((p) => ({ ...p, [e.target.name]: true }));

  const handleGoogle = () => {
    window.location.href = `${resolvedApiBaseUrl}/auth/google`;
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setSubmitError("");
    setSuspendedNotice(false);
    setOfferEarlyAccess(false);

    setTouched({ email: true, password: true });
    if (errors.email || errors.password) {
      reportErrors(errors);
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await login({
        email: form.email.trim(),
        password: form.password,
      });

      if (res?.ok && res?.mfaRequired) {
        navigate("/auth/mfa", { replace: true });
        return;
      }

      if (res?.reactivationRequired) {
        navigate(REACTIVATION_ROUTE, { replace: true });
        return;
      }

      if (res?.ok) {
        toast.success(t("auth.login.toastSuccess"));
        onSuccess?.();
      } else {
        const msg = getLoginErrorMessage(res?.error, t);
        setSubmitError(msg);
        setSuspendedNotice(getApiErrorCode(res?.error) === "ACCOUNT_SUSPENDED");
      }
    } catch (err) {
      const msg = getApiErrorMessage(err, "auth.login.errors.loginFailed");
      setSubmitError(msg || t("auth.common.somethingWentWrong"));
      setSuspendedNotice(getApiErrorCode(err) === "ACCOUNT_SUSPENDED");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="auth auth--login">
      <button type="button" className="back-arrow" onClick={onBack} aria-label={t("common.back")}>
        <img src="/icon1/Vector.png" alt="" aria-hidden="true" className="back-arrow__icon" />
      </button>

      <div className="auth__logoCard" aria-hidden="true">
        <BrandLogo className="auth__logoImg" decorative />
      </div>

      <h1 className="auth__title auth__title--login">{t("auth.login.title")}</h1>

      <form ref={formRef} className="auth__form" onSubmit={onSubmit} noValidate>
        <FormErrorsAlert report={report} />
        <div className={`authField ${isFieldError("email") ? "is-error" : ""}`}>
          <div className="authField__control">
            <span className="authField__iconLeft" aria-hidden="true">
              <img className="authField__iconImg" src="/icon1/emeil.png" alt="" aria-hidden="true" />
            </span>

            <input
              className="authField__input"
              type="email"
              name="email"
              placeholder={t("auth.login.emailPlaceholder")}
              aria-label={t("auth.login.emailPlaceholder")}
              {...fieldErrorProps("login-email-error", fieldError("email"))}
              value={form.email}
              onChange={onChange}
              onBlur={onBlur}
              autoComplete="email"
              required
            />
          </div>

          {touched.email && <p id="login-email-error" className="authField__hint">{fieldError("email")}</p>}
        </div>

        <div className={`authField ${isFieldError("password") ? "is-error" : ""}`}>
          <div className="authField__control">
            <span className="authField__iconLeft" aria-hidden="true">
              <img className="authField__iconImg" src="/icon1/password.svg" alt="" aria-hidden="true" />
            </span>

            <input
              className="authField__input"
              type={showPassword ? "text" : "password"}
              name="password"
              placeholder={t("auth.login.passwordPlaceholder")}
              aria-label={t("auth.login.passwordPlaceholder")}
              {...fieldErrorProps("login-password-error", fieldError("password"))}
              value={form.password}
              onChange={onChange}
              onBlur={onBlur}
              autoComplete="current-password"
              required
            />

            <button
              type="button"
              className="authField__iconRight"
              aria-label={showPassword ? t("auth.common.hidePassword") : t("auth.common.showPassword")}
              onClick={() => setShowPassword((v) => !v)}
            >
              <img
                src={showPassword ? "/icon1/oko-off.svg" : "/icon1/oko.svg"}
                alt=""
                aria-hidden="true"
                className="authField__iconImg"
              />
            </button>
          </div>

          {touched.password && <p id="login-password-error" className="authField__hint">{fieldError("password")}</p>}
        </div>

        <button type="button" className="authForgot" onClick={onForgot}>
          {t("auth.login.forgotPassword")}
        </button>

        {submitError ? (
          <div className="auth__error" role="alert">
            <p>{submitError}</p>
            {offerEarlyAccess ? (
              <p className="auth__errorLinks">
                <Link className="auth__earlyAccess" to="/auth/register">
                  {t("prelaunch.requestAccess")}
                </Link>
              </p>
            ) : null}
            {suspendedNotice ? (
              <p className="auth__errorLinks">
                <Link to={PUBLIC_GUIDELINES_PATH}>
                  {t("errors.ACCOUNT_SUSPENDED_GUIDELINES")}
                </Link>
                {" · "}
                <Link to={PUBLIC_SUPPORT_PATH}>
                  {t("errors.ACCOUNT_SUSPENDED_SUPPORT_PAGE")}
                </Link>
                {supportMailtoHref(t("errors.ACCOUNT_SUSPENDED_MAIL_SUBJECT")) ? (
                  <>
                    {" · "}
                    <a href={supportMailtoHref(t("errors.ACCOUNT_SUSPENDED_MAIL_SUBJECT"))}>
                      {t("errors.ACCOUNT_SUSPENDED_SUPPORT")}
                    </a>
                  </>
                ) : null}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="authActions">
          <button className="btn-gradient btn-gradient--auth-primary" type="submit" disabled={isSubmitting}>
            {isSubmitting ? t("auth.login.submitting") : t("auth.login.submit")}
          </button>
          <button
            type="button"
            className="btn-gradient btn-gradient--auth-google"
            onClick={handleGoogle}
            aria-label={t("auth.common.googleAlt")}
          >
            <img src="/icon1/google.png" alt="" className="google-auth-btn__icon" aria-hidden="true" />
          </button>
        </div>
      </form>
    </section>
  );
}
