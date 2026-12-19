import { beforeEach, describe, expect, it, vi } from "vitest";
import { lunaAssistantApi as api } from "../services/lunaAssistantApi";
import { AUTH_SESSION_CLEARED_EVENT } from "../services/api";
import { LUNA_CONSENT_TEXT_VERSION } from "../utils/lunaAssistant";
import { useAuthStore } from "./useAuthStore";
import { useLunaAssistantStore as store } from "./useLunaAssistantStore";

vi.mock("../services/lunaAssistantApi", () => ({
  lunaAssistantApi: Object.fromEntries(
    ["getState", "grant", "withdrawAll", "withdraw", "getStats", "createReport", "listReports", "latestReport",
      "getReport", "deleteReport", "deleteAllReports"].map((name) => [name, vi.fn()]),
  ),
}));

const state = (scopes = ["POSTS"], over = {}) => ({
  available: true,
  status: scopes.length ? "ACTIVE" : "OFF",
  textVersion: LUNA_CONSENT_TEXT_VERSION,
  consent: scopes.length ? { scopes, restrictedContent: false, grantedAt: `g-${scopes.join()}` } : null,
  aiAnalysisAvailable: true,
  ...over,
});
const report = (id, status = "READY", over = {}) => ({
  id, status, createdAt: "2026-12-19T10:00:00Z", period: { code: "30d" }, scopes: ["POSTS"], content: null, ...over,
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

beforeEach(() => {
  vi.resetAllMocks();
  get().reset();
  useAuthStore.setState({ user: { id: "a" } });
  api.listReports.mockResolvedValue({ items: [], nextCursor: null, limits: { available: true, day: null, month: null } });
  api.latestReport.mockResolvedValue({ report: null });
  store.setState({ assistant: state(), mode: "assistant" });
});

describe("availability", () => {
  it("stays hidden when the flag is off, and leaves the assistant when it is switched off", async () => {
    api.getState.mockResolvedValue(state([], { available: false }));
    await get().load();
    expect(get()).toMatchObject({ mode: "chat", assistant: { available: false } });
    get().setMode("assistant");
    expect(get().mode).toBe("chat");
  });

  it("stays hidden with a backend that does not know the assistant", async () => {
    api.getState.mockRejectedValue({ response: { status: 404, data: {} } });
    await get().load();
    expect(get().assistant.available).toBe(false);
    expect(get().error).toBeNull();
  });

  it("drops private data when a read says the assistant is off", async () => {
    store.setState({ latest: report("r1"), reports: [report("r1")] });
    api.getStats.mockRejectedValue(apiError(404, "LUNA_ASSISTANT_DISABLED"));
    await get().loadStats();
    expect(get()).toMatchObject({ latest: null, reports: null, mode: "chat" });
  });
});

describe("accounts", () => {
  it("throws away answers that arrive after another account signed in", async () => {
    const stats = deferred();
    const created = deferred();
    api.getStats.mockReturnValue(stats.promise);
    api.createReport.mockReturnValue(created.promise);
    const running = [get().loadStats(), get().createReport("uk")];
    useAuthStore.setState({ user: { id: "b" } });
    stats.resolve({ posts: { total: 99 } });
    created.resolve({ report: report("of-a", "PENDING") });
    await Promise.all(running);
    expect(get()).toMatchObject({ stats: {}, pendingId: null, report: null, reports: null, assistant: null, mode: "chat" });
    expect(api.getReport).not.toHaveBeenCalled();
  });

  it("forgets everything when the session ends", () => {
    store.setState({ latest: report("r1"), stats: { "30d": {} } });
    window.dispatchEvent(new CustomEvent(AUTH_SESSION_CLEARED_EVENT));
    expect(get()).toMatchObject({ latest: null, stats: {}, assistant: null });
  });

  it("does not bring back a state asked for by the previous account", async () => {
    const late = deferred();
    api.getState.mockReturnValue(late.promise);
    const running = get().load();
    useAuthStore.setState({ user: { id: "b" } });
    late.resolve(state(["PROFILE"]));
    await running;
    expect(get().assistant).toBeNull();
  });
});

describe("reports", () => {
  it("sends one request for repeated taps", async () => {
    const created = deferred();
    api.createReport.mockReturnValue(created.promise);
    api.getReport.mockResolvedValue({ report: report("r1", "PENDING") });
    const taps = [get().createReport("uk"), get().createReport("uk"), get().createReport("uk")];
    created.resolve({ report: report("r1", "PENDING") });
    await Promise.all(taps);
    await get().createReport("uk");
    expect(api.createReport).toHaveBeenCalledTimes(1);
    expect(get()).toMatchObject({ pendingId: "r1", view: "report", reportId: "r1" });
  });

  it("repeats the same nonce after a lost answer, and a new one for another choice or after a refusal", async () => {
    const nonce = (call) => api.createReport.mock.calls[call][0].clientNonce;
    api.createReport.mockRejectedValue(lost);
    await get().createReport("uk");
    await get().createReport("uk");
    expect(nonce(1)).toBe(nonce(0));
    expect(nonce(0)).toMatch(/^[\w-]{8,64}$/);
    get().setPeriod("7d");
    await get().createReport("uk");
    expect(nonce(2)).not.toBe(nonce(0));
    api.createReport.mockRejectedValue(apiError(429, "LUNA_BUSY"));
    await get().createReport("uk");
    expect(nonce(3)).toBe(nonce(2));
    await get().createReport("uk");
    expect(nonce(4)).not.toBe(nonce(3));
  });

  it("says when the server returned an earlier report, but not after a lost answer", async () => {
    api.createReport.mockResolvedValue({ report: report("r1"), reused: true });
    api.getReport.mockResolvedValue({ report: report("r1") });
    await get().createReport("uk");
    expect(get().reusedId).toBe("r1");
    api.createReport.mockRejectedValueOnce(lost);
    await get().createReport("uk");
    await get().createReport("uk");
    expect(get().reusedId).toBeNull();
    expect(Object.keys(api.createReport.mock.calls.at(-1)[0]).sort()).toEqual(["clientNonce", "language", "period"]);
  });

  it("follows the report that is already being prepared", async () => {
    api.createReport.mockRejectedValue(apiError(409, "LUNA_REPORT_IN_PROGRESS", { reportId: "r7" }));
    api.getReport.mockResolvedValue({ report: report("r7", "PENDING") });
    expect(await get().createReport("uk")).toBe(true);
    expect(get()).toMatchObject({ pendingId: "r7", reportId: "r7", createError: null });
  });

  it("shows a used up limit and reads the limits again", async () => {
    const error = apiError(429, "LUNA_REPORT_LIMIT_REACHED", { limit: "DAY" });
    api.createReport.mockRejectedValue(error);
    expect(await get().createReport("uk")).toBe(false);
    expect(get().createError).toBe(error);
    expect(api.listReports).toHaveBeenCalledTimes(1);
  });

  it("finds a report in preparation after the panel was closed, without starting one", async () => {
    api.listReports.mockResolvedValue({ items: [report("r2", "PENDING"), report("r1")], nextCursor: null, limits: null });
    await get().loadReports();
    expect(get().pendingId).toBe("r2");
    expect(api.createReport).not.toHaveBeenCalled();
  });

  it("asks again while pending or offline, and stops when the report is finished or gone", async () => {
    store.setState({ pendingId: "r1", reportId: "r1", view: "report", reports: [report("r1", "PENDING")] });
    api.getReport.mockResolvedValueOnce({ report: report("r1", "PENDING") });
    expect(await get().refreshReport("r1")).toBe(true);
    api.getReport.mockRejectedValueOnce(lost);
    expect(await get().refreshReport("r1")).toBe(true);
    api.getReport.mockResolvedValueOnce({ report: report("r1", "READY", { content: { summary: [] } }) });
    expect(await get().refreshReport("r1")).toBe(false);
    expect(get()).toMatchObject({ pendingId: null, latest: { id: "r1" }, report: { id: "r1" }, reportError: null });
    api.getReport.mockRejectedValueOnce(apiError(404, "LUNA_REPORT_NOT_FOUND"));
    expect(await get().refreshReport("r1")).toBe(false);
    expect(get()).toMatchObject({ report: null, view: "reports" });
  });

  it("removes deleted reports from every place", async () => {
    store.setState({ reports: [report("r1"), report("r2")], latest: report("r1"), report: report("r1"), reportId: "r1", view: "report" });
    api.listReports.mockReturnValue(new Promise(() => {}));
    await get().deleteReport("r1");
    expect(get()).toMatchObject({ latest: null, report: null, view: "reports", reports: [{ id: "r2" }] });
    await get().deleteAllReports();
    expect(get().reports).toEqual([]);
  });
});

describe("permissions", () => {
  it("sends exactly the chosen categories and the version of the shown text", async () => {
    store.setState({ assistant: state([]) });
    api.grant.mockResolvedValue(state(["PROFILE"]));
    await get().grant({ scopes: ["PROFILE"], restrictedContent: false });
    expect(api.grant).toHaveBeenCalledWith({
      scopes: ["PROFILE"], restrictedContent: false, textVersion: LUNA_CONSENT_TEXT_VERSION,
    });
    expect(get().assistant.status).toBe("ACTIVE");
  });

  it("leaves no private data after a withdrawal, also not from an answer that was on its way", async () => {
    const stats = deferred();
    store.setState({ latest: report("r1"), reports: [report("r1")], report: report("r1"), stats: { "7d": { posts: {} } } });
    api.getStats.mockReturnValue(stats.promise);
    api.withdraw.mockResolvedValue(state(["PROFILE"]));
    const reading = get().loadStats();
    await get().withdraw("POSTS");
    stats.resolve({ posts: { total: 5 } });
    await reading;
    expect(get()).toMatchObject({ latest: null, reports: null, report: null, stats: {} });
    expect(get().assistant.consent.scopes).toEqual(["PROFILE"]);
  });

  it("reads the real state when the answer to a withdrawal got lost", async () => {
    store.setState({ latest: report("r1") });
    api.withdrawAll.mockRejectedValue(lost);
    api.getState.mockResolvedValue(state([]));
    await get().withdraw(null);
    expect(get()).toMatchObject({ latest: null, assistant: { status: "OFF" }, actionError: lost, mutating: false });
  });

  it("drops private data when the consent was changed on another device", async () => {
    store.setState({ latest: report("r1"), stats: { "30d": {} } });
    api.getState.mockResolvedValue(state(["PROFILE"]));
    await get().load();
    expect(get()).toMatchObject({ latest: null, stats: {} });
  });

  it("does not give back a permission that was withdrawn on another device", async () => {
    store.setState({ assistant: state(["POSTS", "PROFILE"]) });
    api.getState.mockResolvedValue(state(["PROFILE"]));
    await get().allow("STORIES");
    expect(api.grant).not.toHaveBeenCalled();
    expect(get().assistant.consent.scopes).toEqual(["PROFILE"]);
    expect(get().actionError.response.data.code).toBe("CONSENT_CHANGED_ELSEWHERE");
  });

  it("adds one permission to the current ones", async () => {
    api.getState.mockResolvedValue(state(["POSTS"]));
    api.grant.mockResolvedValue(state(["POSTS", "STORIES"]));
    await get().allow("STORIES");
    expect(api.grant).toHaveBeenCalledWith(expect.objectContaining({ scopes: ["POSTS", "STORIES"], restrictedContent: false }));
  });
});
