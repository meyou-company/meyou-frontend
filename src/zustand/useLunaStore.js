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
import { LUNA_AI_CONSENT_TEXT_VERSION, refusedConsent } from "../utils/lunaAiConsent";
import { normalizeLunaAppearance } from "../utils/lunaAssets";
import { getLunaErrorMeta } from "../utils/getApiErrorMessage";
import { AUTH_SESSION_CLEARED_EVENT } from "../services/api";
import { useAuthStore } from "./useAuthStore";
import { isLunaTurnStopped, isUnknownRoute, runLunaTurn } from "./lunaTurn";

function nonce() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Text and photo typed but not sent, by conversation. Kept in memory only and dropped on logout. */
const draftKey = (conversationId) => conversationId ?? "";

function withDraft(drafts, conversationId, draft) {
  const next = { ...drafts };
  if (draft && hasUnsentDraft(draft.text, draft.photo)) next[draftKey(conversationId)] = draft;
  else delete next[draftKey(conversationId)];
  if (conversationId) delete next[draftKey(null)]; // typed before the first answer, now has its conversation
  return next;
}

/** A photo link lives 10-15 minutes. One automatic renewal per photo in this time; after that only by hand. */
const PHOTO_RENEW_WINDOW_MS = 5 * 60 * 1000;
const photoRenewedAt = new Map();
let photoRenewal = null;

function isMissingConversation(error) {
  return error?.response?.data?.code === "LUNA_CONVERSATION_NOT_FOUND";
}

/** Latest load() wins; stale HTTP responses must not overwrite state. */
let lunaLoadGeneration = 0;

/** Bumped on logout / account switch: an in-flight request of the old session must not write here. */
let lunaSessionEpoch = 0;

const SEARCH_DEBOUNCE_MS = 300;
/** Same rule as on the server; one emoji is enough. */
export const SEARCH_ALL_MIN = 2;
/** Latest opening of a found message wins. */
let foundGeneration = 0;
/** Part of the key of a session request: an answer from before a rename must not bring the old title back. */
let renameCount = 0;
/** The same for the consent: an answer from before a decision must not bring the old state back. */
let consentCount = 0;
/** Latest search wins; bumped on every keystroke and when the sheet closes. */
let searchGeneration = 0;

/** Search in all conversations: every change of the text cancels the previous request. */
let searchAllAbort = null;
const NO_SEARCH_ALL = { query: "", items: [], nextCursor: null, searching: false, loadingMore: false, error: null };

function cancelSearchAll() {
  searchAllAbort?.abort();
  searchAllAbort = null;
}

/** The connection of the answer that is being written. Closing it does not stop the answer. */
let turnAbort = null;
const NO_TEXT = { text: "", stopping: false, recovering: false, note: null };
const LIVE_TEXT_MS = 50;

/** Words arrive faster than they can be drawn: passes the text on at most every 50 ms. */
function liveTextWriter(show) {
  let text = "";
  let timer = null;
  const flush = () => {
    clearTimeout(timer);
    timer = null;
    if (text) show(text);
  };
  return {
    add(part) {
      const first = !text;
      text += part;
      if (first) flush();
      else timer ??= setTimeout(flush, LIVE_TEXT_MS);
    },
    flush,
    cancel: () => clearTimeout(timer),
  };
}

/** A turn the user can still retry: a refresh must not drop it from the screen. */
function hasRetryableTurn({ error, messages }) {
  return Boolean(error) && messages.some((m) => m.failed);
}

function revokeBlobUrl(url) {
  if (typeof url === "string" && url.startsWith("blob:")) URL.revokeObjectURL(url);
}

async function fetchLunaSession(requested, ownerUserId) {
  const key = `luna:session:${ownerUserId ?? "guest"}:${requested || "default"}:${renameCount}:${consentCount}`;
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
  /** Message limits of the chat as the server says them. They have nothing to do with Luna Credits. */
  quota: null,
  /** Consent to send the chat to the AI provider, as the server says it; null when the server does not ask for one. */
  aiConsent: null,
  consentBusy: false,
  consentError: null,
  /** False while the chat is switched off on the server; an older server does not say it. */
  chatEnabled: true,
  /** The answer that is being reported. */
  reportMessageId: null,
  messages: [],
  conversations: [],
  conversationId: null,
  supportsConversations: false,
  canRename: false,
  canSearchAll: false,
  canStream: false,
  canStop: false,
  canReport: false,
  /** The answer that is being written: `clientNonce`, `text`, `stopping`, `recovering`, `note` (a text key). */
  live: null,
  searchAll: NO_SEARCH_ALL,
  /** Part of a conversation around a found old message, shown instead of its latest messages. */
  found: null,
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
  drafts: {},
  /** Conversation being opened; the previous one is still in `conversationId` until it arrives. */
  openingId: null,

  resetSession() {
    photoRenewedAt.clear();
    photoRenewal = null;
    lunaLoadGeneration += 1;
    lunaSessionEpoch += 1;
    searchGeneration += 1;
    foundGeneration += 1;
    cancelSearchAll();
    turnAbort?.abort();
    turnAbort = null;
    writeStoredConversationId(null);
    set({
      isOpen: false,
      appearance: null,
      demo: false,
      quota: null,
      aiConsent: null,
      consentBusy: false,
      consentError: null,
      chatEnabled: true,
      reportMessageId: null,
      messages: [],
      conversations: [],
      conversationId: null,
      supportsConversations: false,
      canRename: false,
      canSearchAll: false,
      canStream: false,
      canStop: false,
      canReport: false,
      live: null,
      searchAll: NO_SEARCH_ALL,
      found: null,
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
      drafts: {},
      openingId: null,
    });
  },

  setDraft(text, photo) {
    const draft = { text: String(text ?? ""), photo: photo || null };
    set((state) => ({
      draftText: draft.text,
      draftHasPhoto: Boolean(photo),
      drafts: withDraft(state.drafts, state.conversationId, draft),
    }));
  },
  readDraft() {
    const { drafts, conversationId } = get();
    return drafts[draftKey(conversationId)] ?? { text: "", photo: null };
  },
  setSheet(sheet) {
    searchGeneration += 1;
    cancelSearchAll();
    set({
      sheet,
      searchAll: NO_SEARCH_ALL,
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

  requestRename(conversationId) {
    if (!conversationId || !get().canRename) return;
    set({ confirm: { kind: "rename", conversationId } });
  },

  open() {
    set({ isOpen: true, consentError: null });
    void get().load();
  },
  close() {
    searchGeneration += 1;
    foundGeneration += 1;
    cancelSearchAll();
    set({
      searchAll: NO_SEARCH_ALL,
      found: null,
      highlightMessageId: null,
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
    // A background refresh must not cancel the conversation the user has just chosen.
    const requested =
      get().openingId || conversationId || get().conversationId || readStoredConversationId();
    const generation = ++lunaLoadGeneration;
    const consentAt = consentCount;
    const keepTurns = () => requested === get().conversationId && hasRetryableTurn(get());
    set(keepTurns() ? { loading: true } : { loading: true, loadFailed: false, error: null, errorMeta: null });
    try {
      const session = await fetchLunaSession(requested, ownerUserId);
      if (generation !== lunaLoadGeneration) return;
      if (useAuthStore.getState().user?.id !== ownerUserId) return;
      if (get().sending) {
        set({ loading: false, openingId: null });
        return;
      }
      const openedId = session?.conversation?.id ?? null;
      // The thread was deleted elsewhere: what was typed there moves to the one shown instead.
      const orphan =
        requested && openedId && openedId !== requested && !get().drafts[openedId]
          ? get().drafts[requested]
          : null;
      // A deleted thread falls back to another one: then nothing of the old thread may stay.
      const sameThread = (session?.conversation?.id ?? null) === get().conversationId;
      const kept =
        sameThread && keepTurns() ? { messages: get().messages } : { error: null, errorMeta: null };
      set({
        ...applyLunaSession(session),
        ...(consentAt === consentCount ? {} : { aiConsent: get().aiConsent }),
        ...kept,
        ...(orphan ? { drafts: withDraft(withDraft(get().drafts, requested), openedId, orphan) } : {}),
        loading: false,
        openingId: null,
      });
    } catch (error) {
      if (generation !== lunaLoadGeneration) return;
      if (useAuthStore.getState().user?.id !== ownerUserId) return;
      const still = keepTurns();
      set({
        loading: false,
        openingId: null,
        ...(still ? {} : { loadFailed: true, error, errorMeta: null }),
      });
    }
  },
  /** For the privacy settings, where the chat itself is not loaded. */
  async loadAiConsent() {
    const epoch = lunaSessionEpoch;
    const consentAt = consentCount;
    const isCurrent = () => epoch === lunaSessionEpoch && consentAt === consentCount;
    set({ consentError: null });
    try {
      const aiConsent = await lunaApi.getAiConsent();
      if (isCurrent()) set({ aiConsent });
    } catch (error) {
      if (isCurrent()) set(isUnknownRoute(error) ? { aiConsent: null } : { consentError: error });
    }
  },
  grantAiConsent() {
    return get().decideAiConsent(() => lunaApi.grantAiConsent(LUNA_AI_CONSENT_TEXT_VERSION));
  },
  revokeAiConsent() {
    return get().decideAiConsent(() => lunaApi.revokeAiConsent());
  },
  /** Resolves with true only when the server has saved the decision. */
  async decideAiConsent(request) {
    if (get().consentBusy) return false;
    const epoch = lunaSessionEpoch;
    set({ consentBusy: true, consentError: null });
    try {
      const aiConsent = await request();
      if (epoch !== lunaSessionEpoch) return false;
      consentCount += 1;
      set({ aiConsent, consentBusy: false });
      broadcastLunaSync({ type: "list" });
      return true;
    } catch (error) {
      if (epoch !== lunaSessionEpoch) return false;
      get().noteConsentRefusal(error);
      set({ consentBusy: false, consentError: error });
      return false;
    }
  },
  /**
   * The consent was withdrawn on another device, its text has changed, or the chat was switched off on the server: nothing
   * was sent or charged. True when `error` was one of these.
   */
  noteConsentRefusal(error) {
    if (error?.response?.data?.code === "LUNA_CHAT_DISABLED") {
      set({ chatEnabled: false });
      return true;
    }
    const aiConsent = refusedConsent(error, get().aiConsent);
    if (!aiConsent) return false;
    consentCount += 1;
    set({ aiConsent });
    return true;
  },
  reportAnswer(messageId) {
    set({ reportMessageId: messageId });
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
      // A refresh that started earlier must not bring the old character back.
      if (!get().openingId) lunaLoadGeneration += 1;
      if (get().sending || hasRetryableTurn(get())) {
        // The session does not know the message that is on its way, and may be about another conversation.
        set({ appearance: normalizeLunaAppearance(session.appearance), loading: false });
        return;
      }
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
    if (!get().supportsConversations || get().mutating || get().sending || get().openingId) return;
    const epoch = lunaSessionEpoch;
    const previousId = get().conversationId;
    foundGeneration += 1;
    set({ mutating: true, error: null, confirm: null, sheet: null, found: null });
    try {
      const session = await lunaApi.createConversation();
      if (epoch !== lunaSessionEpoch) return;
      // The API gives back an empty conversation when there is one: it may be the very same.
      const same = session.conversation?.id === previousId;
      set({
        ...(same ? { drafts: withDraft(get().drafts, previousId) } : {}),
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
    if (!id || get().sending || get().mutating) return;
    foundGeneration += 1;
    cancelSearchAll();
    set({
      searchAll: NO_SEARCH_ALL,
      found: null,
      sheet: null,
      confirm: null,
      openingId: id === get().conversationId ? null : id,
    });
    await get().load(id);
  },
  /** Rejects on failure: the dialog stays open and shows why. */
  async renameConversation(id, title) {
    const epoch = lunaSessionEpoch;
    try {
      const { conversation } = await lunaApi.renameConversation(id, title);
      if (epoch !== lunaSessionEpoch) return;
      renameCount += 1;
      set((state) => ({
        conversations: state.conversations.map((item) =>
          item.id === id ? { ...item, title: conversation.title } : item,
        ),
      }));
      // A list requested before the rename may still arrive with the old title.
      if (get().loading && !get().openingId) void get().load(get().conversationId);
      broadcastLunaSync({ type: "list" });
    } catch (error) {
      if (epoch !== lunaSessionEpoch) return;
      if (isMissingConversation(error)) void get().load(get().conversationId);
      else if (isUnknownRoute(error)) set({ canRename: false });
      throw error;
    }
  },
  async clearConversation() {
    const id = get().conversationId;
    if (!id || get().mutating || get().sending || get().openingId) return;
    const epoch = lunaSessionEpoch;
    set({ mutating: true, error: null, confirm: null });
    try {
      const session = await lunaApi.clearConversation(id);
      if (epoch !== lunaSessionEpoch) return;
      set({
        ...applyLunaSession(session),
        mutating: false,
        found: null,
        greetingPlayed: false,
        drafts: withDraft(get().drafts, id),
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
    if (!target || get().mutating || get().sending || get().openingId) return;
    const epoch = lunaSessionEpoch;
    const current = get().conversationId;
    set({ mutating: true, error: null, confirm: null, ...(target === current ? { sheet: null } : {}) });
    try {
      const session = await lunaApi.deleteConversation(target);
      if (epoch !== lunaSessionEpoch) return;
      set({ drafts: withDraft(get().drafts, target) });
      if (target !== current && session.conversations?.some((item) => item.id === current)) {
        // The answer opens the newest conversation; the user only tidied the list and stays where they were.
        set({ conversations: session.conversations, mutating: false });
        broadcastLunaSync({ type: "deleted", conversationId: target });
        return;
      }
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
  clearHighlight() {
    set({ highlightMessageId: null });
  },
  /** Search in every conversation. `more` adds the next page. */
  async runSearchAll(text, { more = false } = {}) {
    const before = get().searchAll;
    if (more && (!before.nextCursor || before.loadingMore || before.searching)) return;
    cancelSearchAll();
    const query = more ? before.query : String(text ?? "");
    const q = query.trim();
    if (q.length < SEARCH_ALL_MIN) {
      set({ searchAll: { ...NO_SEARCH_ALL, query } });
      return;
    }
    const abort = new AbortController();
    searchAllAbort = abort;
    set({
      searchAll: more
        ? { ...before, loadingMore: true, error: null }
        : { ...before, query, nextCursor: null, searching: true, loadingMore: false, error: null },
    });
    if (!more) {
      await new Promise((resolve) => setTimeout(resolve, SEARCH_DEBOUNCE_MS));
      if (abort.signal.aborted) return;
    }
    try {
      const page = await lunaApi.searchAll({
        q,
        cursor: more ? before.nextCursor : undefined,
        signal: abort.signal,
      });
      if (abort.signal.aborted) return;
      const key = (item) => item.messageId ?? item.conversationId;
      const old = more ? before.items : [];
      const seen = new Set(old.map(key));
      set({
        searchAll: {
          ...NO_SEARCH_ALL,
          query,
          items: [...old, ...(page.items ?? []).filter((item) => !seen.has(key(item)))],
          nextCursor: page.nextCursor ?? null,
        },
      });
    } catch (error) {
      if (abort.signal.aborted) return;
      set((state) => ({
        ...(isUnknownRoute(error) ? { canSearchAll: false } : {}),
        searchAll: {
          ...state.searchAll,
          ...(more ? {} : { items: [] }),
          searching: false,
          loadingMore: false,
          error,
        },
      }));
    }
  },
  /** Opens the conversation of a search result at the found message, however old it is. */
  async openFound({ conversationId: id, messageId }) {
    if (!id || get().sending || get().mutating) return;
    if (!messageId) {
      await get().openConversation(id);
      return;
    }
    const here = id === get().conversationId;
    if (here && get().messages.some((m) => m.id === messageId)) {
      foundGeneration += 1;
      set({ found: null });
      get().jumpToMessage(messageId);
      return;
    }
    const epoch = lunaSessionEpoch;
    const generation = ++foundGeneration;
    cancelSearchAll();
    set({
      sheet: null,
      confirm: null,
      searchAll: NO_SEARCH_ALL,
      searchQuery: "",
      searchResults: [],
      highlightMessageId: null,
      openingId: id,
      ...(here ? {} : { error: null, errorMeta: null, loadFailed: false }),
    });
    try {
      const [session, around] = await Promise.all([
        here ? null : lunaApi.getSession(id),
        // The conversation still opens when only this message is gone.
        lunaApi.messagesAround(id, messageId).catch((error) => {
          if (here || error?.response?.status !== 404) throw error;
          return { error };
        }),
      ]);
      if (epoch !== lunaSessionEpoch || generation !== foundGeneration) return;
      lunaLoadGeneration += 1; // a background refresh that started earlier must not change the conversation
      const latest = session?.messages ?? get().messages;
      set({
        ...(session ? applyLunaSession(session) : {}),
        loading: false,
        openingId: null,
        found:
          around.error || latest.some((m) => m.id === messageId)
            ? null
            : { conversationId: id, messageId, messages: around.messages ?? [] },
        highlightMessageId: around.error ? null : messageId,
        ...(around.error ? { error: around.error, errorMeta: null } : {}),
      });
    } catch (error) {
      if (epoch !== lunaSessionEpoch || generation !== foundGeneration) return;
      lunaLoadGeneration += 1;
      set((state) => ({
        loading: false,
        openingId: null,
        // A failed message of this conversation keeps its own error and "try again".
        ...(hasRetryableTurn(state) ? {} : { error, errorMeta: null }),
        ...(isMissingConversation(error)
          ? { conversations: state.conversations.filter((item) => item.id !== id) }
          : {}),
      }));
    }
  },
  showLatest() {
    foundGeneration += 1;
    set({ found: null, highlightMessageId: null });
  },
  async send(text, imageFile) {
    const trimmed = String(text ?? "").trim();
    if ((!trimmed && !imageFile) || get().sending || get().mutating || get().openingId) return;
    const clientNonce = nonce();
    // An unanswered message of before: the server has taken it back, the user goes on without it.
    const answered = get().messages.filter((m) => !m.failed);
    get().messages.forEach((m) => m.failed && revokeBlobUrl(m.imageUrl));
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
      lastNonce: clientNonce,
      lastText: trimmed,
      lastImage: imageFile || null,
      highlightMessageId: null,
      messages: [...answered, optimistic],
    });
    await get().runTurn();
  },
  async retry() {
    const { lastNonce, messages, sending, mutating, openingId, error } = get();
    // Another conversation is about to replace this one: the answer would end up in it.
    if (sending || mutating || openingId) return;
    const turnId = `tmp-${lastNonce}`;
    if (!messages.some((m) => m.id === turnId && m.failed)) {
      // The error came from loading the session, not from a message.
      await get().load();
      return;
    }
    // The same key gives back an answer that was saved after all. The key of a stopped message only says "stopped".
    const clientNonce = isLunaTurnStopped(error) ? nonce() : lastNonce;
    set({
      lastNonce: clientNonce,
      messages: messages.map((m) =>
        m.id === turnId ? { ...m, id: `tmp-${clientNonce}`, failed: false, pending: true } : m,
      ),
    });
    await get().runTurn();
  },
  /** After a turn: titles, their order and the limits are the server's; the messages on the screen stay. */
  async refreshList() {
    const epoch = lunaSessionEpoch;
    const { conversationId, conversations } = get();
    const consentAt = consentCount;
    if (!conversationId) return;
    try {
      const session = await lunaApi.getSession(conversationId);
      if (epoch !== lunaSessionEpoch || !session) return;
      set((state) => ({
        quota: session.quota ?? null,
        chatEnabled: session.chatEnabled !== false,
        ...(consentAt === consentCount ? { aiConsent: session.aiConsent ?? null } : {}),
        // Renamed, deleted or loaded again meanwhile: this list is the older one.
        ...(state.conversations === conversations && !state.mutating && Array.isArray(session.conversations)
          ? { conversations: session.conversations }
          : {}),
      }));
    } catch {
      // The next opening reads it again.
    }
  },
  /** Sends the last message (`lastNonce`, `lastText`, `lastImage`), which is already on the screen. */
  async runTurn() {
    const epoch = lunaSessionEpoch;
    const { lastNonce: clientNonce, lastText, lastImage, canStream } = get();
    const turnId = `tmp-${clientNonce}`;
    const photoUrl = get().messages.find((m) => m.id === turnId)?.imageUrl;
    // Before the first session response the tab still knows which thread was open.
    const conversationId = get().conversationId || readStoredConversationId();
    const abort = new AbortController();
    turnAbort = abort;
    set({
      sending: true,
      error: null,
      errorMeta: null,
      found: null,
      live: canStream ? { ...NO_TEXT, clientNonce } : null,
    });
    const showText = liveTextWriter((text) => {
      if (epoch === lunaSessionEpoch) get().patchLive({ text });
    });
    try {
      const result = await runLunaTurn(
        {
          text: lastText,
          clientNonce,
          imageFile: lastImage || undefined,
          conversationId: conversationId || undefined,
        },
        {
          stream: canStream,
          signal: abort.signal,
          wasStopped: () => Boolean(get().live?.stopping),
          onText: showText.add,
          onRecover: () => {
            showText.flush();
            if (epoch === lunaSessionEpoch) get().patchLive({ recovering: true });
          },
          onUnsupported: () => {
            if (epoch === lunaSessionEpoch) set({ canStream: false, canStop: false, live: null });
          },
        },
      );
      if (epoch !== lunaSessionEpoch) return;
      revokeBlobUrl(photoUrl);
      set((state) => {
        const next = state.messages.filter((m) => m.id !== turnId);
        const add = (message) => {
          if (message && !next.some((m) => m.id === message.id)) next.push(message);
        };
        add(result.userMessage);
        add(result.assistantMessage && { ...result.assistantMessage, outcome: result.outcome });
        return {
          sending: false,
          live: null,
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
      else void get().refreshList();
    } catch (error) {
      if (epoch !== lunaSessionEpoch) return;
      showText.flush();
      if (get().noteConsentRefusal(error)) {
        // Nothing was sent or saved: the message goes back into the field and waits for the decision.
        set((state) => ({
          sending: false,
          live: null,
          messages: state.messages.filter((m) => m.id !== turnId),
          drafts: withDraft(state.drafts, state.conversationId, {
            text: [lastText, state.draftText].filter(Boolean).join("\n"),
            photo: lastImage || state.readDraft().photo,
          }),
          draftEpoch: state.draftEpoch + 1,
        }));
        revokeBlobUrl(photoUrl);
        return;
      }
      set((state) => ({
        sending: false,
        // Text the server did not save must not stay; only when its fate is unknown it does, next to "try again".
        live: error.keepText && state.live?.text ? { ...NO_TEXT, clientNonce, text: state.live.text } : null,
        error,
        errorMeta: getLunaErrorMeta(error),
        messages: state.messages.map((m) =>
          m.id === turnId ? { ...m, pending: false, failed: true } : m,
        ),
      }));
    } finally {
      showText.cancel();
      if (turnAbort === abort) turnAbort = null;
    }
  },
  patchLive(patch) {
    set((state) => (state.live ? { live: { ...state.live, ...patch } } : state));
  },
  /** Asks the server to stop writing. What was saved is decided by the last event of the answer, not here. */
  async stopGeneration() {
    const { live, sending, canStop } = get();
    if (!live || !sending || !canStop || live.stopping) return;
    const epoch = lunaSessionEpoch;
    const { clientNonce } = live;
    const isCurrent = () =>
      epoch === lunaSessionEpoch && get().sending && get().live?.clientNonce === clientNonce;
    get().patchLive({ stopping: true, note: null });
    try {
      const { status } = await lunaApi.cancelMessage(clientNonce);
      // The server may not have reached the one that writes: the answer can still be completed.
      if (status === "unconfirmed" && isCurrent()) {
        get().patchLive({ stopping: false, note: "luna.stopUnconfirmed" });
      }
    } catch (error) {
      if (!isCurrent()) return;
      if (isUnknownRoute(error)) set({ canStop: false });
      get().patchLive({ stopping: false, note: "luna.stopFailed" });
    }
  },
  /**
   * The photo link has expired: reads the open conversation again for fresh links (the API gives them only to the
   * owner). Several photos share one request. Returns false when there is no new link, so nothing loops.
   */
  async renewPhoto(messageId, failedUrl, { manual = false } = {}) {
    const { conversationId, found } = get();
    const old = found?.conversationId === conversationId && found.messages.some((m) => m.id === messageId);
    const urlOf = () =>
      (old ? get().found?.messages : get().messages)?.find((m) => m.id === messageId)?.imageUrl;
    if (!conversationId || !urlOf()) return false;
    if (urlOf() !== failedUrl) return true; // already renewed together with another photo
    const last = photoRenewedAt.get(messageId) ?? 0;
    if (!manual && Date.now() - last < PHOTO_RENEW_WINDOW_MS) return false;
    photoRenewedAt.set(messageId, Date.now());
    const epoch = lunaSessionEpoch;
    const around = old ? found.messageId : null;
    if (photoRenewal?.conversationId !== conversationId || photoRenewal.around !== around) {
      const request = around
        ? lunaApi.messagesAround(conversationId, around)
        : lunaApi.getConversation(conversationId);
      const entry = { conversationId, around, request };
      photoRenewal = entry;
      const done = () => {
        if (photoRenewal === entry) photoRenewal = null;
      };
      request.then(done, done);
    }
    try {
      const session = await photoRenewal.request;
      // Another account or conversation on the screen by now, or an answer about another one: ignore it.
      if (epoch !== lunaSessionEpoch || get().conversationId !== conversationId) return false;
      if (!old && session?.conversation?.id !== conversationId) return false;
      const fresh = new Map((session.messages ?? []).map((m) => [m.id, m.imageUrl]));
      const renew = (list) =>
        list.map((m) => (m.imageUrl && fresh.get(m.id) ? { ...m, imageUrl: fresh.get(m.id) } : m));
      set((state) => ({
        messages: renew(state.messages),
        ...(state.found ? { found: { ...state.found, messages: renew(state.found.messages) } } : {}),
      }));
      return Boolean(urlOf()) && urlOf() !== failedUrl;
    } catch {
      return false;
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
