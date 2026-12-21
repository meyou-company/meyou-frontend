import { create } from "zustand";
import { lunaAssistantApi } from "../services/lunaAssistantApi";
import { consentKey, errorCode, errorDetails, isUnknownOutcome } from "../utils/lunaAssistant";
import { useLunaAssistantStore } from "./useLunaAssistantStore";

/**
 * Strategies, content plans, ideas and drafts. In memory only, like everything of the assistant. Emptied with every
 * change of the consent and of the account.
 */
const VIEW_OF_KIND = { STRATEGY: "home", PLAN: "plan", IDEAS: "ideas", DRAFT: "drafts" };

const initialState = () => ({
  /** By kind: { items, nextCursor }. */
  lists: {},
  listLoading: {},
  listError: {},
  limits: null,
  openId: null,
  current: null,
  currentError: null,
  /** { id, kind } of what the AI is writing. */
  pending: null,
  failed: null,
  creating: false,
  createError: null,
  saving: false,
  saveError: null,
  /** Text of a draft that is typed but not saved, by id: leaving the screen must not lose it. `revision`: its base. */
  unsaved: {},
});

let epoch = 0;
let attempt = null;
const listRequests = {};
/** Changes of one plan go one after the other, each with the newest revision. */
let queue = Promise.resolve();

const newNonce = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
const assistant = () => useLunaAssistantStore.getState();

export const useLunaCreationsStore = create((set, get) => {
  const guard = () => {
    const started = epoch;
    return () => started === epoch;
  };
  const patch = (name, kind, value) => set((s) => ({ [name]: { ...s[name], [kind]: value } }));

  const forget = (id) => {
    set((s) => {
      const { [id]: _gone, ...unsaved } = s.unsaved;
      return {
        unsaved,
        lists: Object.fromEntries(
          Object.entries(s.lists).map(([kind, list]) => [kind, { ...list, items: list.items.filter((c) => c.id !== id) }]),
        ),
        pending: s.pending?.id === id ? null : s.pending,
        ...(s.openId === id ? { openId: null, current: null, currentError: null } : {}),
      };
    });
  };

  const receive = (creation) => {
    const { pending, openId, current } = get();
    const { id, kind, status } = creation;
    const mine = pending?.id === id;
    // A read that was overtaken by a change must not bring the older version back.
    const older = current?.id === id && (current.revision ?? 0) > (creation.revision ?? 0);
    set({
      ...(status === "PENDING" ? { pending: { id, kind } } : mine ? { pending: null } : {}),
      ...(mine && status === "FAILED" ? { failed: creation } : {}),
      ...(openId === id && !older ? { current: creation, currentError: null } : {}),
    });
  };

  /** One change of the user. The text on the screen stays when it could not be saved. */
  const save = (run) => {
    const current = guard();
    set({ saving: true, saveError: null });
    const work = queue.then(async () => {
      if (!current()) return false;
      try {
        await run(current);
        return current();
      } catch (error) {
        if (!current() || assistant().handleAccessError(error)) return false;
        const code = errorCode(error);
        const { openId } = get();
        set({ saveError: error });
        if (code === "LUNA_CREATION_NOT_FOUND" && openId) {
          const { current: shown } = get();
          // An entry of the plan may be gone while the plan is still there.
          if (shown?.kind === "PLAN") await get().refresh(openId);
          else forget(openId);
        } else if ((code === "LUNA_CREATION_CHANGED" || isUnknownOutcome(error)) && openId) {
          await get().refresh(openId);
        }
        return false;
      } finally {
        if (current()) set({ saving: false });
      }
    });
    queue = work.catch(() => {});
    return work;
  };

  return {
    ...initialState(),

    reset() {
      epoch += 1;
      attempt = null;
      set(initialState());
    },

    clearCreateError: () => set({ createError: null }),
    clearSaveError: () => set({ saveError: null }),
    dismissFailed: () => set({ failed: null }),
    keepUnsaved: (id, value) =>
      set((s) => {
        const { [id]: _old, ...rest } = s.unsaved;
        return { unsaved: value ? { ...rest, [id]: value } : rest };
      }),

    /** `keepPending`: the read follows a start; only the poll of that creation may end it. */
    async loadList(kind, { more = false, keepPending = false } = {}) {
      const cursor = more ? get().lists[kind]?.nextCursor : undefined;
      if (more && !cursor) return;
      const current = guard();
      const request = (listRequests[kind] = (listRequests[kind] ?? 0) + 1);
      const newest = () => current() && request === listRequests[kind];
      const before = get().pending;
      patch("listLoading", kind, true);
      patch("listError", kind, null);
      try {
        const page = await lunaAssistantApi.listCreations(kind, cursor);
        if (!newest()) return;
        const old = more ? (get().lists[kind]?.items ?? []) : [];
        const known = new Set(old.map((c) => c.id));
        patch("lists", kind, {
          items: [...old, ...(page.items ?? []).filter((c) => !known.has(c.id))],
          nextCursor: page.nextCursor ?? null,
        });
        const pending = page.items?.find((c) => c.status === "PENDING");
        // Finished or deleted meanwhile, perhaps on another device. Only when nothing was started after this request.
        const ended = !more && !keepPending && before?.kind === kind && get().pending === before;
        set({
          limits: page.limits ?? null,
          ...(pending ? { pending: { id: pending.id, kind } } : ended ? { pending: null } : {}),
        });
      } catch (error) {
        if (newest() && !assistant().handleAccessError(error)) patch("listError", kind, error);
      } finally {
        if (newest()) patch("listLoading", kind, false);
      }
    },

    open(id) {
      set({ openId: id, current: null, currentError: null, saveError: null });
      void get().refresh(id);
    },
    close: () => set({ openId: null, current: null, currentError: null, saveError: null }),

    /** Reads one again. Returns false when asking again makes no sense. */
    async refresh(id) {
      const current = guard();
      try {
        const { creation } = await lunaAssistantApi.getCreation(id);
        if (!current()) return false;
        const finished = get().pending?.id === id && creation.status !== "PENDING";
        receive(creation);
        if (finished) void get().loadList(creation.kind);
        return creation.status === "PENDING";
      } catch (error) {
        if (!current() || assistant().handleAccessError(error)) return false;
        if (errorCode(error) === "LUNA_CREATION_NOT_FOUND") {
          const shown = get().openId === id;
          forget(id);
          if (shown) set({ saveError: error }); // the list says why it is closed
          return false;
        }
        if (get().openId === id) set({ currentError: error });
        return true;
      }
    },

    /** The only request that reaches the AI. Always after a tap of the user. */
    async create(request) {
      if (get().creating || get().pending) return false;
      const key = JSON.stringify(request);
      // After a lost answer the same request is sent again; another choice is another request.
      if (attempt?.key !== key) attempt = { key, clientNonce: newNonce() };
      const current = guard();
      set({ creating: true, createError: null, failed: null });
      try {
        const { creation } = await lunaAssistantApi.createCreation({ ...request, clientNonce: attempt.clientNonce });
        if (!current()) return false;
        attempt = null;
        set({ creating: false, openId: creation.id, current: creation, currentError: null });
        assistant().setView(VIEW_OF_KIND[creation.kind]);
        receive(creation);
        void get().loadList(creation.kind, { keepPending: true });
        return true;
      } catch (error) {
        if (!current()) return false;
        if (!isUnknownOutcome(error)) attempt = null;
        set({ creating: false });
        if (assistant().handleAccessError(error)) return false;
        set({ createError: error });
        const { creationId, kind } = errorDetails(error);
        if (errorCode(error) === "LUNA_CREATION_IN_PROGRESS" && creationId) set({ pending: { id: creationId, kind } });
        if (errorCode(error) === "LUNA_CREATION_LIMIT_REACHED") void get().loadList(request.kind);
        return false;
      }
    },

    edit: (id, change) =>
      save(async (current) => {
        const { creation } = await lunaAssistantApi.editCreation(id, { ...change, revision: get().current.revision });
        if (!current()) return;
        receive(creation);
        get().keepUnsaved(id, null);
      }),
    editItem: (id, itemId, change) =>
      save(async (current) => {
        const { creation } = await lunaAssistantApi.editPlanItem(id, itemId, {
          ...change, revision: get().current.revision,
        });
        if (current()) receive(creation);
      }),
    deleteItem: (id, itemId) =>
      save(async (current) => {
        const { creation } = await lunaAssistantApi.deletePlanItem(id, itemId, get().current.revision);
        if (current()) receive(creation);
      }),

    remove: (id) =>
      save(async (current) => {
        try {
          await lunaAssistantApi.deleteCreation(id);
        } catch (error) {
          if (errorCode(error) !== "LUNA_CREATION_NOT_FOUND") throw error; // already gone is fine
        }
        if (current()) forget(id);
      }),
    removeAll: (kind) =>
      save(async (current) => {
        await lunaAssistantApi.deleteAllCreations(kind);
        if (!current()) return;
        listRequests[kind] = (listRequests[kind] ?? 0) + 1;
        const { pending, current: shown } = get();
        patch("lists", kind, { items: [], nextCursor: null });
        patch("listLoading", kind, false);
        set({
          ...(kind === "DRAFT" ? { unsaved: {} } : {}),
          ...(pending?.kind === kind ? { pending: null } : {}),
          ...(shown?.kind === kind ? { openId: null, current: null } : {}),
        });
      }),
  };
});

// Another account, sign-out, a changed or ended consent: nothing of before may stay.
useLunaAssistantStore.subscribe((state, prev) => {
  const key = (s) => `${Boolean(s.assistant?.available)}|${consentKey(s.assistant)}`;
  if (prev.assistant && key(state) !== key(prev)) useLunaCreationsStore.getState().reset();
});
