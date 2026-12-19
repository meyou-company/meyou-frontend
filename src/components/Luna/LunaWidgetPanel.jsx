import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import {
  LuArrowDown, LuHistory, LuMessageSquarePlus, LuMessagesSquare, LuMic, LuPalette, LuPaperclip, LuPause,
  LuPlay, LuPlus, LuSearch, LuSend, LuSquare, LuTrash2, LuX,
} from "react-icons/lu";
import EmojiPickerButton from "../EmojiPicker/EmojiPickerButton";
import { useAuthStore } from "../../zustand/useAuthStore";
import { useLunaStore } from "../../zustand/useLunaStore";
import { useLunaAssistantMode } from "../../hooks/useLunaAssistantMode";
import {
  LUNA_APPEARANCE, lunaAvatarSrc, lunaFabAvatarSrc, lunaGreetingSrc, lunaStickerSrc, lunaThinkSrc,
  normalizeLunaAppearance,
  prefersReducedMotion,
} from "../../utils/lunaAssets";
import { getApiErrorMessage, isLunaRetryAllowed } from "../../utils/getApiErrorMessage";
import { lunaApi } from "../../services/lunaApi";
import { copyText } from "../../utils/copyText";
import { getLocaleDirection } from "../../i18n/config";
import LunaLiveReply from "./LunaLiveReply";
import LunaMessage from "./LunaMessage";
import LunaRunner from "./LunaRunner";
import LunaRename from "./LunaRename";
import LunaAssistant, { LunaModeSwitch } from "./assistant/LunaAssistant";
import { LunaHistorySheet, LunaSearchAllSheet, LunaSearchSheet } from "./LunaSheets";
import { useLunaMenu } from "./useLunaMenu";
import "./LunaWidget.scss";

const GREET_KEY = "lunmeyo.luna.chatHello";
const PAUSE_KEY = "lunmeyo.luna.pauseAnim";
const MOBILE_MQ = "(max-width: 768px)";
const LUNA_MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const LUNA_MAX_AUDIO_MS = 60_000;
const LUNA_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const LUNA_TEXTAREA_MAX_PX = 132;
const LUNA_DOUBLE_CLICK_MS = 500;
const LUNA_STICK_THRESHOLD_PX = 80;
const LUNA_NOTICE_MS = 2000;
const LUNA_HIGHLIGHT_MS = 3000;
const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex="0"]';

/** With a touch screen, focus would open the keyboard over the chat. */
const hasMouse = () => Boolean(window.matchMedia?.("(hover: hover) and (pointer: fine)")?.matches);

/** Local (not API) errors use the same stable codes as the backend. */
function showLunaError(code) {
  useLunaStore.setState({ error: { response: { data: { code } } }, errorMeta: null });
}

/** The extension must match the container: the transcription service detects the format by it. */
function voiceFileName(mime) {
  if (mime.includes("ogg")) return "luna-voice.ogg";
  if (mime.includes("mp4")) return "luna-voice.mp4";
  return "luna-voice.webm";
}

function useChosenAppearance() {
  const storeAppearance = useLunaStore((s) => s.appearance);
  const userAppearance = useAuthStore((s) => s.user?.lunaAppearance);
  return storeAppearance || normalizeLunaAppearance(userAppearance);
}

function useLunaKeyboardInset(enabled) {
  useEffect(() => {
    if (!enabled) return undefined;
    const viewport = window.visualViewport;
    const sync = () => {
      const inset = viewport
        ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
        : 0;
      document.documentElement.style.setProperty(
        "--luna-keyboard",
        `${Math.round(inset)}px`,
      );
      // iOS moves the page up under the keyboard; without this the head of the panel would leave the screen.
      // `scale`: a pinch zoom moves the viewport as well and must not squeeze the panel.
      const top = viewport && viewport.scale <= 1.01 ? Math.max(0, viewport.offsetTop) : 0;
      document.documentElement.style.setProperty("--luna-viewport-top", `${Math.round(top)}px`);
    };
    sync();
    viewport?.addEventListener("resize", sync);
    viewport?.addEventListener("scroll", sync);
    window.addEventListener("orientationchange", sync);
    return () => {
      viewport?.removeEventListener("resize", sync);
      viewport?.removeEventListener("scroll", sync);
      window.removeEventListener("orientationchange", sync);
      document.documentElement.style.removeProperty("--luna-keyboard");
      document.documentElement.style.removeProperty("--luna-viewport-top");
    };
  }, [enabled]);
}
function LunaSticker({ appearance, stickerId, className }) {
  const src = lunaStickerSrc(appearance, stickerId);
  if (!src) return null;
  return <img className={className} src={src} alt="" />;
}
function LunaPicker({ current, onPicked, onCancel }) {
  const { t } = useTranslation();
  const chooseAppearance = useLunaStore((s) => s.chooseAppearance);
  const loading = useLunaStore((s) => s.loading);
  const error = useLunaStore((s) => s.error);
  const [picked, setPicked] = useState(current || LUNA_APPEARANCE.MOON);

  return (
    <div className="lunaPicker">
      <h2>{t("luna.pickerTitle")}</h2>
      <div className="lunaPicker__cards">
        {[
          { id: LUNA_APPEARANCE.MOON, title: "luna.moonTitle", hint: "luna.moonHint" },
          { id: LUNA_APPEARANCE.ROBOT, title: "luna.robotTitle", hint: "luna.robotHint" },
        ].map((card) => (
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
      {error ? (
        <p className="lunaBubble lunaBubble--system lunaPicker__error" role="alert">
          {getApiErrorMessage(error, "luna.error")}
        </p>
      ) : null}
      <button
        type="button"
        className="lunaPicker__start"
        disabled={loading}
        onClick={async () => {
          try {
            await chooseAppearance(picked);
          } catch {
            return; // shown above from the store
          }
          onPicked?.();
        }}
      >
        {t("luna.pickerStart")}
      </button>
      {onCancel ? (
        <button type="button" className="lunaPicker__cancel" disabled={loading} onClick={onCancel}>
          {t("luna.cancel")}
        </button>
      ) : null}
    </div>
  );
}

/** Short "Copied" over the composer; the region stays mounted, so that screen readers announce it. */
function LunaNotice({ notice, onDone }) {
  useEffect(() => {
    if (!notice) return undefined;
    const id = window.setTimeout(onDone, LUNA_NOTICE_MS);
    return () => window.clearTimeout(id);
  }, [notice, onDone]);
  return (
    <div className="lunaNotice" role="status">
      {notice ? <span>{notice.text}</span> : null}
    </div>
  );
}

function LunaThread({ paused, dir }) {
  const { t } = useTranslation();
  const appearance = useChosenAppearance();
  const inFound = useLunaStore((s) => Boolean(s.found) && s.found.conversationId === s.conversationId);
  const messages = useLunaStore((s) =>
    s.found && s.found.conversationId === s.conversationId ? s.found.messages : s.messages,
  );
  const showLatest = useLunaStore((s) => s.showLatest);
  const clearHighlight = useLunaStore((s) => s.clearHighlight);
  const sending = useLunaStore((s) => s.sending);
  const mutating = useLunaStore((s) => s.mutating);
  const historyPending = useLunaStore((s) => s.loading && !s.supportsConversations);
  const loadFailed = useLunaStore((s) => s.loadFailed);
  const error = useLunaStore((s) => s.error);
  const errorMeta = useLunaStore((s) => s.errorMeta);
  const send = useLunaStore((s) => s.send);
  const retry = useLunaStore((s) => s.retry);
  const greetingPlayed = useLunaStore((s) => s.greetingPlayed);
  const markGreetingPlayed = useLunaStore((s) => s.markGreetingPlayed);
  const canStop = useLunaStore((s) => s.sending && s.canStop && Boolean(s.live));
  const stopping = useLunaStore((s) => Boolean(s.live?.stopping));
  const stopGeneration = useLunaStore((s) => s.stopGeneration);
  const setDraft = useLunaStore((s) => s.setDraft);
  const readDraft = useLunaStore((s) => s.readDraft);
  const draftEpoch = useLunaStore((s) => s.draftEpoch);
  const conversationId = useLunaStore((s) => s.conversationId);
  const opening = useLunaStore((s) => Boolean(s.openingId));
  const highlightMessageId = useLunaStore((s) => s.highlightMessageId);
  const userId = useAuthStore((s) => s.user?.id);
  const scrollerRef = useRef(null);
  const stickToBottomRef = useRef(true);
  const textareaRef = useRef(null);
  const photoRef = useRef(null);
  const moreRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const recordTimerRef = useRef(null);
  const [text, setText] = useState(() => readDraft().text);
  const [photo, setPhoto] = useState(() => readDraft().photo);
  const [photoUrl, setPhotoUrl] = useState("");
  const [notice, setNotice] = useState(null);
  const draftOfRef = useRef({ conversationId, draftEpoch });
  const wasSendingRef = useRef(sending);
  const sendingChangedAtRef = useRef(0);
  const liveTopRef = useRef(null);
  const scrolledOfRef = useRef(null);
  const [recording, setRecording] = useState(false);
  const [recordMs, setRecordMs] = useState(0);
  const recordMsRef = useRef(0);
  const cancelledRef = useRef(false);
  const mountedRef = useRef(false);
  const startingRef = useRef(false);
  const [transcribing, setTranscribing] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobile, setMobile] = useState(
    () => typeof window !== "undefined" && window.matchMedia(MOBILE_MQ).matches,
  );
  const reduce = prefersReducedMotion() || paused;

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_MQ);
    const onChange = () => {
      setMobile(mq.matches);
      if (!mq.matches) setMoreOpen(false);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Closing the panel must release the microphone and must not send the recording.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      window.clearInterval(recordTimerRef.current);
      const recorder = recorderRef.current;
      recorderRef.current = null;
      if (recorder && recorder.state !== "inactive") {
        cancelledRef.current = true;
        recorder.stop();
      }
    };
  }, []);

  useEffect(() => {
    if (!moreOpen) return undefined;
    const onPointer = (event) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (moreRef.current?.contains(target)) return;
      if (document.getElementById("emoji-picker-portal-root")?.contains(target)) return;
      setMoreOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
    };
  }, [moreOpen]);

  const growField = useCallback((el) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, LUNA_TEXTAREA_MAX_PX)}px`;
  }, []);

  const showIntro = messages.length === 0;
  const greetOnce = useMemo(() => {
    if (!userId) return false;
    try {
      return sessionStorage.getItem(`${GREET_KEY}.${userId}`) !== "1";
    } catch {
      return !greetingPlayed;
    }
  }, [userId, greetingPlayed]);

  useEffect(() => {
    if (!showIntro || !greetOnce || reduce) return undefined;
    try {
      sessionStorage.setItem(`${GREET_KEY}.${userId}`, "1");
    } catch {
      /* ignore */
    }
    markGreetingPlayed();
    return undefined;
  }, [showIntro, greetOnce, reduce, userId, markGreetingPlayed]);

  /**
   * Keeps the end of the chat in sight, but a long answer is read from its beginning: its first line stops at the top
   * and the rest grows below, until the user scrolls down to the end.
   */
  const followAnswer = useCallback((turn) => {
    const el = scrollerRef.current;
    if (!el || !stickToBottomRef.current) return;
    const end = el.scrollHeight - el.clientHeight;
    const start = turn
      ? el.scrollTop + turn.getBoundingClientRect().top - el.getBoundingClientRect().top - 8
      : end;
    el.scrollTop = end <= start || el.scrollTop > start + 1 ? end : start;
  }, []);

  const onLiveGrow = useCallback(() => {
    const turn = scrollerRef.current?.querySelector("[data-luna-live]");
    if (!turn) return; // finished: the effect below puts the saved answer in its place
    followAnswer(turn);
    liveTopRef.current = turn.querySelector(".lunaBubble__md")?.getBoundingClientRect().top ?? null;
  }, [followAnswer]);

  useLayoutEffect(() => {
    const el = scrollerRef.current;
    const answered = wasSendingRef.current && !sending;
    if (wasSendingRef.current !== sending) sendingChangedAtRef.current = performance.now();
    wasSendingRef.current = sending;
    if (!el) return;
    const last = messages.at(-1);
    const turn = answered && last?.role === "assistant" ? el.querySelector(`[data-luna-msg="${last.id}"]`) : null;
    const textTop = turn?.querySelector(".lunaBubble__md")?.getBoundingClientRect().top;
    const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < LUNA_STICK_THRESHOLD_PX;
    if (liveTopRef.current != null && textTop != null && !atEnd) {
      // The finished answer took the place of the one being written: the words stay where they were.
      if (textTop < el.getBoundingClientRect().bottom) el.scrollTop += textTop - liveTopRef.current;
    } else {
      followAnswer(turn);
    }
    if (!sending) liveTopRef.current = null;
  }, [messages, sending, followAnswer]);

  // Another conversation is on the screen now: start at its end. A new one only gets its id with the first answer.
  useEffect(() => {
    const before = scrolledOfRef.current;
    scrolledOfRef.current = conversationId;
    if (!before) return;
    stickToBottomRef.current = true;
    const el = scrollerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [conversationId]);

  // The keyboard takes a part of the chat away and gives it back: the last message stays in sight.
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || !mobile || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => {
      if (stickToBottomRef.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [mobile]);

  // Every conversation has its own draft; it also survives closing the panel.
  useEffect(() => {
    const before = draftOfRef.current;
    if (before.conversationId === conversationId && before.draftEpoch === draftEpoch) return;
    draftOfRef.current = { conversationId, draftEpoch };
    const typed = { text, photo };
    // Typed before the first session answer: this is the draft of the conversation that has just arrived.
    const keep = !before.conversationId && (text.trim() || photo);
    const draft = keep ? typed : readDraft();
    setText(draft.text);
    setPhoto(draft.photo);
    setDraft(draft.text, draft.photo);
  }, [conversationId, draftEpoch, readDraft, setDraft, text, photo]);

  useEffect(() => {
    setDraft(text, photo);
  }, [text, photo, setDraft]);

  useEffect(() => {
    if (!photo) {
      setPhotoUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  useEffect(() => {
    growField(textareaRef.current);
  }, [text, growField]);

  useEffect(() => {
    if (hasMouse()) textareaRef.current?.focus({ preventScroll: true });
  }, []);

  const onCopy = useCallback(
    async (value) => {
      const copied = await copyText(value);
      if (mountedRef.current) setNotice({ text: t(copied ? "luna.copied" : "luna.copyFailed") });
    },
    [t],
  );
  const clearNotice = useCallback(() => setNotice(null), []);

  const showHighlighted = useCallback(() => {
    const scroller = scrollerRef.current;
    const el = highlightMessageId && scroller?.querySelector(`[data-luna-msg="${highlightMessageId}"]`);
    if (!el) return false;
    stickToBottomRef.current = false;
    // A message longer than the chat is read from its beginning.
    el.scrollIntoView({ block: el.offsetHeight > scroller.clientHeight ? "start" : "center" });
    return true;
  }, [highlightMessageId]);

  // The found message is marked for a moment; while it is, a refresh of the chat does not move it away.
  useEffect(() => {
    if (opening || !showHighlighted()) return undefined;
    const id = window.setTimeout(clearHighlight, LUNA_HIGHLIGHT_MS);
    return () => window.clearTimeout(id);
  }, [opening, showHighlighted, clearHighlight, messages]);

  const prompts = [
    ["site", t("luna.promptMessages.site")],
    ["caption", t("luna.promptMessages.caption")],
    ["translate", t("luna.promptMessages.translate")],
    ["chat", t("luna.promptMessages.chat")],
  ];

  const greetingSrc = !reduce && greetOnce ? lunaGreetingSrc(appearance) : null;
  const thinkSrc = !reduce ? lunaThinkSrc(appearance) : null;

  const clearPhoto = () => {
    setPhoto(null);
    if (photoRef.current) photoRef.current.value = "";
  };

  const stopRecorder = () => {
    try {
      recorderRef.current?.stop();
    } catch {
      /* already stopped */
    }
    recorderRef.current = null;
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    setRecording(false);
  };

  const submit = () => {
    const next = text;
    const file = photo;
    if (!next.trim() && !file) return;
    // The store refuses a second turn: keep the draft instead of clearing it.
    if (sending || mutating || opening || recording || transcribing) return;
    stickToBottomRef.current = true;
    setMoreOpen(false);
    setText("");
    clearPhoto();
    // The send button is now disabled and would drop the focus.
    if (hasMouse()) textareaRef.current?.focus({ preventScroll: true });
    void send(next, file);
  };

  const onPickPhoto = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!LUNA_IMAGE_TYPES.includes(file.type)) {
      showLunaError("LUNA_IMAGE_INVALID");
      return;
    }
    if (file.size > LUNA_MAX_IMAGE_BYTES) {
      showLunaError("LUNA_IMAGE_TOO_LARGE");
      return;
    }
    setPhoto(file);
  };

  const startRecording = async () => {
    if (recording || transcribing || sending || startingRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      showLunaError("LUNA_AUDIO_INVALID");
      return;
    }
    startingRef.current = true;
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const mime = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data?.size) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        if (cancelledRef.current) {
          cancelledRef.current = false;
          chunksRef.current = [];
          setRecordMs(0);
          recordMsRef.current = 0;
          return;
        }
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        const seconds = Math.max(1, Math.round(recordMsRef.current / 1000) || 1);
        if (!blob.size) return;
        setTranscribing(true);
        try {
          const file = new File([blob], voiceFileName(blob.type), {
            type: blob.type || "audio/webm",
          });
          const result = await lunaApi.transcribe({
            audioFile: file,
            durationSeconds: Math.min(60, seconds),
          });
          if (result?.text) {
            setText((prev) => (prev ? `${prev} ${result.text}` : result.text));
            requestAnimationFrame(() => growField(textareaRef.current));
          }
        } catch (error) {
          // The panel is gone after sign-out: the next account must not see this error.
          if (mountedRef.current) useLunaStore.setState({ error, errorMeta: null });
        } finally {
          setTranscribing(false);
          setRecordMs(0);
        }
      };
      cancelledRef.current = false;
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      recordMsRef.current = 0;
      setRecordMs(0);
      const started = Date.now();
      recordTimerRef.current = window.setInterval(() => {
        const elapsed = Date.now() - started;
        recordMsRef.current = elapsed;
        setRecordMs(elapsed);
        if (elapsed >= LUNA_MAX_AUDIO_MS) stopRecorder();
      }, 200);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      showLunaError("LUNA_AUDIO_INVALID");
    } finally {
      startingRef.current = false;
    }
  };

  const canRetry =
    loadFailed || (messages.some((msg) => msg.failed) && isLunaRetryAllowed(error));

  const toolsBusy = sending || recording || transcribing;
  const attachButton = (
    <button
      type="button"
      className="lunaComposer__icon"
      aria-label={t("luna.attachPhoto")}
      disabled={toolsBusy}
      onClick={() => {
        setMoreOpen(false);
        photoRef.current?.click();
      }}
    >
      <LuPaperclip size={20} />
    </button>
  );
  const micButton = (
    <button
      type="button"
      className={`lunaComposer__icon${recording ? " is-on" : ""}`}
      aria-label={t("luna.recordVoice")}
      disabled={sending || transcribing}
      onClick={() => {
        setMoreOpen(false);
        if (recording) stopRecorder();
        else void startRecording();
      }}
    >
      <LuMic size={20} />
    </button>
  );
  const emojiButton = (
    <EmojiPickerButton
      className={`lunaComposer__emoji${toolsBusy ? " is-disabled" : ""}`}
      inputRef={textareaRef}
      value={text}
      onChange={(value) => {
        setText(value);
        requestAnimationFrame(() => growField(textareaRef.current));
      }}
      enableLunmeyo={false}
      ariaLabel={t("posts.create.addEmoji")}
    />
  );

  return (
    <>
      <div
        className="lunaMessages"
        ref={scrollerRef}
        role="log"
        aria-live="polite"
        aria-label={t("luna.name")}
        aria-busy={opening}
        onLoadCapture={(event) => {
          // A photo that arrives late must not push the last message out of sight.
          const el = event.currentTarget;
          if (showHighlighted()) return;
          if (stickToBottomRef.current) el.scrollTop = el.scrollHeight;
        }}
        onScroll={(event) => {
          const el = event.currentTarget;
          if (liveTopRef.current != null) {
            liveTopRef.current =
              el.querySelector("[data-luna-live] .lunaBubble__md")?.getBoundingClientRect().top ?? null;
          }
          stickToBottomRef.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < LUNA_STICK_THRESHOLD_PX;
        }}
      >
        {opening || (showIntro && historyPending) ? (
          <p className="lunaEmpty">{t("common.loading")}</p>
        ) : showIntro ? (
          <div className="lunaEmpty">
            {greetingSrc ? (
              <img className="lunaGreet" src={greetingSrc} alt="" />
            ) : (
              <img
                className={greetOnce && !reduce ? "lunaGreet" : undefined}
                src={lunaFabAvatarSrc(appearance)}
                width="72"
                height="72"
                alt=""
              />
            )}
            <p>{t("luna.emptyHello")}</p>
            <div className="lunaPrompts">
              {prompts.map(([id, message]) => (
                <button key={id} type="button" onClick={() => void send(message)}>
                  {t(`luna.prompts.${id}`)}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              data-luna-msg={msg.id}
              className={`lunaTurn lunaTurn--${msg.role}${msg.failed ? " is-failed" : ""}${
                highlightMessageId === msg.id ? " is-highlight" : ""
              }`}
            >
              {msg.role === "assistant" ? (
                <LunaSticker
                  appearance={msg.appearance || appearance}
                  stickerId={msg.stickerId}
                  className="lunaSticker"
                />
              ) : null}
              <LunaMessage msg={msg} onCopy={onCopy} />
            </div>
          ))
        )}
        <LunaLiveReply thinkSrc={thinkSrc} onGrow={onLiveGrow} />
        {error && !opening ? (
          <div className="lunaSystemError" role="alert" aria-live="polite">
            <p className="lunaBubble lunaBubble--system">
              {getApiErrorMessage(error, "luna.error")}
              {errorMeta?.quotaRestored ? (
                <span className="lunaSystemError__note">{t("luna.quotaRestored")}</span>
              ) : null}
            </p>
            {canRetry ? (
              <button
                type="button"
                className="lunaRetry"
                disabled={sending}
                onClick={() => void retry()}
              >
                {t("luna.retry")}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      {inFound && !opening ? (
        <div className="lunaOlder">
          <span>{t("luna.olderPart")}</span>
          <button
            type="button"
            onClick={() => {
              stickToBottomRef.current = true;
              showLatest();
              // This button is gone now and would take the focus with it.
              if (hasMouse()) textareaRef.current?.focus({ preventScroll: true });
            }}
          >
            <LuArrowDown size={16} aria-hidden="true" />
            {t("luna.toLatest")}
          </button>
        </div>
      ) : null}
      <LunaNotice notice={notice} onDone={clearNotice} />
      {/* The direction decides on which side the character lives. */}
      <LunaRunner key={dir} appearance={appearance} paused={paused} />
      {photoUrl ? (
        <div className="lunaPreview">
          <img src={photoUrl} alt="" />
          <button type="button" onClick={clearPhoto} aria-label={t("luna.removePhoto")}>
            <LuX size={18} />
          </button>
        </div>
      ) : null}
      {recording || transcribing ? (
        <div className="lunaRecordBar" aria-live="polite">
          {transcribing ? (
            <span>{t("luna.transcribing")}</span>
          ) : (
            <>
              <span className="lunaRecordBar__dot" />
              <span>
                {t("luna.recording")} {Math.floor(recordMs / 1000)}s
              </span>
              <button type="button" onClick={stopRecorder}>
                <LuSquare size={14} /> {t("luna.stopRecording")}
              </button>
              <button
                type="button"
                onClick={() => {
                  cancelledRef.current = true;
                  chunksRef.current = [];
                  stopRecorder();
                }}
              >
                {t("luna.cancelRecording")}
              </button>
            </>
          )}
        </div>
      ) : null}
      <form
        className={`lunaComposer${mobile ? " lunaComposer--mobile" : ""}`}
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <input
          ref={photoRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={onPickPhoto}
        />
        {mobile ? (
          <div className="lunaComposer__more" ref={moreRef}>
            <button
              type="button"
              className={`lunaComposer__icon${moreOpen ? " is-open" : ""}`}
              aria-label={t("luna.moreActions")}
              aria-expanded={moreOpen}
              disabled={toolsBusy}
              onClick={() => setMoreOpen((open) => !open)}
            >
              <LuPlus size={22} />
            </button>
            <div className={`lunaComposer__moreMenu${moreOpen ? " is-open" : ""}`}>
              {attachButton}
              {emojiButton}
            </div>
          </div>
        ) : (
          <>
            {attachButton}
            {micButton}
            {emojiButton}
          </>
        )}
        <div className="lunaComposer__field">
          <textarea
            ref={textareaRef}
            dir="auto"
            aria-label={t("luna.placeholder")}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              growField(event.target);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit();
              }
            }}
            placeholder={t("luna.placeholder")}
            rows={1}
            maxLength={2000}
          />
        </div>
        {mobile ? micButton : null}
        {/* One element for both actions, so that the keyboard focus stays on it. */}
        <button
          className={`lunaComposer__send${canStop ? " is-stop" : ""}`}
          type="submit"
          disabled={
            !canStop && (sending || mutating || opening || transcribing || recording || (!text.trim() && !photo))
          }
          aria-disabled={stopping || undefined}
          aria-label={t(canStop ? "luna.stopGeneration" : "luna.send")}
          title={canStop ? t("luna.stopGeneration") : undefined}
          onClick={(event) => {
            // The second click of a double click must not hit the action that has just replaced the first one.
            const changed = performance.now() - sendingChangedAtRef.current < LUNA_DOUBLE_CLICK_MS;
            if (canStop || changed) event.preventDefault();
            if (canStop && !changed) void stopGeneration();
          }}
        >
          {canStop ? (
            <LuSquare size={16} fill="currentColor" aria-hidden="true" />
          ) : (
            <LuSend size={18} className="lunaComposer__sendIcon" />
          )}
        </button>
      </form>
    </>
  );
}

function LunaConfirm({ confirm, busy, onCancel, onConfirm }) {
  const { t } = useTranslation();
  if (!confirm) return null;
  const copy = {
    clear: {
      title: t("luna.clearChatTitle"),
      body: t("luna.clearChatBody"),
      action: t("luna.clearChatConfirm"),
    },
    delete: {
      title: t("luna.deleteChatTitle"),
      body: t("luna.deleteChatBody"),
      action: t("luna.deleteChatConfirm"),
    },
    newChat: {
      title: t("luna.newChatDraftTitle"),
      body: t("luna.newChatDraftBody"),
      action: t("luna.newChatConfirm"),
    },
  }[confirm.kind];
  if (!copy) return null;
  return (
    <div className="lunaConfirm" role="presentation" onClick={onCancel}>
      <div
        className="lunaConfirm__card"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="luna-confirm-title"
        aria-describedby="luna-confirm-body"
        onClick={(event) => event.stopPropagation()}
      >
        <p id="luna-confirm-title" className="lunaConfirm__title">
          {copy.title}
        </p>
        <p id="luna-confirm-body" className="lunaConfirm__body">
          {copy.body}
        </p>
        <div className="lunaConfirm__actions">
          <button type="button" onClick={onCancel} disabled={busy} autoFocus>
            {t("luna.cancel")}
          </button>
          <button
            type="button"
            className="lunaConfirm__danger"
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? t("luna.confirming") : copy.action}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Keeps Tab inside the top layer of the panel and puts the focus back when a layer closes. */
function usePanelFocus(panelRef, menuBtnRef, { sheet, confirm }) {
  const hadLayerRef = useRef(false);

  useEffect(() => {
    if (!panelRef.current?.contains(document.activeElement)) {
      panelRef.current?.focus({ preventScroll: true });
    }
  }, [panelRef]);

  const layer = confirm ? "confirm" : sheet;
  useEffect(() => {
    const panel = panelRef.current;
    if (!layer) {
      if (hadLayerRef.current && !panel?.contains(document.activeElement)) {
        menuBtnRef.current?.focus({ preventScroll: true });
      }
      hadLayerRef.current = false;
      return;
    }
    hadLayerRef.current = true;
    const root = panel?.querySelector(layer === "confirm" ? ".lunaConfirm" : ".lunaSheet");
    if (root && !root.contains(document.activeElement)) {
      root.querySelector('[aria-current="true"]:not([disabled]), .lunaSheet__close')?.focus({ preventScroll: true });
    }
  }, [layer, panelRef, menuBtnRef]);

  return (event) => {
    const panel = panelRef.current;
    // React also delivers events of the menu and the emoji picker, which are portals elsewhere in the page.
    if (event.key !== "Tab" || !panel?.contains(event.target)) return;
    const root = panel.querySelector(".lunaConfirm") ?? panel.querySelector(".lunaSheet") ?? panel;
    const items = [...root.querySelectorAll(FOCUSABLE)].filter((el) => el.getClientRects().length);
    if (!items.length) return;
    const at = items.indexOf(document.activeElement);
    const next = event.shiftKey ? (at <= 0 ? items.at(-1) : null) : at === items.length - 1 || at < 0 ? items[0] : null;
    if (!next) return;
    event.preventDefault();
    next.focus();
  };
}

function LunaPanel({ onClose }) {
  const { t, i18n } = useTranslation();
  // Only this panel mirrors: the page itself stays left-to-right in every language.
  const dir = getLocaleDirection(i18n.language);
  const panelRef = useRef(null);
  const appearance = useChosenAppearance();
  const demo = useLunaStore((s) => s.demo);
  const loading = useLunaStore((s) => s.loading);
  const mutating = useLunaStore((s) => s.mutating);
  const sending = useLunaStore((s) => s.sending);
  const assistantMode = useLunaAssistantMode();
  // The menu offers the chat actions only while the chat is on the screen.
  const supportsConversations = useLunaStore((s) => s.supportsConversations) && !assistantMode;
  const sheet = useLunaStore((s) => s.sheet);
  const confirm = useLunaStore((s) => s.confirm);
  const setSheet = useLunaStore((s) => s.setSheet);
  const requestNewChat = useLunaStore((s) => s.requestNewChat);
  const requestClear = useLunaStore((s) => s.requestClear);
  const cancelConfirm = useLunaStore((s) => s.cancelConfirm);
  const createConversation = useLunaStore((s) => s.createConversation);
  const clearConversation = useLunaStore((s) => s.clearConversation);
  const deleteConversation = useLunaStore((s) => s.deleteConversation);
  const [changing, setChanging] = useState(false);
  const canSearchAll = useLunaStore((s) => s.canSearchAll);
  const {
    anchorRef: menuBtnRef, menuRef, menuOpen, menuStyle, toggleMenu, closeMenu,
  } = useLunaMenu({ dir, height: 280 });
  const [paused, setPaused] = useState(() => {
    try {
      return localStorage.getItem(PAUSE_KEY) === "1";
    } catch {
      return false;
    }
  });
  useLunaKeyboardInset(true);
  const onPanelKeyDown = usePanelFocus(panelRef, menuBtnRef, { sheet, confirm });

  const showPause = !prefersReducedMotion();
  const togglePause = () => {
    const next = !paused;
    setPaused(next);
    try {
      if (next) localStorage.setItem(PAUSE_KEY, "1");
      else localStorage.removeItem(PAUSE_KEY);
    } catch {
      /* ignore */
    }
  };

  const runMenuAction = (action) => {
    closeMenu();
    action();
  };

  const menu = menuOpen
    ? createPortal(
        <div
          id="luna-menu-portal"
          ref={menuRef}
          className="lunaMenu"
          dir={dir}
          role="menu"
          aria-label={t("luna.moreActions")}
          style={menuStyle}
        >
          {supportsConversations ? (
            <>
              <button
                type="button"
                role="menuitem"
                className="lunaMenu__item"
                onClick={() => runMenuAction(requestNewChat)}
              >
                <LuMessageSquarePlus size={18} className="lunaMenu__icon" aria-hidden="true" />
                <span className="lunaMenu__label">{t("luna.newChat")}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="lunaMenu__item"
                onClick={() => runMenuAction(() => setSheet("history"))}
              >
                <LuHistory size={18} className="lunaMenu__icon" aria-hidden="true" />
                <span className="lunaMenu__label">{t("luna.history")}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="lunaMenu__item"
                onClick={() => runMenuAction(() => setSheet("search"))}
              >
                <LuSearch size={18} className="lunaMenu__icon" aria-hidden="true" />
                <span className="lunaMenu__label">{t("luna.search")}</span>
              </button>
              {canSearchAll ? (
                <button
                  type="button"
                  role="menuitem"
                  className="lunaMenu__item"
                  onClick={() => runMenuAction(() => setSheet("searchAll"))}
                >
                  <LuMessagesSquare size={18} className="lunaMenu__icon" aria-hidden="true" />
                  <span className="lunaMenu__label">{t("luna.searchAll")}</span>
                </button>
              ) : null}
            </>
          ) : null}
          <button
            type="button"
            role="menuitem"
            className="lunaMenu__item"
            onClick={() => runMenuAction(() => setChanging(true))}
          >
            <LuPalette size={18} className="lunaMenu__icon" aria-hidden="true" />
            <span className="lunaMenu__label">{t("luna.changeLook")}</span>
          </button>
          {showPause ? (
            <button
              type="button"
              role="menuitem"
              className="lunaMenu__item"
              onClick={() => runMenuAction(togglePause)}
            >
              {paused ? (
                <LuPlay size={18} className="lunaMenu__icon" aria-hidden="true" />
              ) : (
                <LuPause size={18} className="lunaMenu__icon" aria-hidden="true" />
              )}
              <span className="lunaMenu__label">
                {t(paused ? "luna.resumeAnimation" : "luna.pauseAnimation")}
              </span>
            </button>
          ) : null}
          {supportsConversations ? (
            <>
              <div className="lunaMenu__sep" role="separator" />
              <button
                type="button"
                role="menuitem"
                className="lunaMenu__item lunaMenu__item--danger"
                onClick={() => runMenuAction(requestClear)}
              >
                <LuTrash2 size={18} className="lunaMenu__icon" aria-hidden="true" />
                <span className="lunaMenu__label">{t("luna.clearChat")}</span>
              </button>
            </>
          ) : null}
        </div>,
        document.body,
      )
    : null;

  const onConfirm = () => {
    if (!confirm) return;
    if (confirm.kind === "clear") void clearConversation();
    else if (confirm.kind === "delete") void deleteConversation(confirm.conversationId);
    else if (confirm.kind === "newChat") void createConversation();
  };

  return (
    <>
    <div className="lunaPageCover" aria-hidden="true" />
    <div className="lunaOverlay" onClick={onClose} role="presentation">
      <aside
        ref={panelRef}
        tabIndex={-1}
        dir={dir}
        onKeyDown={onPanelKeyDown}
        className={`lunaPanel${paused ? " is-paused" : ""}`}
        role="dialog"
        aria-label={t("luna.name")}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="lunaPanel__head">
          <img className="lunaPanel__headAvatar" src={lunaFabAvatarSrc(appearance)} alt="" />
          <div className="lunaPanel__titles">
            <span className="lunaPanel__name">{t("luna.name")}</span>
            <span className="lunaPanel__sub">{t("luna.subtitle")}</span>
          </div>
          {appearance ? (
            <div className="lunaPanel__menuWrap">
              <button
                ref={menuBtnRef}
                type="button"
                className="lunaPanel__menu"
                aria-label={t("luna.moreActions")}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-controls="luna-menu-portal"
                onClick={toggleMenu}
              >
                ···
              </button>
              {menu}
            </div>
          ) : null}
          <button type="button" className="lunaPanel__iconBtn" onClick={onClose} aria-label={t("luna.close")}>
            <LuX size={22} />
          </button>
        </header>
        {demo && !assistantMode ? <p className="lunaDemo">{t("luna.demoBanner")}</p> : null}
        {appearance && !changing ? <LunaModeSwitch /> : null}
        {loading && !appearance && !supportsConversations ? (
          <p className="lunaEmpty">{t("common.loading")}</p>
        ) : !appearance || changing ? (
          <LunaPicker
            current={appearance}
            onPicked={() => setChanging(false)}
            onCancel={appearance ? () => setChanging(false) : undefined}
          />
        ) : assistantMode ? (
          <LunaAssistant appearance={appearance} />
        ) : (
          <LunaThread paused={paused} dir={dir} />
        )}
        {sheet === "history" ? <LunaHistorySheet dir={dir} /> : null}
        {sheet === "searchAll" ? <LunaSearchAllSheet /> : null}
        {sheet === "search" ? <LunaSearchSheet /> : null}
        {confirm?.kind === "rename" ? (
          <LunaRename key={confirm.conversationId} conversationId={confirm.conversationId} />
        ) : null}
        <LunaConfirm
          confirm={confirm}
          busy={mutating || sending}
          onCancel={cancelConfirm}
          onConfirm={onConfirm}
        />
      </aside>
    </div>
    </>
  );
}

export default LunaPanel;
