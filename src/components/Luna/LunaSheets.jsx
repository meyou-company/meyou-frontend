import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import {
  LuEllipsisVertical, LuMessageSquarePlus, LuMessagesSquare, LuPencil, LuSearch, LuTrash2, LuX,
} from "react-icons/lu";
import { SEARCH_ALL_MIN, useLunaStore } from "../../zustand/useLunaStore";
import { getApiErrorMessage } from "../../utils/getApiErrorMessage";
import { conversationDisplayTitle } from "../../utils/lunaConversations";
import {
  conversationAge,
  filterConversations,
  groupConversations,
  searchSnippet,
  splitMatches,
} from "../../utils/lunaHistory";
import { useLunaMenu } from "./useLunaMenu";

/** A short list needs no filter. */
const FILTER_FROM = 6;

function formatWhen(value, language) {
  const date = new Date(value ?? "");
  if (Number.isNaN(date.getTime())) return "";
  const time = { hour: "2-digit", minute: "2-digit" };
  const age = conversationAge(value);
  if (age === "today" || age === "yesterday") return date.toLocaleTimeString(language, time);
  const year = date.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" };
  return date.toLocaleDateString(language, { day: "numeric", month: "short", ...year });
}

function Marked({ text, query }) {
  return splitMatches(text, query).map((part, i) =>
    i % 2 ? <mark key={i}>{part}</mark> : part,
  );
}

function SheetHead({ icon, title, children }) {
  const { t } = useTranslation();
  const setSheet = useLunaStore((s) => s.setSheet);
  return (
    <div className="lunaSheet__head">
      <strong>
        {icon}
        {title}
      </strong>
      {children}
      <button
        type="button"
        className="lunaSheet__close"
        onClick={() => setSheet(null)}
        aria-label={t("luna.close")}
      >
        <LuX size={18} />
      </button>
    </div>
  );
}

export function LunaHistorySheet({ dir }) {
  const { t, i18n } = useTranslation();
  const conversations = useLunaStore((s) => s.conversations);
  const conversationId = useLunaStore((s) => s.conversationId);
  const busy = useLunaStore((s) => s.sending || s.mutating);
  const sending = useLunaStore((s) => s.sending);
  const error = useLunaStore((s) => s.error);
  const openConversation = useLunaStore((s) => s.openConversation);
  const requestNewChat = useLunaStore((s) => s.requestNewChat);
  const requestDelete = useLunaStore((s) => s.requestDelete);
  const requestRename = useLunaStore((s) => s.requestRename);
  const canRename = useLunaStore((s) => s.canRename);
  const canSearchAll = useLunaStore((s) => s.canSearchAll);
  const confirming = useLunaStore((s) => Boolean(s.confirm));
  const setSheet = useLunaStore((s) => s.setSheet);
  const runSearchAll = useLunaStore((s) => s.runSearchAll);
  const [query, setQuery] = useState("");
  const [menuFor, setMenuFor] = useState(null);
  const { anchorRef, menuRef, menuOpen, menuStyle, setMenuOpen, closeMenu } = useLunaMenu({
    dir, width: 220, height: 108,
  });
  // The dialog of a row gives the focus back to the button of that row.
  const returnRef = useRef(null);
  useEffect(() => {
    if (confirming) return;
    returnRef.current?.focus({ preventScroll: true });
    returnRef.current = null;
  }, [confirming]);
  const runRowAction = (action) => {
    const id = menuFor;
    returnRef.current = anchorRef.current;
    closeMenu();
    action(id);
  };
  const untitled = t("luna.untitled");
  const language = i18n.language;
  const day = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
  const groupName = {
    today: day.format(0, "day"),
    yesterday: day.format(-1, "day"),
    week: t("luna.lastWeek"),
    earlier: t("luna.earlier"),
  };
  const found = filterConversations(conversations, query, untitled);

  return (
    <div className="lunaSheet" role="dialog" aria-label={t("luna.history")}>
      <SheetHead title={t("luna.history")}>
        <button type="button" className="lunaSheet__new" onClick={requestNewChat} disabled={busy}>
          <LuMessageSquarePlus size={16} aria-hidden="true" />
          {t("luna.newChat")}
        </button>
      </SheetHead>
      {conversations.length >= FILTER_FROM ? (
        <input
          type="search"
          className="lunaSheet__search"
          dir="auto"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("luna.historyFilter")}
          aria-label={t("luna.historyFilter")}
          maxLength={120}
        />
      ) : null}
      {canSearchAll ? (
        <button
          type="button"
          className="lunaSheet__all"
          onClick={() => {
            setSheet("searchAll");
            if (query.trim()) void runSearchAll(query);
          }}
        >
          <LuMessagesSquare size={16} aria-hidden="true" />
          {t("luna.searchAll")}
        </button>
      ) : null}
      {sending ? (
        <p className="lunaSheet__empty" role="status">
          {t("luna.thinking")}
        </p>
      ) : null}
      {error ? (
        <p className="lunaSheet__empty" role="alert">
          {getApiErrorMessage(error, "luna.error")}
        </p>
      ) : null}
      {found.length === 0 ? (
        <p className="lunaSheet__empty" role="status">
          {t(conversations.length ? "luna.searchEmpty" : "luna.historyEmpty")}
        </p>
      ) : null}
      <div className="lunaSheet__scroll">
        {groupConversations(found).map((group) => (
          <section key={group.age} aria-label={groupName[group.age]}>
            <h3 className="lunaSheet__group">{groupName[group.age]}</h3>
            <ul className="lunaSheet__list">
              {group.items.map((item) => {
                const title = conversationDisplayTitle(item, untitled);
                const preview = String(item.preview ?? "").trim();
                const active = item.id === conversationId;
                return (
                  <li key={item.id} className={active ? "is-active" : undefined}>
                    <button
                      type="button"
                      className="lunaSheet__item"
                      aria-current={active || undefined}
                      disabled={busy}
                      onClick={() => void openConversation(item.id)}
                    >
                      <span className="lunaSheet__title" dir="auto">
                        <Marked text={title} query={query} />
                      </span>
                      {preview && preview !== title ? (
                        <small className="lunaSheet__preview" dir="auto">
                          <Marked text={preview} query={query} />
                        </small>
                      ) : null}
                      <small>{formatWhen(item.updatedAt, language)}</small>
                    </button>
                    {canRename ? (
                      <button
                        type="button"
                        className="lunaSheet__delete"
                        aria-label={`${t("luna.chatActions")}: ${title}`}
                        aria-haspopup="menu"
                        aria-expanded={menuOpen && menuFor === item.id}
                        disabled={busy}
                        onClick={(event) => {
                          anchorRef.current = event.currentTarget;
                          setMenuFor(item.id);
                          setMenuOpen(!(menuOpen && menuFor === item.id));
                        }}
                      >
                        <LuEllipsisVertical size={18} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="lunaSheet__delete"
                        aria-label={`${t("luna.deleteChat")}: ${title}`}
                        disabled={busy}
                        onClick={() => requestDelete(item.id)}
                      >
                        <LuTrash2 size={16} />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      {menuOpen
        ? createPortal(
            <div
              ref={menuRef}
              className="lunaMenu"
              dir={dir}
              role="menu"
              aria-label={t("luna.chatActions")}
              style={menuStyle}
            >
              <button
                type="button"
                role="menuitem"
                className="lunaMenu__item"
                onClick={() => runRowAction(requestRename)}
              >
                <LuPencil size={18} className="lunaMenu__icon" aria-hidden="true" />
                <span className="lunaMenu__label">{t("luna.renameChat")}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="lunaMenu__item lunaMenu__item--danger"
                onClick={() => runRowAction(requestDelete)}
              >
                <LuTrash2 size={18} className="lunaMenu__icon" aria-hidden="true" />
                <span className="lunaMenu__label">{t("luna.deleteChatConfirm")}</span>
              </button>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

/** Search in every conversation, unlike `LunaSearchSheet`, which looks in the open one. */
export function LunaSearchAllSheet() {
  const { t, i18n } = useTranslation();
  const { query, items, nextCursor, searching, loadingMore, error } = useLunaStore((s) => s.searchAll);
  const runSearchAll = useLunaStore((s) => s.runSearchAll);
  const canSearchAll = useLunaStore((s) => s.canSearchAll);
  const openFound = useLunaStore((s) => s.openFound);
  const busy = useLunaStore((s) => s.sending || s.mutating);
  const inputRef = useRef(null);
  const tooShort = query.trim().length < SEARCH_ALL_MIN;

  return (
    <div className="lunaSheet lunaSheet--all" role="dialog" aria-label={t("luna.searchAll")}>
      <SheetHead icon={<LuMessagesSquare size={16} aria-hidden="true" />} title={t("luna.searchAll")} />
      <div className="lunaSheet__field">
        <input
          ref={inputRef}
          type="search"
          className="lunaSheet__search"
          dir="auto"
          value={query}
          onChange={(event) => void runSearchAll(event.target.value)}
          placeholder={t("luna.searchAllPlaceholder")}
          aria-label={t("luna.searchAll")}
          maxLength={120}
          enterKeyHint="search"
          autoFocus
        />
        {query ? (
          <button
            type="button"
            className="lunaSheet__clear"
            aria-label={t("luna.clearSearch")}
            onClick={() => {
              void runSearchAll("");
              inputRef.current?.focus();
            }}
          >
            <LuX size={16} />
          </button>
        ) : null}
      </div>
      <div className="lunaSheet__status" role="status">
        {searching ? (
          <p className="lunaSheet__empty">{t("common.loading")}</p>
        ) : tooShort ? (
          <p className="lunaSheet__empty">{t("luna.searchAllHint")}</p>
        ) : !error && !nextCursor && items.length === 0 ? (
          <p className="lunaSheet__empty">{t("luna.searchEmpty")}</p>
        ) : null}
      </div>
      <div className={`lunaSheet__scroll${searching ? " is-stale" : ""}`} aria-busy={searching}>
        <ul className="lunaSheet__list">
          {items.map((item) => {
            const title = item.conversationTitle.trim() || t("luna.untitled");
            return (
              <li key={item.messageId ?? `c-${item.conversationId}`}>
                <button
                  type="button"
                  className="lunaSheet__item"
                  disabled={busy || searching}
                  onClick={() => void openFound(item)}
                >
                  <span className="lunaSheet__title lunaSheet__from" dir="auto">
                    {item.messageId ? title : <Marked text={title} query={query} />}
                  </span>
                  {item.messageId ? (
                    <span className="lunaSheet__match" dir="auto">
                      <Marked text={searchSnippet(item.snippet, query)} query={query} />
                    </span>
                  ) : null}
                  <small>
                    {item.messageId ? `${t(item.role === "user" ? "luna.you" : "luna.name")} · ` : ""}
                    {formatWhen(item.date, i18n.language)}
                  </small>
                </button>
              </li>
            );
          })}
        </ul>
        {error ? (
          <div className="lunaSheet__empty" role="alert">
            {getApiErrorMessage(error, "luna.error")}{" "}
            {canSearchAll ? (
              <button
                type="button"
                className="lunaRetry"
                onClick={() => void runSearchAll(query, { more: items.length > 0 })}
              >
                {t("luna.retry")}
              </button>
            ) : null}
          </div>
        ) : nextCursor && !searching ? (
          <button
            type="button"
            className="lunaSheet__more"
            aria-disabled={loadingMore}
            onClick={() => void runSearchAll(null, { more: true })}
          >
            {t(loadingMore ? "common.loading" : "luna.showMore")}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function LunaSearchSheet() {
  const { t, i18n } = useTranslation();
  const searchQuery = useLunaStore((s) => s.searchQuery);
  const searchResults = useLunaStore((s) => s.searchResults);
  const searching = useLunaStore((s) => s.searching);
  const searchError = useLunaStore((s) => s.searchError);
  const messages = useLunaStore((s) => s.messages);
  const search = useLunaStore((s) => s.search);
  const jumpToMessage = useLunaStore((s) => s.jumpToMessage);
  const openFound = useLunaStore((s) => s.openFound);
  const conversationId = useLunaStore((s) => s.conversationId);
  const canOpenOld = useLunaStore((s) => s.canSearchAll);
  // The chat shows the newest 200 messages; with an older server an older match opens here instead.
  const [expandedId, setExpandedId] = useState(null);

  return (
    <div className="lunaSheet" role="dialog" aria-label={t("luna.search")}>
      <SheetHead icon={<LuSearch size={16} aria-hidden="true" />} title={t("luna.search")} />
      <input
        type="search"
        className="lunaSheet__search"
        dir="auto"
        value={searchQuery}
        onChange={(event) => void search(event.target.value)}
        placeholder={t("luna.searchPlaceholder")}
        aria-label={t("luna.searchPlaceholder")}
        maxLength={120}
        autoFocus
      />
      {searching ? (
        <p className="lunaSheet__empty" role="status">
          {t("common.loading")}
        </p>
      ) : null}
      {searchError ? (
        <div className="lunaSheet__empty" role="alert">
          {getApiErrorMessage(searchError, "luna.error")}{" "}
          <button type="button" className="lunaRetry" onClick={() => void search(searchQuery)}>
            {t("luna.retry")}
          </button>
        </div>
      ) : null}
      {!searching && !searchError && searchQuery.trim() && searchResults.length === 0 ? (
        <p className="lunaSheet__empty" role="status">
          {t("luna.searchEmpty")}
        </p>
      ) : null}
      <div className="lunaSheet__scroll">
        <ul className="lunaSheet__list">
          {[...searchResults].reverse().map((msg) => {
            const inChat = messages.some((m) => m.id === msg.id);
            const expanded = expandedId === msg.id;
            return (
              <li key={msg.id}>
                <button
                  type="button"
                  className="lunaSheet__item"
                  aria-expanded={inChat || canOpenOld ? undefined : expanded}
                  onClick={() => {
                    if (canOpenOld) void openFound({ conversationId, messageId: msg.id });
                    else if (inChat) jumpToMessage(msg.id);
                    else setExpandedId(expanded ? null : msg.id);
                  }}
                >
                  <small>
                    {t(msg.role === "user" ? "luna.you" : "luna.name")} · {formatWhen(msg.createdAt, i18n.language)}
                  </small>
                  <span className={expanded ? "lunaSheet__full" : "lunaSheet__match"} dir="auto">
                    <Marked
                      text={expanded ? msg.text : searchSnippet(msg.text, searchQuery)}
                      query={searchQuery}
                    />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
