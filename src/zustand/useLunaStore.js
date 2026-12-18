import { create } from "zustand";
import { dedupeAsync } from "../utils/dedupeAsync";
import { lunaApi } from "../services/lunaApi";
import {
  applyLunaSession,
  broadcastLunaSync,
  hasUnsentDraft,
  readStoredConversationId,
  writeStoredConversationId,
} from "../utils/lunaConversations";
import { getLunaErrorMeta } from "../utils/getApiErrorMessage";
import { AUTH_SESSION_CLEARED_EVENT } from "../services/api";
import { useAuthStore } from "./useAuthStore";

function nonce() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isMissingConversation(error) {
  return error?.response?.data?.code === "LUNA_CONVERSATION_NOT_FOUND";
}

/** Latest load() wins; stale HTTP responses must not overwrite state. */
let lunaLoadGeneration = 0;

/** Bumped on logout / account switch: an in-flight request of the old session must not write here. */
let lunaSessionEpoch = 0;

const SEARCH_DEBOUNCE_MS = 300;
/** Latest search wins; bumped on every keystroke and when the sheet closes. */
let searchGeneration = 0;

/** A turn the user can still retry: a refresh must not drop it from the screen. */
function hasRetryableTurn({ error, messages }) {
  return Boolean(error) && messages.some((m) => m.failed);
}

function revokeBlobUrl(url) {
  if (typeof url === "string" && url.startsWith("blob:")) URL.revokeObjectURL(url);
}

async function fetchLunaSession(requested, ownerUserId) {
  const key = `luna:session:${ownerUserId ?? "guest"}:${requested || "default"}`;
  return dedupeAsync(key, async () => {
    try {
      return await lunaApi.getSession(requested || undefined);
    } catch (error) {
      if (requested && isMissingConversation(error)) {
        writeStoredConversationId(null);
        return lunaApi.getSession();
      }
      throw error;
    }
  });
}

export const useLunaStore = create((set, get) => ({
  isOpen: false,
  appearance: null,
  demo: false,
  messages: [],
  conversations: [],
  conversationId: null,
  supportsConversations: false,
  loading: false,
  /** The last session load failed: "try again" must reload, there is no message to resend. */
  loadFailed: false,
  sending: false,
  mutating: false,
  error: null,
  errorMeta: null,
  lastNonce: null,
  lastText: null,
  lastImage: null,
  greetingPlayed: false,
  sheet: null,
  confirm: null,
  searchQuery: "",
  searchResults: [],
  searching: false,
  searchError: null,
  highlightMessageId: null,
  draftText: "",
  draftHasPhoto: false,
  draftEpoch: 0,

  resetSession() {
    lunaLoadGeneration += 1;
    lunaSessionEpoch += 1;
    searchGeneration += 1;
    writeStoredConversationId(null);
    set({
      isOpen: false,
      appearance: null,
      demo: false,
      messages: [],
      conversations: [],
      conversationId: null,
      supportsConversations: false,
      loading: false,
      loadFailed: false,
      sending: false,
      mutating: false,
      error: null,
      errorMeta: null,
      lastNonce: null,
      lastText: null,
      lastImage: null,
      greetingPlayed: false,
      sheet: null,
      confirm: null,
      searchQuery: "",
      searchResults: [],
      searching: false,
      searchError: null,
      highlightMessageId: null,
      draftText: "",
      draftHasPhoto: false,
      draftEpoch: 0,
    });
  },

  setDraft(text, hasPhoto) {
    set({ draftText: String(text ?? ""), draftHasPhoto: Boolean(hasPhoto) });
  },
  setSheet(sheet) {
    searchGeneration += 1;
    set({
      sheet,
      searchQuery: "",
      searchResults: [],
      searching: false,
      searchError: null,
      highlightMessageId: null,
    });
    if (sheet === "history" || sheet === "search") {
      void get().load(get().conversationId);
    }
  },
  askConfirm(confirm) {
    set({ confirm });
  },
  cancelConfirm() {
    set({ confirm: null });
  },
  requestNewChat() {
    const { supportsConversations, draftText, draftHasPhoto } = get();
    if (!supportsConversations) return;
    if (hasUnsentDraft(draftText, draftHasPhoto)) {
      set({ confirm: { kind: "newChat" }, sheet: null });
      return;
    }
    void get().createConversation();
  },
  requestClear() {
    if (!get().conversationId) return;
    set({ confirm: { kind: "clear" }, sheet: null });
  },
  requestDelete(conversationId) {
    const id = conversationId || get().conversationId;
    if (!id) return;
    set({ confirm: { kind: "delete", conversationId: id } });
  },

  open() {
    set({ isOpen: true });
    void get().load();
  },
  close() {
    searchGeneration += 1;
    set({
      isOpen: false,
      sheet: null,
      confirm: null,
      searchQuery: "",
      searchResults: [],
      searching: false,
      searchError: null,
    });
  },
  async load(conversationId) {
    if (get().sending) return;
    const ownerUserId = useAuthStore.getState().user?.id ?? null;
    if (!ownerUserId) return;
    const requested =
      conversationId || get().conversationId || readStoredConversationId();
    const generation = ++lunaLoadGeneration;
    const keepTurns = () => requested === get().conversationId && hasRetryableTurn(get());
    set(keepTurns() ? { loading: true } : { loading: true, loadFailed: false, error: null, errorMeta: null });
    try {
      const session = await fetchLunaSession(requested, ownerUserId);
      if (generation !== lunaLoadGeneration) return;
      if (useAuthStore.getState().user?.id !== ownerUserId) return;
      if (get().sending) {
        set({ loading: false });
        return;
      }
      // A deleted thread falls back to another one: then nothing of the old thread may stay.
      const sameThread = (session?.conversation?.id ?? null) === get().conversationId;
      const kept =
        sameThread && keepTurns() ? { messages: get().messages } : { error: null, errorMeta: null };
      set({
        ...applyLunaSession(session),
        ...kept,
        loading: false,
      });
    } catch (error) {
      if (generation !== lunaLoadGeneration) return;
      if (useAuthStore.getState().user?.id !== ownerUserId) return;
      set(keepTurns() ? { loading: false } : { loading: false, loadFailed: true, error, errorMeta: null });
    }
  },
  async chooseAppearance(appearance) {
    const epoch = lunaSessionEpoch;
    set({ loading: true, error: null });
    try {
      const session = await lunaApi.setAppearance(
        appearance,
        get().conversationId || undefined,
      );
      if (epoch !== lunaSessionEpoch) return;
      const messages = session.messages ?? [];
      set({
        ...applyLunaSession(session),
        loading: false,
        greetingPlayed: messages.length === 0 ? false : get().greetingPlayed,
      });
    } catch (error) {
      if (epoch !== lunaSessionEpoch) return;
      set({ loading: false, error });
      throw error;
    }
  },
  async createConversation() {
    if (!get().supportsConversations || get().mutating || get().sending) return;
    const epoch = lunaSessionEpoch;
    set({ mutating: true, error: null, confirm: null, sheet: null });
    try {
      const session = await lunaApi.createConversation();
      if (epoch !== lunaSessionEpoch) return;
      set({
        ...applyLunaSession(session),
        mutating: false,
        greetingPlayed: false,
        draftEpoch: get().draftEpoch + 1,
      });
      broadcastLunaSync({ type: "list" });
    } catch (error) {
      if (epoch !== lunaSessionEpoch) return;
      set({ mutating: false, error });
    }
  },
  async openConversation(id) {
    if (!id || get().sending) return;
    const same = id === get().conversationId;
    set({
      sheet: null,
      confirm: null,
      ...(same ? {} : { draftEpoch: get().draftEpoch + 1 }),
    });
    await get().load(id);
  },
  async clearConversation() {
    const id = get().conversationId;
    if (!id || get().mutating || get().sending) return;
    const epoch = lunaSessionEpoch;
    set({ mutating: true, error: null, confirm: null });
    try {
      const session = await lunaApi.clearConversation(id);
      if (epoch !== lunaSessionEpoch) return;
      set({
        ...applyLunaSession(session),
        mutating: false,
        greetingPlayed: false,
        draftEpoch: get().draftEpoch + 1,
      });
      broadcastLunaSync({ type: "conversation", conversationId: id });
    } catch (error) {
      if (epoch !== lunaSessionEpoch) return;
      set({ mutating: false, error });
    }
  },
  async deleteConversation(id) {
    const target = id || get().conversationId;
    if (!target || get().mutating || get().sending) return;
    const epoch = lunaSessionEpoch;
    set({ mutating: true, error: null, confirm: null, sheet: null });
    try {
      const session = await lunaApi.deleteConversation(target);
      if (epoch !== lunaSessionEpoch) return;
      set({
        ...applyLunaSession(session),
        mutating: false,
        greetingPlayed: session.messages?.length ? get().greetingPlayed : false,
        draftEpoch: get().draftEpoch + 1,
      });
      if (!session.conversation) writeStoredConversationId(null);
      broadcastLunaSync({ type: "deleted", conversationId: target });
    } catch (error) {
      if (epoch !== lunaSessionEpoch) return;
      set({ mutating: false, error });
    }
  },
  async search(q) {
    const id = get().conversationId;
    if (!id) return;
    const query = String(q ?? "").trim();
    const generation = ++searchGeneration;
    if (!query) {
      set({ searchQuery: q, searchResults: [], searching: false, searchError: null });
      return;
    }
    set({ searchQuery: q, searching: true, searchError: null });
    await new Promise((resolve) => setTimeout(resolve, SEARCH_DEBOUNCE_MS));
    if (generation !== searchGeneration) return;
    try {
      const result = await lunaApi.searchConversation(id, query);
      if (generation !== searchGeneration) return;
      set({ searchResults: result.messages ?? [], searching: false });
    } catch (error) {
      if (generation !== searchGeneration) return;
      set({ searching: false, searchError: error });
    }
  },
  jumpToMessage(id) {
    get().setSheet(null);
    set({ highlightMessageId: id });
  },
  async send(text, imageFile) {
    const trimmed = String(text ?? "").trim();
    if ((!trimmed && !imageFile) || get().sending || get().mutating) return;
    const epoch = lunaSessionEpoch;
    const clientNonce = nonce();
    // Before the first session response the tab still knows which thread was open.
    const conversationId = get().conversationId || readStoredConversationId();
    const optimistic = {
      id: `tmp-${clientNonce}`,
      role: "user",
      text: trimmed,
      stickerId: null,
      appearance: get().appearance,
      imageUrl: imageFile ? URL.createObjectURL(imageFile) : null,
      inputKind: imageFile ? "IMAGE" : "TEXT",
      createdAt: new Date().toISOString(),
      pending: true,
    };
    set({
      sending: true,
      error: null,
      errorMeta: null,
      lastNonce: clientNonce,
      lastText: trimmed,
      lastImage: imageFile || null,
      highlightMessageId: null,
      messages: [...get().messages, optimistic],
    });
    try {
      const result = await lunaApi.sendMessage({
        text: trimmed,
        clientNonce,
        imageFile,
        conversationId: conversationId || undefined,
      });
      if (epoch !== lunaSessionEpoch) return;
      revokeBlobUrl(optimistic.imageUrl);
      set((state) => {
        const withoutTemp = state.messages.filter((m) => m.id !== optimistic.id);
        const next = [...withoutTemp];
        if (result.userMessage) next.push(result.userMessage);
        if (result.assistantMessage) next.push(result.assistantMessage);
        return {
          sending: false,
          demo: Boolean(result.demo),
          conversationId: result.conversationId || state.conversationId,
          messages: next,
        };
      });
      if (result.conversationId) writeStoredConversationId(result.conversationId);
      broadcastLunaSync({
        type: "conversation",
        conversationId: result.conversationId || conversationId,
      });
      // Sent before the history arrived (slow network): that load was skipped, fetch it now.
      if (!get().supportsConversations) void get().load(result.conversationId);
    } catch (error) {
      if (epoch !== lunaSessionEpoch) return;
      set((state) => ({
        sending: false,
        error,
        errorMeta: getLunaErrorMeta(error),
        messages: state.messages.map((m) =>
          m.id === optimistic.id ? { ...m, pending: false, failed: true } : m,
        ),
      }));
    }
  },
  async retry() {
    const { lastText, lastNonce, lastImage, messages, sending } = get();
    if (sending) return;
    const turnId = `tmp-${lastNonce}`;
    const turn = messages.find((m) => m.id === turnId && m.failed);
    if (!turn) {
      // The error came from loading the session, not from a message.
      await get().load();
      return;
    }
    const epoch = lunaSessionEpoch;
    const conversationId = get().conversationId || readStoredConversationId();
    set({
      sending: true,
      error: null,
      errorMeta: null,
      messages: messages.map((m) =>
        m.id === turnId ? { ...m, failed: false, pending: true } : m,
      ),
    });
    try {
      const result = await lunaApi.sendMessage({
        text: lastText,
        clientNonce: lastNonce,
        imageFile: lastImage || undefined,
        conversationId: conversationId || undefined,
      });
      if (epoch !== lunaSessionEpoch) return;
      revokeBlobUrl(turn.imageUrl);
      set((state) => {
        const cleaned = state.messages.filter((m) => m.id !== turnId);
        const next = [...cleaned];
        if (result.userMessage && !next.some((m) => m.id === result.userMessage.id)) {
          next.push(result.userMessage);
        }
        if (
          result.assistantMessage &&
          !next.some((m) => m.id === result.assistantMessage.id)
        ) {
          next.push(result.assistantMessage);
        }
        return {
          sending: false,
          demo: Boolean(result.demo),
          conversationId: result.conversationId || state.conversationId,
          messages: next,
        };
      });
      if (result.conversationId) writeStoredConversationId(result.conversationId);
      broadcastLunaSync({
        type: "conversation",
        conversationId: result.conversationId || conversationId,
      });
    } catch (error) {
      if (epoch !== lunaSessionEpoch) return;
      set((state) => ({
        sending: false,
        error,
        errorMeta: getLunaErrorMeta(error),
        messages: state.messages.map((m) =>
          m.id === turnId ? { ...m, pending: false, failed: true } : m,
        ),
      }));
    }
  },
  clearError() {
    set({ error: null, errorMeta: null });
  },
  markGreetingPlayed() {
    set({ greetingPlayed: true });
  },
}));

if (typeof window !== "undefined") {
  window.addEventListener(AUTH_SESSION_CLEARED_EVENT, () => {
    useLunaStore.getState().resetSession();
  });
}
