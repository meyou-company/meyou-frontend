import { useLayoutEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useLunaStore } from "../../zustand/useLunaStore";
import { liveMarkdown } from "../../utils/lunaLiveMarkdown";
import { lunaMarkdownToHtml } from "../../utils/lunaMarkdown";

/**
 * The answer while it is being written. A component of its own, so that new words do not render the whole chat again.
 * @param {{thinkSrc: string | null, onGrow: () => void}} props
 */
export default function LunaLiveReply({ thinkSrc, onGrow }) {
  const { t } = useTranslation();
  const sending = useLunaStore((s) => s.sending);
  const live = useLunaStore((s) => s.live);
  // After an unknown end the text stays as long as its message can be tried again.
  const unfinished = useLunaStore(
    (s) => !s.sending && Boolean(s.live?.text) && s.messages.some((m) => m.failed && m.id === `tmp-${s.live.clientNonce}`),
  );
  const text = live?.text ?? "";
  const table = t("luna.tableLabel");
  const html = useMemo(() => (text ? lunaMarkdownToHtml(liveMarkdown(text), { table }) : ""), [text, table]);
  const status = live?.recovering
    ? "luna.recovering"
    : live?.stopping
      ? "luna.stopping"
      : html
        ? null
        : "luna.thinking";

  useLayoutEffect(onGrow, [onGrow, html, status, live?.note]);

  if (!sending && !unfinished) return null;
  return (
    <div className={`lunaTurn lunaTurn--assistant lunaLive${html ? "" : " lunaThinking"}`} data-luna-live="">
      {html ? (
        // Read out once, when the whole answer is here.
        <div className="lunaBubble lunaBubble--assistant" aria-live="off">
          <div className="lunaBubble__md" dir="auto" dangerouslySetInnerHTML={{ __html: html }} />
        </div>
      ) : thinkSrc ? (
        <img className="lunaSticker" src={thinkSrc} alt="" />
      ) : null}
      {sending && status ? (
        <p className={html ? "lunaLive__status" : "lunaBubble lunaBubble--assistant"}>{t(status)}</p>
      ) : null}
      {sending && live?.note ? <p className="lunaLive__status">{t(live.note)}</p> : null}
    </div>
  );
}
