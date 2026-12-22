import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import AuthLoadingScreen from "../../../components/Auth/AuthLoadingScreen";
import ResetLinkNotice from "../../../components/Auth/ResetNewPassword/ResetLinkNotice";
import ResetNewPasswordForm from "../../../components/Auth/ResetNewPassword/ResetNewPasswordForm";
import { passwordApi } from "../../../services/passwordApi";
import { getApiErrorCode } from "../../../utils/getApiErrorMessage";

const LINK_INVALID = "RESET_LINK_INVALID";
const tokenFrom = (hash) => new URLSearchParams(hash.replace(/^#/, "")).get("token") || "";
const isPhone = () => /android|iphone|ipad|ipod/i.test(navigator.userAgent);

/**
 * Link from the password-reset letter: `/auth/reset/link#token=…`. The token leaves the address bar at once and stays
 * only in the memory of this page. Opening the page changes nothing on the server: only a saved password uses it up.
 */
export default function ResetLinkPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { hash, pathname } = useLocation();
  const [token, setToken] = useState(() => tokenFrom(hash));
  /** checking | ready | invalid | failed */
  const [status, setStatus] = useState(token ? "checking" : "invalid");

  const check = useCallback(async (value, isCurrent = () => true) => {
    setStatus("checking");
    try {
      await passwordApi.checkResetLink(value);
      if (isCurrent()) setStatus("ready");
    } catch (e) {
      if (isCurrent()) setStatus(getApiErrorCode(e) === LINK_INVALID ? "invalid" : "failed");
    }
  }, []);

  // Also when another link is opened in the same tab.
  useEffect(() => {
    const next = tokenFrom(hash);
    if (next) setToken(next);
    if (hash) navigate(pathname, { replace: true });
  }, [hash, navigate, pathname]);

  useEffect(() => {
    if (!token) return undefined;
    let current = true;
    check(token, () => current);
    return () => {
      current = false;
    };
  }, [check, token]);

  const toLogin = () => navigate("/auth/login", { replace: true });

  if (status === "checking") return <AuthLoadingScreen />;
  if (status === "invalid") {
    return (
      <ResetLinkNotice
        title={t("auth.resetLink.invalidTitle")}
        text={t("auth.resetLink.invalidText")}
        action={t("auth.resetLink.requestNew")}
        onAction={() => navigate("/auth/forgot-password", { replace: true })}
        onBack={toLogin}
      />
    );
  }
  if (status === "failed") {
    return (
      <ResetLinkNotice
        title={t("auth.resetPassword.title")}
        text={t("auth.resetLink.checkFailed")}
        action={t("auth.resetLink.retry")}
        onAction={() => check(token)}
        onBack={toLogin}
      />
    );
  }
  return (
    <ResetNewPasswordForm
      token={token}
      // Without the app the address does nothing: the form below stays and works.
      appHref={isPhone() ? `lunmeyo://auth/reset/link#token=${encodeURIComponent(token)}` : null}
      onBack={toLogin}
      onInvalidLink={() => setStatus("invalid")}
      onSuccess={() =>
        navigate("/auth/login", { replace: true, state: { redirectTo: "/profile" } })
      }
    />
  );
}
