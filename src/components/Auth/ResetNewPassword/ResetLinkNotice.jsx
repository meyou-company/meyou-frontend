import { useTranslation } from "react-i18next";
import { useForceDarkTheme } from "../../../hooks/useForceDarkTheme";
import BrandLogo from "../../BrandLogo/BrandLogo";
import "../Login/LoginForm.scss";
import "./ResetNewPasswordForm.scss";

/** The link from the letter can't be used (or could not be checked), with the way out. */
export default function ResetLinkNotice({ title, text, action, onAction, onBack }) {
  useForceDarkTheme();
  const { t } = useTranslation();
  return (
    <section className="auth auth--login">
      <button type="button" className="back-arrow" onClick={onBack} aria-label={t("common.back")}>
        <img src="/icon1/Vector.png" alt="" aria-hidden="true" className="back-arrow__icon" />
      </button>
      <div className="auth__logoCard" aria-hidden="true">
        <BrandLogo className="auth__logoImg" decorative />
      </div>
      <h1 className="auth__title">{title}</h1>
      <p className="resetNew__text" role="alert">{text}</p>
      <button type="button" className="btn-gradient btn-gradient--auth-single" onClick={onAction}>
        {action}
      </button>
    </section>
  );
}
