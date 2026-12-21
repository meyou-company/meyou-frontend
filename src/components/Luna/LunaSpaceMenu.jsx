import { useEffect } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  LuCoins, LuHistory, LuMessageSquarePlus, LuMessagesSquare, LuPalette, LuPause, LuPlay, LuSearch, LuShieldCheck,
  LuTrash2,
} from "react-icons/lu";
import { useCredits } from "../../hooks/useLunaCredits";
import { formatCount } from "../../utils/lunaAssistant";
import { useLunaAssistantStore } from "../../zustand/useLunaAssistantStore";
import { useLunaCreationsStore } from "../../zustand/useLunaCreationsStore";
import { useLunaCreditsStore } from "../../zustand/useLunaCreditsStore";
import { useLunaStore } from "../../zustand/useLunaStore";

function Item({ icon: Icon, label, note, danger, disabled, onClick }) {
  return (
    <button
      type="button"
      role="menuitem"
      className={`lunaMenu__item${danger ? " lunaMenu__item--danger" : ""}`}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon size={18} className="lunaMenu__icon" aria-hidden="true" />
      <span className="lunaMenu__label">{label}</span>
      {note ? <span className="lunaMenu__note">{note}</span> : null}
    </button>
  );
}

/** The limits of the chat. They are the server's and have nothing to do with the credits of the assistant. */
function ChatLimits() {
  const { t, i18n } = useTranslation();
  const quota = useLunaStore((s) => s.quota);
  const lines = [
    { key: "limitDay", used: quota?.dailyUsed, limit: quota?.dailyLimit },
    { key: "limitMonth", used: quota?.monthlyUsed, limit: quota?.monthlyLimit },
  ].filter(({ limit }) => limit > 0);
  if (!lines.length) return null;
  return (
    <div className="lunaMenu__limits" role="group" aria-label={t("luna.chatLimit")}>
      <strong>{t("luna.chatLimit")}</strong>
      {lines.map(({ key, used, limit }) => {
        const text = t(`luna.${key}`, {
          used: formatCount(i18n.language, used),
          limit: formatCount(i18n.language, limit),
        });
        return (
          <div key={key} className={used >= limit ? "is-used" : undefined}>
            <span>{text}</span>
            <div
              role="meter"
              aria-label={t("luna.chatLimit")}
              aria-valuemin={0}
              aria-valuemax={limit}
              aria-valuenow={Math.min(used, limit)}
              aria-valuetext={text}
            >
              <i style={{ inlineSize: `${Math.min(100, (used / limit) * 100)}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** One menu for the whole Luna space. An action of the chat also leads to the chat. */
export default function LunaSpaceMenu({
  dir, menu, onChangeLook, onLeavePicker, onClosePanel, paused, onTogglePause,
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const inChat = useLunaAssistantStore((s) => s.mode === "chat");
  const available = useLunaAssistantStore((s) => Boolean(s.assistant?.available));
  const active = useLunaAssistantStore((s) => Boolean(s.assistant?.available) && s.assistant.status === "ACTIVE");
  const credits = useCredits();
  const supportsConversations = useLunaStore((s) => s.supportsConversations);
  const canSearchAll = useLunaStore((s) => s.canSearchAll);
  const busy = useLunaStore((s) => s.sending || s.mutating);
  const empty = useLunaStore((s) => !s.messages.length);
  const { requestClear, requestNewChat, setSheet } = useLunaStore.getState();
  useEffect(() => {
    if (active) void useLunaCreditsStore.getState().load();
  }, [active]);

  const run = (action) => () => {
    menu.closeMenu();
    action();
  };
  const inTheChat = (action) =>
    run(() => {
      onLeavePicker();
      useLunaAssistantStore.getState().setMode("chat");
      action();
    });
  const openAssistant = (view) => {
    onLeavePicker();
    useLunaCreationsStore.getState().close();
    useLunaAssistantStore.getState().setView(view);
    useLunaAssistantStore.getState().setMode("assistant");
  };
  // Without a consent there is nothing to switch here: the general privacy page explains and shows the same state.
  const permissions = () => {
    if (active) {
      openAssistant("permissions");
      return;
    }
    onClosePanel();
    navigate("/settings/privacy");
  };

  return createPortal(
    <div
      id="luna-menu-portal"
      ref={menu.menuRef}
      className="lunaMenu"
      dir={dir}
      role="menu"
      aria-label={t("luna.menu")}
      style={menu.menuStyle}
    >
      {supportsConversations ? (
        <>
          <Item icon={LuMessageSquarePlus} label={t("luna.newChat")} disabled={busy} onClick={inTheChat(requestNewChat)} />
          <Item icon={LuHistory} label={t("luna.history")} onClick={inTheChat(() => setSheet("history"))} />
          <Item icon={LuSearch} label={t("luna.search")} onClick={inTheChat(() => setSheet("search"))} />
          {canSearchAll ? (
            <Item icon={LuMessagesSquare} label={t("luna.searchAll")} onClick={inTheChat(() => setSheet("searchAll"))} />
          ) : null}
          <div className="lunaMenu__sep" role="separator" />
        </>
      ) : null}
      {available ? (
        <Item
          icon={LuCoins}
          label={t("luna.credits")}
          note={credits ? formatCount(i18n.language, credits.total) : null}
          onClick={run(() => openAssistant("credits"))}
        />
      ) : null}
      <Item icon={LuShieldCheck} label={t("luna.permissions")} onClick={run(permissions)} />
      <Item icon={LuPalette} label={t("luna.changeLook")} onClick={run(onChangeLook)} />
      {onTogglePause ? (
        <Item
          icon={paused ? LuPlay : LuPause}
          label={t(paused ? "luna.resumeAnimation" : "luna.pauseAnimation")}
          onClick={run(onTogglePause)}
        />
      ) : null}
      {supportsConversations && inChat && !empty ? (
        <>
          <div className="lunaMenu__sep" role="separator" />
          <Item icon={LuTrash2} danger label={t("luna.clearChat")} disabled={busy} onClick={run(requestClear)} />
        </>
      ) : null}
      <ChatLimits />
    </div>,
    document.body,
  );
}
