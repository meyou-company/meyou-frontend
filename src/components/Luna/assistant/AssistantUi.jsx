import { useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  LuCircleDashed, LuClapperboard, LuFileText, LuInfo, LuRefreshCw, LuShieldCheck, LuTriangleAlert, LuUser, LuUsers,
} from "react-icons/lu";
import { LUNA_PERIODS, describeFact, known } from "../../../utils/lunaAssistant";
import { assistantErrorText, periodName } from "./assistantText";

const SCOPE_ICONS = {
  PROFILE: LuUser,
  POSTS: LuFileText,
  STORIES: LuCircleDashed,
  VIDEOS: LuClapperboard,
  AUDIENCE: LuUsers,
  RESTRICTED_CONTENT: LuShieldCheck,
};

export function ScopeIcon({ scope, size = 18 }) {
  const Icon = SCOPE_ICONS[scope] ?? LuInfo;
  return <Icon size={size} aria-hidden="true" className="lunaAs__scopeIcon" />;
}

export function Note({ tone = "info", children }) {
  const Icon = tone === "warn" ? LuTriangleAlert : LuInfo;
  return (
    <div className={`lunaAs__note lunaAs__note--${tone}`}>
      <Icon size={16} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

/** `area`: texts of one part of the assistant come before the common ones. */
export function ErrorNote({ error, onRetry, area }) {
  const { t, i18n } = useTranslation();
  if (!error) return null;
  return (
    <div role="alert">
      <Note tone="warn">
        <p>{assistantErrorText(t, i18n.language, error, area)}</p>
        {onRetry ? (
          <button type="button" className="lunaAs__btn lunaAs__btn--small" onClick={onRetry}>
            <LuRefreshCw size={14} aria-hidden="true" />
            {t("luna.retry")}
          </button>
        ) : null}
      </Note>
    </div>
  );
}

export function Skeleton({ cards = 3 }) {
  const { t } = useTranslation();
  return (
    <div className="lunaAs__grid" role="status">
      <span className="lunaAs__srOnly">{t("common.loading")}</span>
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className="lunaAs__card lunaAs__skeleton" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      ))}
    </div>
  );
}

export function PeriodPicker({ value, onChange, disabled }) {
  const { t, i18n } = useTranslation();
  return (
    <div className="lunaAs__segments" role="group" aria-label={t("lunaAssistant.period")}>
      {LUNA_PERIODS.map((code) => (
        <button
          key={code}
          type="button"
          aria-pressed={value === code}
          disabled={disabled}
          onClick={() => onChange(code)}
        >
          {periodName(i18n.language, code)}
        </button>
      ))}
    </div>
  );
}

/** The real numbers of the server behind a text of the AI. */
export function Facts({ facts, showCategory = true }) {
  const { t, i18n } = useTranslation();
  const shown = facts.map((fact) => describeFact(fact, t, i18n.language)).filter(Boolean);
  if (!shown.length) return null;
  return (
    <ul className="lunaAs__facts" aria-label={t("lunaAssistant.report.basis")}>
      {shown.map((fact) => (
        <li key={fact.key}>
          <span>{showCategory && fact.category ? `${fact.category} · ${fact.label}` : fact.label}</span>
          <strong>{fact.text}</strong>
        </li>
      ))}
    </ul>
  );
}

export function ScopeChips({ scopes, restrictedContent }) {
  const { t } = useTranslation();
  const all = restrictedContent ? [...scopes, "RESTRICTED_CONTENT"] : scopes;
  return (
    <ul className="lunaAs__chips">
      {all.map((scope) => {
        const name = known(t, `lunaAssistant.scopes.${scope}`);
        return name ? (
          <li key={scope}>
            <ScopeIcon scope={scope} size={14} />
            {name}
          </li>
        ) : null;
      })}
    </ul>
  );
}

export function Switch({ checked, onChange, disabled, label, describedBy }) {
  return (
    <button
      type="button"
      role="switch"
      className="lunaAs__switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <i aria-hidden="true" />
    </button>
  );
}

/**
 * Dialog inside the panel. `.lunaConfirm` is what the panel looks for to keep Tab inside. Escape closes only the dialog:
 * the listener of the widget, which would close the whole panel, does not get the event.
 */
export function Dialog({ title, onClose, busy, alert, children, actions }) {
  const id = useId();
  const cardRef = useRef(null);
  const closeRef = useRef(null);
  closeRef.current = busy ? null : onClose;

  useEffect(() => {
    const before = document.activeElement;
    cardRef.current?.focus({ preventScroll: true });
    const onKey = (event) => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      closeRef.current?.();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div className="lunaConfirm lunaAs__overlay" role="presentation" onClick={busy ? undefined : onClose}>
      <div
        ref={cardRef}
        className="lunaConfirm__card lunaAs__dialog"
        role={alert ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={alert ? `${id}-body` : undefined}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <h3 id={`${id}-title`} className="lunaConfirm__title">
          {title}
        </h3>
        <div id={`${id}-body`} className="lunaAs__dialogBody">
          {children}
        </div>
        <div className="lunaAs__dialogActions">{actions}</div>
      </div>
    </div>
  );
}
