import { MemoryRouter } from "react-router-dom";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LunaAssistant, { LunaModeSwitch } from "./LunaAssistant";
import { lunaAssistantApi as api } from "../../../services/lunaAssistantApi";
import { useAuthStore } from "../../../zustand/useAuthStore";
import { useLunaAssistantStore as store } from "../../../zustand/useLunaAssistantStore";
import { LUNA_CONSENT_TEXT_VERSION, describeFact, followerPoints } from "../../../utils/lunaAssistant";
import { LUNA_REPORT_POLL_MS } from "../../../hooks/useLunaReportPolling";
import en from "../../../i18n/locales/en.json";

const read = (key) => key.split(".").reduce((node, part) => node?.[part], en);
const t = (key, options = {}) => {
  const text = read(key);
  if (typeof text !== "string") return options.defaultValue ?? key;
  return text.replace(/{{(\w+)}}/g, (_, name) => options[name] ?? "");
};
vi.mock("react-i18next", async (original) => ({
  ...(await original()),
  useTranslation: () => ({ t, i18n: { language: "en" } }),
}));
vi.mock("../../../services/lunaAssistantApi", () => ({
  lunaAssistantApi: Object.fromEntries(
    ["getState", "grant", "withdrawAll", "withdraw", "getStats", "createReport", "listReports", "latestReport",
      "getReport", "deleteReport", "deleteAllReports", "listCreations"].map((name) => [name, vi.fn()]),
  ),
}));

const NEVER = ["MESSENGER", "WALLET", "PASSWORDS", "A_CODE_OF_TOMORROW"];
const state = (scopes = [], over = {}) => ({
  available: true,
  status: scopes.length ? "ACTIVE" : "OFF",
  textVersion: LUNA_CONSENT_TEXT_VERSION,
  consent: scopes.length ? { scopes, restrictedContent: false, grantedAt: "2026-12-19T09:00:00Z" } : null,
  catalog: { neverAccessed: NEVER },
  aiAnalysisAvailable: true,
  ...over,
});
const posts = {
  status: "INSUFFICIENT", needed: { items: 5, interactions: 20 }, includesRestricted: false, total: 2, published: 1,
  received: { likes: 3 }, interactions: 3, previousPeriod: null, averagePerItem: null, interactionsChangePercent: null,
  byFormat: [{ format: "IMAGE", items: 1, averagePerItem: null }], bestFormat: null, top: [],
};
const stats = {
  period: "30d", profile: null, posts, stories: null, videos: null, audience: null, notMeasured: ["POST_VIEWS"],
};
const pending = {
  id: "r1", status: "PENDING", failure: null, createdAt: "2026-12-19T10:00:00Z", language: "en", scopes: ["POSTS"],
  period: { code: "30d", from: "2026-11-19T10:00:00Z", to: "2026-12-19T10:00:00Z" }, restrictedContent: false, content: null,
};
const ready = {
  ...pending,
  status: "READY",
  content: {
    version: 1,
    summary: [{ category: "POSTS", text: "Your photos are liked.", basis: ["posts.likes"] }],
    facts: [
      { key: "posts.likes", category: "POSTS", value: 1234 },
      { key: "posts.tomorrow", category: "POSTS", value: 5 },
    ],
    categories: [],
    strengths: [],
    opportunities: [],
    recommendations: [
      { priority: "HIGH", category: "POSTS", title: "<b>Post</b>", action: "Do it.", reason: "Because.", basis: ["posts.likes", "posts.tomorrow"] },
    ],
    limitations: [{ code: "PHOTOS_AND_VIDEO_FILES_NOT_ANALYSED" }, { code: "TOMORROW" }, { code: "WRITTEN_BY_AI" }],
  },
};
const show = (assistant) => {
  store.setState({ assistant, mode: "assistant" });
  return render(
    <MemoryRouter>
      <LunaAssistant appearance="MOON" />
    </MemoryRouter>,
  );
};
const button = (name) => screen.getByRole("button", { name });

beforeEach(() => {
  vi.resetAllMocks();
  store.getState().reset();
  useAuthStore.setState({ user: { id: "a" } });
  api.getStats.mockResolvedValue(stats);
  api.listReports.mockResolvedValue({
    items: [], nextCursor: null,
    limits: { available: true, day: { limit: 1, used: 0, resetAt: null }, month: { limit: 4, used: 2, resetAt: null } },
  });
  api.latestReport.mockResolvedValue({ report: null });
  api.listCreations.mockResolvedValue({ items: [], nextCursor: null, limits: { available: false } });
});
afterEach(() => vi.useRealTimers());

describe("switch", () => {
  it("is always there, also while the server has the assistant switched off", () => {
    store.setState({ assistant: state([], { available: false }) });
    render(<LunaModeSwitch />);
    fireEvent.click(button("My assistant"));
    expect(store.getState().mode).toBe("assistant");
    expect(button("My assistant").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(button("AI chat"));
    expect(store.getState().mode).toBe("chat");
  });
});

describe("not ready", () => {
  it("says that the assistant is switched off and shows nothing of the user", () => {
    show(state([], { available: false }));
    expect(screen.getByText(en.lunaAssistant.errors.LUNA_ASSISTANT_DISABLED)).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("offers the permissions while there is a consent to withdraw", () => {
    show(state(["POSTS"], { available: false }));
    expect(button(en.lunaAssistant.home.managePermissions)).toBeTruthy();
  });

  it("can be asked again when it could not be read", async () => {
    show(null);
    act(() => store.setState({ error: new Error("network"), loading: false }));
    api.getState.mockResolvedValue(state());
    await act(async () => fireEvent.click(button(en.luna.retry)));
    expect(api.getState).toHaveBeenCalled();
    expect(button("Connect the personal assistant")).toBeTruthy();
  });
});

describe("consent", () => {
  it("starts with everything off and sends only what was switched on", async () => {
    show(state());
    fireEvent.click(button("Connect the personal assistant"));
    const switches = screen.getAllByRole("switch");
    expect(switches).toHaveLength(6);
    expect(switches.every((s) => s.getAttribute("aria-checked") === "false")).toBe(true);
    expect(button("Choose at least one category").disabled).toBe(true);
    expect(screen.getByRole("switch", { name: "Content with limited access" }).disabled).toBe(true);
    fireEvent.click(screen.getByRole("switch", { name: "Posts" }));
    api.grant.mockResolvedValue(state(["POSTS"]));
    await act(async () => fireEvent.click(button("Allow the selected")));
    expect(api.grant).toHaveBeenCalledWith(expect.objectContaining({ scopes: ["POSTS"], restrictedContent: false }));
  });

  it("does not include restricted content in “select all”", () => {
    show(state());
    fireEvent.click(button("Connect the personal assistant"));
    fireEvent.click(button("Select all"));
    const on = screen.getAllByRole("switch").map((s) => s.getAttribute("aria-checked"));
    expect(on).toEqual(["true", "true", "true", "true", "true", "false"]);
  });

  it("lists what is never read without any switch", () => {
    show(state());
    fireEvent.click(button("Connect the personal assistant"));
    const card = screen.getByText("Lun never has access to").closest("section");
    expect(within(card).getAllByRole("listitem")).toHaveLength(3);
    expect(within(card).queryByRole("switch")).toBeNull();
  });

  it("asks for nothing when the server wants a text this version does not have", () => {
    show(state([], { status: "OUTDATED", textVersion: "2027-01-01.1" }));
    expect(screen.queryByRole("switch")).toBeNull();
    expect(button("Reload the page")).toBeTruthy();
  });
});

describe("overview", () => {
  it("shows real numbers, explains missing data and invents nothing", async () => {
    show(state(["POSTS"]));
    expect(screen.getByRole("navigation").textContent).toBe(
      "OverviewStatisticsAI reportsContent planIdeasDraftsPermissions",
    );
    fireEvent.click(within(screen.getByRole("navigation")).getByRole("button", { name: "Statistics" }));
    expect(await screen.findByText(/not enough data for averages/)).toBeTruthy();
    expect(screen.queryByText("Average per publication")).toBeNull();
    expect(screen.queryByText("Change in followers")).toBeNull();
    expect(screen.getAllByText("Lun has no permission for this category.")).toHaveLength(4);
    expect(screen.getByText(/Not measured by the platform: post views/)).toBeTruthy();
    expect(api.createReport).not.toHaveBeenCalled();
  });
});

describe("reports", () => {
  const create = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "New AI report" }));
    expect(screen.getByText("Today: 0 of 1")).toBeTruthy();
    await act(async () => fireEvent.click(button("Create report")));
  };

  it("polls only while the waiting is on the screen", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.createReport.mockResolvedValue({ report: pending });
    api.getReport.mockResolvedValue({ report: pending });
    const view = show(state(["POSTS"]));
    await create();
    expect(await screen.findByText("Lun is preparing your report…")).toBeTruthy();
    const before = api.getReport.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(LUNA_REPORT_POLL_MS * 2 + 100));
    expect(api.getReport.mock.calls.length).toBe(before + 2);
    view.unmount();
    await act(() => vi.advanceTimersByTimeAsync(LUNA_REPORT_POLL_MS * 4));
    expect(api.getReport.mock.calls.length).toBe(before + 2);
  });

  it("stops polling when the account changes", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.getReport.mockResolvedValue({ report: pending });
    show(state(["POSTS"]));
    await act(async () => store.setState({ view: "report", reportId: "r1", report: pending, pendingId: "r1" }));
    act(() => useAuthStore.setState({ user: { id: "b" } }));
    await act(() => vi.advanceTimersByTimeAsync(LUNA_REPORT_POLL_MS * 4));
    expect(api.getReport).not.toHaveBeenCalled();
    expect(screen.queryByText("Lun is preparing your report…")).toBeNull();
  });

  it("shows the server's numbers next to the advice, as plain text, and skips unknown codes", async () => {
    api.getReport.mockResolvedValue({ report: ready });
    show(state(["POSTS"]));
    await act(async () => store.getState().openReport("r1"));
    expect(screen.getByText("<b>Post</b>")).toBeTruthy();
    expect(screen.getAllByText("1,234").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/written by AI and may contain mistakes/)).toBeTruthy();
    expect(screen.queryByText(/tomorrow/i)).toBeNull();
  });

  it("explains a used up limit", async () => {
    api.createReport.mockRejectedValue({
      response: { status: 429, data: { code: "LUNA_REPORT_LIMIT_REACHED", details: { limit: "DAY", resetAt: "2026-12-20T00:00:00Z" } } },
    });
    show(state(["POSTS"]));
    await create();
    expect(screen.getByRole("alert").textContent).toMatch(/used today’s reports\. Available again: .*2026/);
  });
});

describe("permissions", () => {
  it("says what is deleted before it withdraws, and Escape closes only the question", async () => {
    const outer = vi.fn();
    window.addEventListener("keydown", outer);
    show(state(["POSTS", "PROFILE"]));
    fireEvent.click(button("Permissions"));
    fireEvent.click(screen.getByRole("switch", { name: "Posts" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toMatch(/All reports that used this category/);
    expect(dialog.textContent).toMatch(/already sent to OpenAI cannot be deleted/);
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(outer).not.toHaveBeenCalled();
    window.removeEventListener("keydown", outer);
    expect(api.withdraw).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("switch", { name: "Posts" }));
    api.withdraw.mockResolvedValue(state(["PROFILE"]));
    await act(async () => fireEvent.click(button("Withdraw")));
    expect(api.withdraw).toHaveBeenCalledWith("POSTS");
  });

  it("treats the last category as switching everything off", () => {
    show(state(["POSTS"]));
    fireEvent.click(button("Permissions"));
    fireEvent.click(screen.getByRole("switch", { name: "Posts" }));
    expect(screen.getByRole("alertdialog").textContent).toMatch(/assistant will be switched off/);
  });
});

describe("helpers", () => {
  it("keeps gaps between days and does not divide by zero", () => {
    const line = followerPoints(
      [{ day: "2026-12-01", followers: 5 }, { day: "2026-12-02", followers: 5 }, { day: "2026-12-05", followers: 5 }], 100, 10,
    );
    expect(line.map((p) => p.x)).toEqual([0, 25, 100]);
    expect(line.every((p) => p.y === 5)).toBe(true);
  });

  it("formats facts and leaves out unknown ones", () => {
    const text = (key, category, value) => describeFact({ key, category, value }, t, "en")?.text;
    expect(text("posts.changePercent", "POSTS", 12.5)).toBe("+12.5%");
    expect(text("profile.missing", "PROFILE", ["about", "cover"])).toBe("about me, cover");
    expect(text("profile.filled", "PROFILE", [])).toBe("nothing yet");
    expect(text("posts.bestFormat", "POSTS", "IMAGE")).toBe("Photo");
    expect(text("posts.unknown", "POSTS", 1)).toBeUndefined();
    expect(describeFact({ key: "stories.interactions", category: "STORIES", value: 1 }, t, "en").label).toBe("Views and interactions");
  });
});
