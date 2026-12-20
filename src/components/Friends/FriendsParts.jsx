import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { LuChevronLeft, LuSearch, LuX } from "react-icons/lu";

/** Back · title · optional action. */
export function FriendsHeader({ title, onBack, children }) {
  const { t } = useTranslation();
  return (
    <header className="friends-content__header">
      <button
        type="button"
        className="friends-content__backBtn"
        onClick={onBack}
        aria-label={t("common.back")}
      >
        <LuChevronLeft aria-hidden="true" />
      </button>
      <h1 className="friends-content__title">{title}</h1>
      {children}
    </header>
  );
}

export function FriendsSearchField({ value, onChange, placeholder }) {
  const { t } = useTranslation();
  const inputRef = useRef(null);
  const clear = () => {
    onChange("");
    inputRef.current?.focus();
  };
  return (
    <div className="friends-content__searchWrap" role="search">
      <LuSearch className="friends-content__searchIcon" aria-hidden="true" />
      <input
        ref={inputRef}
        type="text"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        maxLength={100}
        className="friends-content__search"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) clear();
        }}
        aria-label={t("common.search")}
      />
      {value ? (
        <button
          type="button"
          className="friends-content__searchClear"
          onClick={clear}
          aria-label={t("explore.clearSearch")}
        >
          <LuX aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

/** Empty list, nothing found or a failed load: icon, text and what can be done about it. */
export function FriendsState({ icon, title, text, alert = false, children }) {
  return (
    <div className="friends-content__state" role={alert ? "alert" : "status"}>
      <span className="friends-content__stateIcon" aria-hidden="true">
        {icon}
      </span>
      <p className="friends-content__stateTitle">{title}</p>
      {text ? <p className="friends-content__stateText">{text}</p> : null}
      {children}
    </div>
  );
}

export function FriendsSkeleton({ rows = 6 }) {
  const { t } = useTranslation();
  return (
    <div role="status">
      <span className="friends-content__srOnly">{t("common.loading")}</span>
      <ul className="friends-content__list" aria-hidden="true">
        {Array.from({ length: rows }, (_, i) => (
          <li key={i} className="friends-content__item friends-content__skeleton">
            <span className="friends-content__skeletonAvatar" />
            <span className="friends-content__skeletonLines">
              <span />
              <span />
            </span>
            <span className="friends-content__skeletonAction" />
          </li>
        ))}
      </ul>
    </div>
  );
}
