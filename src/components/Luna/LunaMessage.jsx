import { memo, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuCopy, LuFlag, LuImageOff } from "react-icons/lu";
import { useLunaStore } from "../../zustand/useLunaStore";
import { lunaMarkdownToHtml, normalizeLunaText } from "../../utils/lunaMarkdown";

/** Photo links are short-lived: an expired one is renewed once by itself, then only on request. */
function LunaPhoto({ messageId, url }) {
  const { t } = useTranslation();
  const renewPhoto = useLunaStore((s) => s.renewPhoto);
  // Both hold the address they are about, so a new address starts clean.
  const [failedUrl, setFailedUrl] = useState(null);
  const [renewingUrl, setRenewingUrl] = useState(null);

  const renew = async (manual) => {
    setRenewingUrl(url);
    const renewed = await renewPhoto(messageId, url, { manual });
    setRenewingUrl(null);
    setFailedUrl(renewed ? null : url);
  };

  if (failedUrl === url || renewingUrl === url) {
    return (
      <div className="lunaBubble__photoGap" role="status">
        <LuImageOff size={20} aria-hidden="true" />
        <span>{t(renewingUrl === url ? "common.loading" : "luna.photoUnavailable")}</span>
        {renewingUrl === url ? null : (
          <button type="button" onClick={() => void renew(true)}>
            {t("luna.retry")}
          </button>
        )}
      </div>
    );
  }
  return (
    <img
      className="lunaBubble__photo"
      src={url}
      alt=""
      onError={() => {
        if (url.startsWith("blob:")) setFailedUrl(url);
        else void renew(false);
      }}
    />
  );
}

/** Why an answer ends early. Known only until the chat is loaded again; its text ends with "…" in any case. */
const CUT_NOTES = { stopped: "luna.stoppedNote", interrupted: "luna.interruptedNote" };

/** Memoized: typing in the composer must not re-parse every message. `onReport`: only for answers the server has saved. */
const LunaMessage = memo(function LunaMessage({ msg, onCopy, onReport }) {
  const { t } = useTranslation();
  const bodyRef = useRef(null);
  const isAnswer = msg.role === "assistant";
  const copyCode = t("luna.copyCode");
  const table = t("luna.tableLabel");
  const html = useMemo(
    () => lunaMarkdownToHtml(msg.text || "", { copyCode, table }),
    [msg.text, copyCode, table],
  );
  if (!msg.imageUrl && !html) return null;

  // The code buttons are part of the rendered answer, so one listener serves them all.
  const onBodyClick = (event) => {
    const button = event.target.closest?.("[data-luna-copy-code]");
    if (!button || !bodyRef.current?.contains(button)) return;
    onCopy(button.closest(".lunaCode")?.querySelector("code")?.textContent ?? "");
  };

  return (
    <>
      <div className={`lunaBubble lunaBubble--${msg.role}${msg.failed ? " is-failed" : ""}`}>
        {msg.imageUrl ? <LunaPhoto messageId={msg.id} url={msg.imageUrl} /> : null}
        {html ? (
          <div
            ref={bodyRef}
            className="lunaBubble__md"
            dir="auto"
            onClick={onBodyClick}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : null}
      </div>
      {CUT_NOTES[msg.outcome] ? <p className="lunaLive__status">{t(CUT_NOTES[msg.outcome])}</p> : null}
      {isAnswer && html ? (
        <div className="lunaActions">
          <button
            type="button"
            className="lunaCopy"
            aria-label={t("luna.copy")}
            onClick={() => onCopy(normalizeLunaText(msg.text))}
          >
            <LuCopy size={15} aria-hidden="true" />
            <span aria-hidden="true">{t("luna.copyShort")}</span>
          </button>
          {onReport && !String(msg.id).startsWith("tmp-") ? (
            <button
              type="button"
              className="lunaCopy"
              data-luna-report={msg.id}
              aria-label={t("luna.reportAria")}
              onClick={() => onReport(msg.id)}
            >
              <LuFlag size={15} aria-hidden="true" />
              <span aria-hidden="true">{t("luna.report")}</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
});

export default LunaMessage;
