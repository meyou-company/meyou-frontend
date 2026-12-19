import { create } from "zustand";
import { AUTH_SESSION_CLEARED_EVENT } from "../services/api";
import { lunaAssistantApi } from "../services/lunaAssistantApi";
import { errorCode } from "../utils/lunaAssistant";
import { useAuthStore } from "./useAuthStore";
import { useLunaAssistantStore } from "./useLunaAssistantStore";
import { useLunaCreationsStore } from "./useLunaCreationsStore";

/** Balance and history of Luna Credits. In memory only; always as the server has said, never counted here. */
const initialState = () => ({
  /** Answer of the server, `{ available: false }` while credits are not in use, null before the first answer. */
  credits: null,
  error: null,
  /** By type: { items, nextCursor }. */
  history: {},
  historyLoading: {},
  historyError: {},
});

let epoch = 0;
let balanceRequest = 0;
const historyRequests = {};

export const useLunaCreditsStore = create((set, get) => {
  const guard = () => {
    const started = epoch;
    return () => started === epoch;
  };
  const patch = (name, type, value) => set((s) => ({ [name]: { ...s[name], [type]: value } }));

  return {
    ...initialState(),

    reset() {
      epoch += 1;
      set(initialState());
    },

    async load() {
      const current = guard();
      const request = ++balanceRequest;
      try {
        const credits = await lunaAssistantApi.getCredits();
        if (current() && request === balanceRequest) set({ credits: credits ?? null, error: null });
      } catch (error) {
        if (!current() || request !== balanceRequest) return;
        // An older backend has no such route: everything stays as it was without credits.
        if (error?.response?.status === 404) set({ credits: { available: false }, error: null });
        else set({ error });
      }
    },

    async loadHistory(type, { more = false } = {}) {
      const cursor = more ? get().history[type]?.nextCursor : undefined;
      if (more && !cursor) return;
      const current = guard();
      const request = (historyRequests[type] = (historyRequests[type] ?? 0) + 1);
      const newest = () => current() && request === historyRequests[type];
      patch("historyLoading", type, true);
      patch("historyError", type, null);
      try {
        const page = await lunaAssistantApi.listCredits(type, cursor);
        if (!newest()) return;
        const before = more ? (get().history[type]?.items ?? []) : [];
        const seen = new Set(before.map(({ id }) => id));
        patch("history", type, {
          items: [...before, ...(page?.items ?? []).filter(({ id }) => !seen.has(id))],
          nextCursor: page?.nextCursor ?? null,
        });
      } catch (error) {
        if (newest()) patch("historyError", type, error);
      } finally {
        if (newest()) patch("historyLoading", type, false);
      }
    },
  };
});

const reload = () => void useLunaCreditsStore.getState().load();
const REFUSALS = [
  "LUNA_CREDITS_INSUFFICIENT", "LUNA_FREE_BUDGET_REACHED", "LUNA_REPORTS_BUDGET_REACHED", "LUNA_REPORT_LIMIT_REACHED",
  "LUNA_CREATION_LIMIT_REACHED",
];
const refused = (error) => REFUSALS.includes(errorCode(error));

// Credits are taken when the AI starts and may come back when it ends; a refusal means that the state here is old.
useLunaAssistantStore.subscribe((state, prev) => {
  if (!state.assistant?.available) return;
  if (state.pendingId !== prev.pendingId || (state.createError !== prev.createError && refused(state.createError))) reload();
});
useLunaCreationsStore.subscribe((state, prev) => {
  if (state.pending?.id !== prev.pending?.id || (state.createError !== prev.createError && refused(state.createError))) {
    reload();
  }
});

// Signing out, an expired session, or a sign-in over another account.
useAuthStore.subscribe((state, prev) => {
  if (prev.user?.id && prev.user.id !== state.user?.id) useLunaCreditsStore.getState().reset();
});
if (typeof window !== "undefined") {
  window.addEventListener(AUTH_SESSION_CLEARED_EVENT, () => useLunaCreditsStore.getState().reset());
}
