import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLunaStore } from "../../zustand/useLunaStore";
import { getApiErrorMessage } from "../../utils/getApiErrorMessage";
import { LUNA_TITLE_MAX, conversationDisplayTitle } from "../../utils/lunaConversations";

/** Enter saves; Escape closes it like every other top layer (LunaWidget). */
export default function LunaRename({ conversationId }) {
  const { t } = useTranslation();
  const conversation = useLunaStore((s) => s.conversations.find((item) => item.id === conversationId));
  const renameConversation = useLunaStore((s) => s.renameConversation);
  const cancelConfirm = useLunaStore((s) => s.cancelConfirm);
  const [title, setTitle] = useState(() => conversationDisplayTitle(conversation, ""));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const inputRef = useRef(null);
  const openRef = useRef(true);

  useEffect(() => {
    openRef.current = true;
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.select();
    return () => {
      openRef.current = false;
    };
  }, []);

  const clean = title.replace(/\s+/g, " ").trim();
  // Whole characters, like the server counts: an emoji is one.
  const length = [...clean].length;
  const valid = length > 0 && length <= LUNA_TITLE_MAX;

  const save = async (event) => {
    event.preventDefault();
    if (!valid || saving) return;
    if (clean === conversation?.title) {
      cancelConfirm();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await renameConversation(conversationId, clean);
      // Closed with Escape while saving: another dialog may be open by now.
      if (openRef.current) cancelConfirm();
    } catch (failure) {
      if (!openRef.current) return;
      setError(failure);
      setSaving(false);
      inputRef.current?.focus({ preventScroll: true });
    }
  };

  return (
    <div className="lunaConfirm" role="presentation" onClick={cancelConfirm}>
      <form
        className="lunaConfirm__card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="luna-rename-title"
        onClick={(event) => event.stopPropagation()}
        onSubmit={save}
        noValidate
      >
        <p id="luna-rename-title" className="lunaConfirm__title">
          {t("luna.renameChatTitle")}
        </p>
        <input
          ref={inputRef}
          type="text"
          className="lunaRename__input"
          dir="auto"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          readOnly={saving}
          aria-label={t("luna.renameChatLabel")}
          aria-invalid={length > LUNA_TITLE_MAX}
          aria-describedby="luna-rename-count"
          autoComplete="off"
          enterKeyHint="done"
        />
        <p
          id="luna-rename-count"
          className={`lunaRename__count${length > LUNA_TITLE_MAX ? " is-over" : ""}`}
          dir="ltr"
        >
          {length}/{LUNA_TITLE_MAX}
        </p>
        {error ? (
          <p className="lunaRename__error" role="alert">
            {getApiErrorMessage(error, "luna.error")}
          </p>
        ) : null}
        <div className="lunaConfirm__actions">
          <button type="button" onClick={cancelConfirm}>
            {t("luna.cancel")}
          </button>
          <button type="submit" className="lunaConfirm__primary" disabled={!valid || saving}>
            {saving ? t("luna.confirming") : t("common.save")}
          </button>
        </div>
      </form>
    </div>
  );
}
