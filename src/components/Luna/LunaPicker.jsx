import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LuCalendarDays, LuMessageCircle, LuPenLine, LuUser, LuUsers } from "react-icons/lu";
import LunaFigure from "./LunaFigure";
import { useLunaStore } from "../../zustand/useLunaStore";
import { LUNA_APPEARANCE, lunaAvatarSrc, lunaStickerSrc } from "../../utils/lunaAssets";
import { getApiErrorMessage } from "../../utils/getApiErrorMessage";

const LOOKS = [
  { id: LUNA_APPEARANCE.MOON, title: "luna.moonTitle", hint: "luna.moonHint" },
  { id: LUNA_APPEARANCE.ROBOT, title: "luna.robotTitle", hint: "luna.robotHint" },
];
const ABILITIES = [
  { key: "chat", icon: LuMessageCircle },
  { key: "texts", icon: LuPenLine },
  { key: "profile", icon: LuUser },
  { key: "audience", icon: LuUsers },
  { key: "content", icon: LuCalendarDays },
];

/**
 * The choice of the character. Without `current` it is the first meeting: what Luna is for comes before it, and nothing
 * about the profile is asked here. Later only the character changes: conversations, settings and permissions stay.
 */
export default function LunaPicker({ current, onPicked, onCancel }) {
  const { t } = useTranslation();
  const chooseAppearance = useLunaStore((s) => s.chooseAppearance);
  const error = useLunaStore((s) => s.error);
  const [picked, setPicked] = useState(current || LUNA_APPEARANCE.MOON);
  // Not `loading` of the store: a refresh in the background must not swallow the tap.
  const [saving, setSaving] = useState(false);
  const Title = current ? "h2" : "h3";

  return (
    <div className="lunaPicker">
      {current ? null : (
        <div className="lunaWelcome">
          <LunaFigure appearance={picked} className="lunaWelcome__figure" src={lunaStickerSrc(picked, "hello")} width="112" height="112" />
          <h2>{t("luna.welcome.title")}</h2>
          <p>{t("luna.welcome.lead")}</p>
          <ul>
            {ABILITIES.map(({ key, icon: Icon }) => (
              <li key={key}>
                <Icon size={20} aria-hidden="true" />
                {t(`luna.welcome.${key}`)}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Title className="lunaPicker__title">{t("luna.pickerTitle")}</Title>
      <div className="lunaPicker__cards">
        {LOOKS.map((card) => (
          <button
            key={card.id}
            type="button"
            className={`lunaPicker__card${picked === card.id ? " is-on" : ""}`}
            aria-pressed={picked === card.id}
            onClick={() => setPicked(card.id)}
          >
            <img src={lunaAvatarSrc(card.id)} alt="" />
            <strong>{t(card.title)}</strong>
            <p>{t(card.hint)}</p>
          </button>
        ))}
      </div>
      {current ? null : <p className="lunaWelcome__privacy">{t("luna.welcome.privacy")}</p>}
      {/* Always in reach, however small the screen or large the text is. */}
      <div className="lunaPicker__actions">
        {error ? (
          <p className="lunaBubble lunaBubble--system lunaPicker__error" role="alert">
            {getApiErrorMessage(error, "luna.error")}
          </p>
        ) : null}
        <button
          type="button"
          className="lunaPicker__start"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              await chooseAppearance(picked);
            } catch {
              return; // shown above from the store
            } finally {
              setSaving(false);
            }
            onPicked?.();
          }}
        >
          {t("luna.pickerStart")}
        </button>
        {onCancel ? (
          <button type="button" className="lunaPicker__cancel" disabled={saving} onClick={onCancel}>
            {t("luna.cancel")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
