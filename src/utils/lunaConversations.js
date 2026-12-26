import { normalizeLunaAppearance } from "./lunaAssets.js";

export const LUNA_CONVERSATION_STORAGE_KEY = "lunmeyo.luna.activeConversation";
/** Whole characters, like on the server. */
export const LUNA_TITLE_MAX = 80;
export const LUNA_SYNC_CHANNEL = "lunmeyo.luna.sync";
export const LUNA_SYNC_STORAGE_KEY = "lunmeyo.luna.syncEvent";

export function supportsLunaConversations(session) {
  return Array.isArray(session?.conversations);
}

export function readStoredConversationId() {
  try {
    return sessionStorage.getItem(LUNA_CONVERSATION_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

export function writeStoredConversationId(id) {
  try {
    if (id) sessionStorage.setItem(LUNA_CONVERSATION_STORAGE_KEY, id);
    else sessionStorage.removeItem(LUNA_CONVERSATION_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function conversationDisplayTitle(conversation, untitled = "New chat") {
  const title = String(conversation?.title ?? "").trim();
  if (title) return title;
  const preview = String(conversation?.preview ?? "").trim();
  if (preview) return preview;
  return untitled;
}

export function hasUnsentDraft(text, hasPhoto) {
  return Boolean(String(text ?? "").trim() || hasPhoto);
}

/** Very old browsers cannot read an answer in parts: they get it whole, as before. */
function canReadStreams() {
  return (
    typeof ReadableStream === "function" &&
    typeof TextDecoder === "function" &&
    typeof Response === "function" &&
    "body" in Response.prototype
  );
}

export function applyLunaSession(session, extra = {}) {
  const supports = supportsLunaConversations(session);
  const conversation = session?.conversation ?? null;
  if (conversation?.id) writeStoredConversationId(conversation.id);
  else if (supports && !conversation) writeStoredConversationId(null);
  return {
    appearance: normalizeLunaAppearance(session?.appearance),
    demo: Boolean(session?.demo),
    quota: session?.quota ?? null,
    aiConsent: session?.aiConsent ?? null,
    chatEnabled: session?.chatEnabled !== false,
    messages: session?.messages ?? [],
    conversations: supports ? session.conversations : [],
    conversationId: conversation?.id ?? null,
    supportsConversations: supports,
    // An older server does not list its features: then the actions are not shown at all.
    canRename: supports && session.features?.renameConversation === true,
    canSearchAll: supports && session.features?.globalSearch === true,
    canStream: supports && session.features?.streaming === true && canReadStreams(),
    canStop: supports && session.features?.stopGeneration === true,
    canReport: supports && session.features?.reportAnswer === true,
    ...extra,
  };
}

/** Marks this tab's own events: BroadcastChannel also delivers them to other channels of the same page. */
const TAB_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

export function broadcastLunaSync(event) {
  const payload = { ...event, from: TAB_ID };
  try {
    const channel = new BroadcastChannel(LUNA_SYNC_CHANNEL);
    channel.postMessage(payload);
    channel.close();
  } catch {
    /* ignore */
  }
  try {
    localStorage.setItem(
      LUNA_SYNC_STORAGE_KEY,
      JSON.stringify({ ...payload, t: Date.now() }),
    );
  } catch {
    /* ignore */
  }
}

export function bindLunaTabSync(getState) {
  if (typeof window === "undefined") return () => {};

  const onEvent = (payload) => {
    if (!payload?.type || payload.from === TAB_ID) return;
    const state = getState();
    if (!state?.isOpen || state.sending || typeof state.load !== "function") return;
    if (payload.type === "deleted") {
      void state.load(
        payload.conversationId === state.conversationId
          ? undefined
          : state.conversationId,
      );
      return;
    }
    if (
      payload.type === "conversation" &&
      payload.conversationId &&
      payload.conversationId !== state.conversationId
    ) {
      void state.load(state.conversationId);
      return;
    }
    void state.load(state.conversationId);
  };

  let channel = null;
  try {
    channel = new BroadcastChannel(LUNA_SYNC_CHANNEL);
    channel.onmessage = (event) => onEvent(event.data);
  } catch {
    channel = null;
  }

  const onStorage = (event) => {
    if (event.key !== LUNA_SYNC_STORAGE_KEY || !event.newValue) return;
    try {
      onEvent(JSON.parse(event.newValue));
    } catch {
      /* ignore */
    }
  };
  const onVisible = () => {
    if (document.visibilityState !== "visible") return;
    const state = getState();
    if (state?.isOpen && !state.sending) void state.load(state.conversationId);
  };

  window.addEventListener("storage", onStorage);
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    try {
      channel?.close();
    } catch {
      /* ignore */
    }
    window.removeEventListener("storage", onStorage);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
