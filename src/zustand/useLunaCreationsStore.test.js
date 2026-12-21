import { beforeEach, describe, expect, it, vi } from "vitest";
import { lunaAssistantApi as api } from "../services/lunaAssistantApi";
import { LUNA_CONSENT_TEXT_VERSION } from "../utils/lunaAssistant";
import { useAuthStore } from "./useAuthStore";
import { useLunaAssistantStore as assistant } from "./useLunaAssistantStore";
import { useLunaCreationsStore as store } from "./useLunaCreationsStore";
import { usePostComposerTransferStore as transfer } from "./usePostComposerTransferStore";

vi.mock("../services/lunaAssistantApi", () => ({
  lunaAssistantApi: Object.fromEntries(
    ["getState", "grant", "withdrawAll", "withdraw", "createCreation", "listCreations", "getCreation", "editCreation",
      "editPlanItem", "deletePlanItem", "deleteCreation", "deleteAllCreations"].map((name) => [name, vi.fn()]),
  ),
}));

const state = (scopes = ["POSTS"], over = {}) => ({
  available: true,
  status: scopes.length ? "ACTIVE" : "OFF",
  textVersion: LUNA_CONSENT_TEXT_VERSION,
  consent: scopes.length ? { scopes, restrictedContent: false, grantedAt: `g-${scopes.join()}` } : null,
  creationsAvailable: true,
  ...over,
});
const plan = (over = {}) => ({
  id: "p1", kind: "PLAN", status: "READY", revision: 1, content: { title: "Plan", items: [{ id: "1", done: false }] }, ...over,
});
const apiError = (status, code, details) => ({ response: { status, data: { code, details } } });
const lost = { code: "ERR_NETWORK", message: "Network Error" };
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
};
const get = () => store.getState();
const ask = { kind: "PLAN", goal: "BUSINESS" };

beforeEach(() => {
  vi.resetAllMocks();
  assistant.getState().reset();
  get().reset();
  useAuthStore.setState({ user: { id: "a" } });
  api.listCreations.mockResolvedValue({ items: [], nextCursor: null, limits: { available: true } });
  assistant.setState({ assistant: state(), mode: "assistant" });
});

describe("creating", () => {
  it("sends a double click once and opens the section of the result", async () => {
    const answer = deferred();
    api.createCreation.mockReturnValue(answer.promise);
    const first = get().create(ask);
    expect(await get().create(ask)).toBe(false);
    answer.resolve({ creation: plan({ status: "PENDING", content: null }) });
    expect(await first).toBe(true);
    expect(api.createCreation).toHaveBeenCalledTimes(1);
    expect(get()).toMatchObject({ openId: "p1", pending: { id: "p1", kind: "PLAN" } });
    expect(assistant.getState().view).toBe("plan");
    expect(await get().create(ask)).toBe(false); // one at a time
  });

  it("is not blocked by something that ended on another device, but by what was just started", async () => {
    store.setState({ pending: { id: "p1", kind: "PLAN" } });
    api.listCreations.mockResolvedValue({ items: [plan()], nextCursor: null, limits: null });
    await get().loadList("IDEAS");
    expect(get().pending).toEqual({ id: "p1", kind: "PLAN" });
    await get().loadList("PLAN");
    expect(get().pending).toBeNull();

    const old = deferred();
    api.listCreations.mockReturnValue(old.promise);
    const reading = get().loadList("PLAN");
    store.setState({ pending: { id: "p2", kind: "PLAN" } });
    old.resolve({ items: [plan()], nextCursor: null, limits: null });
    await reading;
    expect(get().pending).toEqual({ id: "p2", kind: "PLAN" });
  });

  it("repeats the same request after a lost answer and a new one for another choice", async () => {
    api.createCreation.mockRejectedValue(lost);
    await get().create(ask);
    await get().create(ask);
    await get().create({ ...ask, goal: "CUSTOM" });
    const nonces = api.createCreation.mock.calls.map(([r]) => r.clientNonce);
    expect(nonces[0]).toBe(nonces[1]);
    expect(nonces[2]).not.toBe(nonces[0]);
    api.createCreation.mockRejectedValue(apiError(429, "LUNA_CREATION_LIMIT_REACHED", { limit: "DAY", group: "PLANS" }));
    await get().create(ask);
    await get().create(ask);
    const after = api.createCreation.mock.calls.slice(-2).map(([r]) => r.clientNonce);
    expect(after[0]).not.toBe(after[1]);
  });

  it("follows what is already being written elsewhere", async () => {
    api.createCreation.mockRejectedValue(apiError(409, "LUNA_CREATION_IN_PROGRESS", { creationId: "x", kind: "DRAFT" }));
    await get().create(ask);
    expect(get().pending).toEqual({ id: "x", kind: "DRAFT" });
  });
});

describe("privacy", () => {
  it("throws an answer away that arrives for another account", async () => {
    const answer = deferred();
    api.createCreation.mockReturnValue(answer.promise);
    const first = get().create(ask);
    get().keepUnsaved("d1", { text: "mine" });
    transfer.getState().offerText("mine");
    useAuthStore.setState({ user: { id: "b" } });
    answer.resolve({ creation: plan() });
    expect(await first).toBe(false);
    expect(get()).toMatchObject({ openId: null, current: null, pending: null, unsaved: {}, creating: false });
    expect(transfer.getState().offer).toBeNull();
  });

  it("forgets everything when the consent changes or the server says it is gone", async () => {
    store.setState({ lists: { PLAN: { items: [plan()] } }, current: plan(), openId: "p1" });
    assistant.setState({ assistant: state(["POSTS", "PROFILE"]) });
    expect(get()).toMatchObject({ lists: {}, current: null });

    store.setState({ current: plan(), openId: "p1" });
    api.getState.mockResolvedValue(state([]));
    api.getCreation.mockRejectedValue(apiError(403, "LUNA_ASSISTANT_CONSENT_REQUIRED"));
    expect(await get().refresh("p1")).toBe(false);
    await vi.waitFor(() => expect(get().current).toBeNull());
  });
});

describe("editing", () => {
  it("sends changes one after the other with the newest revision", async () => {
    store.setState({ openId: "p1", current: plan() });
    api.editPlanItem.mockImplementation(async (_id, _item, { revision }) => ({ creation: plan({ revision: revision + 1 }) }));
    await Promise.all([get().editItem("p1", "1", { done: true }), get().editItem("p1", "1", { topic: "T" })]);
    expect(api.editPlanItem.mock.calls.map(([, , change]) => change)).toEqual([
      { done: true, revision: 1 }, { topic: "T", revision: 2 },
    ]);
    expect(get()).toMatchObject({ saving: false, saveError: null, current: { revision: 3 } });
  });

  it("keeps the typed text when it was changed elsewhere, and shows the new version", async () => {
    const draft = { id: "d1", kind: "DRAFT", status: "READY", revision: 1, content: { title: "", text: "old", hashtags: [] } };
    store.setState({ openId: "d1", current: draft });
    get().keepUnsaved("d1", { title: "", text: "typed", hashtags: "" });
    api.editCreation.mockRejectedValueOnce(apiError(409, "LUNA_CREATION_CHANGED"));
    api.getCreation.mockResolvedValue({ creation: { ...draft, revision: 5 } });
    expect(await get().edit("d1", { text: "typed" })).toBe(false);
    expect(get().unsaved.d1.text).toBe("typed");
    expect(get().current.revision).toBe(5);
    api.editCreation.mockResolvedValue({ creation: { ...draft, revision: 6 } });
    expect(await get().edit("d1", { text: "typed" })).toBe(true);
    expect(api.editCreation).toHaveBeenLastCalledWith("d1", { text: "typed", revision: 5 });
    expect(get()).toMatchObject({ unsaved: {}, saveError: null });
  });

  it("treats an already deleted one as deleted and returns to the list", async () => {
    store.setState({ openId: "p1", current: plan(), lists: { PLAN: { items: [plan()], nextCursor: null } } });
    api.deleteCreation.mockRejectedValue(apiError(404, "LUNA_CREATION_NOT_FOUND"));
    expect(await get().remove("p1")).toBe(true);
    expect(get()).toMatchObject({ openId: null, current: null, lists: { PLAN: { items: [] } }, saveError: null });
  });

  it("says when it could not be saved without a connection", async () => {
    store.setState({ openId: "p1", current: plan() });
    api.editPlanItem.mockRejectedValue(lost);
    api.getCreation.mockRejectedValue(lost);
    expect(await get().editItem("p1", "1", { done: true })).toBe(false);
    expect(get().saveError).toBe(lost);
    expect(get().current.content.items[0].done).toBe(false);
  });
});
