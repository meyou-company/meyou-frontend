import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { CONNECTION_TABS } from "../../utils/connectionTabs";

/** Four lists with the server's counters; the gradient slides to the open one. */
export default function FriendsTabs({ tab, counts, onChange, panelId }) {
  const { t, i18n } = useTranslation();
  const listRef = useRef(null);
  const index = CONNECTION_TABS.findIndex((item) => item.id === tab);

  const onKeyDown = (e) => {
    const rtl = getComputedStyle(listRef.current).direction === "rtl";
    const last = CONNECTION_TABS.length - 1;
    const next = {
      ArrowRight: index + (rtl ? -1 : 1),
      ArrowLeft: index + (rtl ? 1 : -1),
      Home: 0,
      End: last,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const target = next < 0 ? last : next > last ? 0 : next;
    onChange(CONNECTION_TABS[target].id);
    listRef.current.querySelectorAll('[role="tab"]')[target]?.focus();
  };

  return (
    <div
      ref={listRef}
      className="friends-content__tabs"
      role="tablist"
      aria-label={t("friends.page.sections")}
      style={{ "--friends-tab": index }}
      onKeyDown={onKeyDown}
    >
      <span className="friends-content__tabThumb" aria-hidden="true" />
      {CONNECTION_TABS.map((item) => {
        const selected = item.id === tab;
        return (
          <button
            key={item.id}
            id={`${panelId}-${item.id}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            className={`friends-content__tab${selected ? " friends-content__tabActive" : ""}`}
            onClick={() => onChange(item.id)}
          >
            <span className="friends-content__tabLabel">{t(item.labelKey)}</span>
            <span className="friends-content__tabCount">
              {counts ? counts[item.id].toLocaleString(i18n.language) : "–"}
            </span>
          </button>
        );
      })}
    </div>
  );
}
