import { useTranslation } from "react-i18next";
import { LuCircleDashed, LuClapperboard, LuFileText, LuImage, LuRadio } from "react-icons/lu";
import { known } from "../../../utils/lunaAssistant";

const ICONS = { POST: LuFileText, PHOTO: LuImage, STORY: LuCircleDashed, VIDEO: LuClapperboard, LIVE: LuRadio };

export default function FormatBadge({ format, iconOnly }) {
  const { t, i18n } = useTranslation();
  const Icon = ICONS[format] ?? LuFileText;
  if (iconOnly) return <Icon size={14} aria-hidden="true" />;
  return (
    // The name of the format is in the language of the app, also inside a text in another one.
    <span className="lunaAs__badge" lang={i18n.language}>
      <Icon size={14} aria-hidden="true" />
      {known(t, `lunaAssistant.creations.formats.${format}`)}
    </span>
  );
}
