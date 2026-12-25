import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useAuthStore } from "../../../zustand/useAuthStore";
import { useForceDarkTheme } from "../../../hooks/useForceDarkTheme";
import { useResendCooldown } from "../../../hooks/useResendCooldown";
import { codeCells, enterDigits, RESEND_COOLDOWN_SECONDS } from "../../../constants/verificationCode";
import { getApiErrorMessage, getRetryAfterSeconds } from "../../../utils/getApiErrorMessage";
import { isIcloudMailbox } from "../../../utils/icloudEmail";
import BrandLogo from "../../BrandLogo/BrandLogo";
import "../VerifyResetCodeForm/VerifyResetCodeForm.scss";

const emptyCode = (cells) => Array(cells).fill("");

export default function VerifyResetCodeForm({ onBack, onSuccess, email, codeLength, linkIncluded = false }) {
  useForceDarkTheme();
  const { t } = useTranslation();
  const verifyResetCode = useAuthStore((s) => s.verifyResetCode);
  const forgotPassword = useAuthStore((s) => s.forgotPassword);
  const { secondsLeft, isCoolingDown, start, tryStartRequest, endRequest } =
    useResendCooldown();

  const [code, setCode] = useState(() => emptyCode(codeCells(codeLength)));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [hasLink, setHasLink] = useState(linkIncluded);

  const cells = code.length;
  /** Other number of cells (a new letter): digits already typed stay. */
  const setCells = (next) =>
    setCode((prev) => emptyCode(next).map((_, i) => prev[i] ?? ""));

  const inputsRef = useRef([]);

  const isComplete = useMemo(() => code.every((c) => c.trim() !== ""), [code]);
  const codeValue = useMemo(() => code.join(""), [code]);
  const showIcloudHint = isIcloudMailbox(email);

  const focusIndex = (idx) => {
    const el = inputsRef.current?.[idx];
    if (el) el.focus();
  };

  const handleChange = (idx, e) => {
    setSubmitError("");
    const { next, focus } = enterDigits(code, idx, e.target.value);
    setCode(next);
    if (focus !== idx) focusIndex(focus);
  };

  const handleKeyDown = (idx, e) => {
    if (e.key === "Backspace") {
      if (code[idx]) {
        setCode((prev) => {
          const next = [...prev];
          next[idx] = "";
          return next;
        });
      } else if (idx > 0) {
        focusIndex(idx - 1);
        setCode((prev) => {
          const next = [...prev];
          next[idx - 1] = "";
          return next;
        });
      }
    }
    if (e.key === "ArrowLeft" && idx > 0) focusIndex(idx - 1);
    if (e.key === "ArrowRight" && idx < cells - 1) focusIndex(idx + 1);
  };

  const handlePaste = (e) => {
    e.preventDefault();
    setSubmitError("");

    const pasted = (e.clipboardData.getData("text") || "")
      .replace(/\D/g, "")
      .slice(0, cells);

    if (!pasted) return;

    const arr = emptyCode(cells);
    for (let i = 0; i < pasted.length; i++) arr[i] = pasted[i];

    setCode(arr);
    focusIndex(Math.min(pasted.length, cells - 1));
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setSubmitError("");

    if (!isComplete) {
      setSubmitError(t("auth.verifyResetCode.errors.incomplete"));
      return;
    }

    if (!email) {
      setSubmitError(t("auth.verifyResetCode.errors.noEmail"));
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await verifyResetCode({ email, code: codeValue });

      if (!res?.ok) {
        const msg = getApiErrorMessage(res?.error) || t("auth.verifyResetCode.errors.verifyFailed");
        toast.error(msg);
        setSubmitError(msg);
        return;
      }

      toast.success(t("auth.verifyResetCode.toastVerified"));
      onSuccess?.(codeValue);
    } catch (err) {
      const msg = getApiErrorMessage(err) || t("auth.verifyResetCode.errors.verifyFailed");
      toast.error(msg);
      setSubmitError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const resend = async () => {
    if (!tryStartRequest()) return;

    setSubmitError("");
    setCode(emptyCode(cells));
    focusIndex(0);

    if (!email) {
      endRequest();
      setSubmitError(t("auth.verifyResetCode.errors.noEmail"));
      return;
    }

    try {
      setIsResending(true);
      const res = await forgotPassword(email);

      if (res && !res?.ok) {
        const wait = getRetryAfterSeconds(res?.error);
        if (wait) start(Math.min(wait, RESEND_COOLDOWN_SECONDS));
        const msg = getApiErrorMessage(res?.error) || t("auth.verifyResetCode.errors.resendFailed");
        toast.error(msg);
        setSubmitError(msg);
      } else if (res?.ok) {
        setCells(codeCells(res.codeLength));
        setHasLink(Boolean(res.linkIncluded));
        start(RESEND_COOLDOWN_SECONDS);
        toast.success(t("auth.verifyResetCode.toastResent"));
      }
    } catch (e) {
      const wait = getRetryAfterSeconds(e);
      if (wait) start(Math.min(wait, RESEND_COOLDOWN_SECONDS));
      const msg = getApiErrorMessage(e) || t("auth.verifyResetCode.errors.resendFailed");
      toast.error(msg);
      setSubmitError(msg);
    } finally {
      setIsResending(false);
      endRequest();
    }
  };

  return (
    <section className="verify auth">
      <button type="button" className="back-arrow" onClick={onBack} aria-label={t("common.back")}>
        <img src="/icon1/Vector.png" alt="" aria-hidden="true" className="back-arrow__icon" />
      </button>

      <div className="verify__logoCard" aria-hidden="true">
        <BrandLogo className="verify__logoImg" decorative />
      </div>

      <h1 className="verify__title">{t("auth.verifyResetCode.title")}</h1>
      <p className="verify__subtitle">
        {t("auth.verifyResetCode.subtitle")}
        {hasLink && ` ${t("auth.resetLink.hint")}`}
      </p>
      {showIcloudHint && (
        <p className="verify__icloudHint">{t("auth.icloudDeliveryHint")}</p>
      )}

      <form className="verify__form" onSubmit={onSubmit} noValidate>
        <div
          className={`verifyCode${cells === 6 ? " verifyCode--six" : ""}`}
          dir="ltr"
          role="group"
          aria-describedby={submitError ? "verify-code-error" : undefined}
          onPaste={handlePaste}
        >
          {code.map((val, idx) => (
            <input
              key={idx}
              ref={(el) => (inputsRef.current[idx] = el)}
              className="verifyCode__box"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              value={val}
              onChange={(e) => handleChange(idx, e)}
              onKeyDown={(e) => handleKeyDown(idx, e)}
              aria-label={t("auth.verify.digitAria", { n: idx + 1 })}
              aria-invalid={submitError ? true : undefined}
            />
          ))}
        </div>

        {submitError && (
          <div id="verify-code-error" className="verify__error" role="alert">
            {submitError}
          </div>
        )}

        <button
          className="btn-gradient verify__btnMain"
          type="submit"
          disabled={isSubmitting || !isComplete}
        >
          {isSubmitting ? t("auth.verifyResetCode.submitting") : t("auth.verifyResetCode.submit")}
        </button>

        <button
          type="button"
          className="btn-gradient verify__btnResend"
          onClick={resend}
          disabled={isResending || isCoolingDown}
        >
          {isResending
            ? t("auth.verifyResetCode.resending")
            : isCoolingDown
              ? t("auth.verify.resendIn", { seconds: secondsLeft })
              : t("auth.verifyResetCode.resend")}
        </button>

        <input type="hidden" name="code" value={codeValue} readOnly />
      </form>
    </section>
  );
}
