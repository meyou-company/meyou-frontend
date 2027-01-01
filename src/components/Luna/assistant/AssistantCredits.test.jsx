import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LunaAssistant from "./LunaAssistant";
import { lunaAssistantApi as api } from "../../../services/lunaAssistantApi";
import { pricingApi } from "../../../services/pricingApi";
import { useAuthStore } from "../../../zustand/useAuthStore";
import { useLunaAssistantStore as assistant } from "../../../zustand/useLunaAssistantStore";
import { useLunaCreationsStore as creations } from "../../../zustand/useLunaCreationsStore";
import { useLunaCreditsStore as store } from "../../../zustand/useLunaCreditsStore";
import { usePricingStore } from "../../../zustand/usePricingStore";
import { LUNA_CONSENT_TEXT_VERSION } from "../../../utils/lunaAssistant";
import { creditPrice, formatRenewal } from "../../../utils/lunaCredits";
import en from "../../../i18n/locales/en.json";
import { PRICING_ANSWER } from "../../../test/pricingFixture";

const t = (key, options = {}) => {
  const text = key.split(".").reduce((node, part) => node?.[part], en);
  if (typeof text !== "string") return options.defaultValue ?? key;
  return text.replace(/{{(\w+)}}/g, (_, name) => options[name] ?? "");
};
vi.mock("react-i18next", async (original) => ({
  ...(await original()),
  useTranslation: () => ({ t, i18n: { language: "en" } }),
}));
vi.mock("../../../services/pricingApi", () => ({ pricingApi: { get: vi.fn() } }));
vi.mock("../../../services/lunaAssistantApi", () => ({
  lunaAssistantApi: Object.fromEntries(
    ["getState", "getStats", "listReports", "latestReport", "createReport", "getReport", "createCreation", "listCreations",
      "getCreation", "getCredits", "listCredits",
    ].map((name) => [name, vi.fn()]),
  ),
}));

const prices = {
  REPORT: [{ upTo: null, credits: 6 }],
  STRATEGY: [{ upTo: null, credits: 4 }],
  PLAN: [{ upTo: 2, credits: 4 }, { upTo: 4, credits: 5 }, { upTo: 30, credits: 18 }],
  IDEAS: [{ upTo: 5, credits: 4 }, { upTo: 10, credits: 6 }],
  DRAFT: [{ upTo: null, credits: 2 }],
  VIDEO_SCRIPT: [{ upTo: null, credits: 3 }],
};
const credits = (balance = 93, purchased = 0, over = {}) => ({
  available: true, tier: "FREE",
  monthly: { limit: 100, used: 100 - balance, balance, resetAt: "2027-01-01T00:00:00.000Z" },
  purchased, total: balance + purchased, prices,
  purchase: { available: false, packages: [{ id: "STARTER", credits: 100, priceCents: 199, currency: "EUR" }] },
  ...over,
});
const JANUARY = "2027-01-01T00:00:00.000Z";
const attempts = (day, month) => ({
  day: { limit: 5, used: day, resetAt: "2026-12-20T00:00:00.000Z" }, month: { limit: 30, used: month, resetAt: JANUARY },
});
const noLimits = { available: true, plans: null, texts: null, maxPlanItems: 17, maxIdeas: 10 };
const show = async (view) => {
  assistant.setState({
    mode: "assistant", view,
    assistant: {
      available: true, status: "ACTIVE", textVersion: LUNA_CONSENT_TEXT_VERSION, catalog: { neverAccessed: [] },
      consent: { scopes: ["POSTS"], restrictedContent: false, grantedAt: "2026-12-19T09:00:00Z" },
      aiAnalysisAvailable: true, creationsAvailable: true, ownDrafts: 0,
    },
  });
  render(
    <MemoryRouter>
      <LunaAssistant appearance="MOON" />
    </MemoryRouter>,
  );
  await act(async () => {});
};
const button = (name) => screen.getByRole("button", { name });
const tap = (name) => act(async () => fireEvent.click(button(name)));
const refusal = (data, status = 402) => ({ response: { status, data } });

beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.setState({ user: { id: "a" } });
  for (const s of [assistant, creations, store]) s.getState().reset();
  api.listCreations.mockResolvedValue({ items: [], nextCursor: null, limits: noLimits });
  api.listReports.mockResolvedValue({ items: [], nextCursor: null, limits: { available: true, day: null, month: null } });
  api.latestReport.mockResolvedValue({ report: null });
  api.getCredits.mockResolvedValue(credits());
  api.listCredits.mockResolvedValue({ items: [], nextCursor: null });
  usePricingStore.setState({ pricing: null });
  pricingApi.get.mockResolvedValue(PRICING_ANSWER);
});

it("finds the price by size and names none without prices", () => {
  expect([1, 3, 4, 17, 99].map((n) => creditPrice(prices, "PLAN", n))).toEqual([4, 5, 5, 18, 18]);
  expect(creditPrice(undefined, "PLAN", 3)).toBeNull();
  expect(creditPrice(prices, "OTHER")).toBeNull();
});

it("a long list of prices only says where it begins", async () => {
  api.getCredits.mockResolvedValue(
    credits(93, 0, { prices: { ...prices, PLAN: [2, 4, 8, 30].map((upTo, i) => ({ upTo, credits: 7 + i })) } }),
  );
  await show("credits");
  expect(screen.getByText("from 7")).toBeTruthy();
});

it("names the renewal as a day of the server", () => {
  expect(formatRenewal("fr", "2027-01-01T00:00:00Z")).toBe("1er janvier");
  expect(formatRenewal("uk", "2027-02-01T00:00:00Z")).toBe("1 лютого");
  expect(formatRenewal("uk", undefined)).toBe("");
});

describe("credits screen", () => {
  it("shows both balances, usage, prices and packages that cannot be bought", async () => {
    api.getCredits.mockResolvedValue(credits(60, 300));
    await show("credits");
    expect(screen.getByText("360")).toBeTruthy();
    expect(screen.getByText("60")).toBeTruthy();
    expect(screen.getByText("300")).toBeTruthy();
    const meter = screen.getByRole("meter");
    expect(meter.getAttribute("aria-valuetext")).toBe("Used this month: 40 of 100");
    expect(screen.getByText("Monthly credits renew on January 1.")).toBeTruthy();
    expect(screen.getByText("up to 5 – 4, up to 10 – 6")).toBeTruthy();
    const free = screen.getByText("Your plan").closest("li");
    expect(free.textContent).toContain("100 per month");
    expect(screen.getByText("500 per month").closest("li").textContent).not.toContain("Your plan");
    expect(screen.getByText("Starter").closest("li").textContent).toContain("€1.99");
    expect(screen.getByText("Coming soon")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Starter|Buy/ })).toBeNull();
    expect(document.body.textContent).not.toMatch(/token/i);
  });

  it("shows Luna AI Free and Premium as the server prices them, without a way to buy", async () => {
    await show("credits");
    expect(screen.getByText("Luna AI Free").closest("li").textContent).toContain("Free");
    const premium = screen.getByText("Luna AI Premium").closest("li");
    expect(premium.textContent).toContain("€3.99 for 30 days");
    expect(premium.closest("section").querySelector("button, a")).toBeNull();
  });

  it("names no price of Luna AI when the server has none", async () => {
    pricingApi.get.mockRejectedValue(refusal({}, 404));
    await show("credits");
    expect(screen.queryByText("Luna AI Premium")).toBeNull();
    expect(screen.getByText("Free and VIP")).toBeTruthy();
  });

  it("shows the failed attempts and why nothing can be created", async () => {
    api.getCredits.mockResolvedValue(
      credits(60, 0, { paused: { reason: "FREE_BUDGET", resetAt: JANUARY }, failedAttempts: attempts(2, 11) }),
    );
    await show("credits");
    expect(screen.getByText("2 of 5")).toBeTruthy();
    expect(screen.getByText("11 of 30")).toBeTruthy();
    // Why it is stopped now, and the general explanation of the shared budget.
    expect(screen.getAllByText(/only VIP users can create/)).toHaveLength(2);
    expect(screen.getByText("Video script").closest("li").textContent).toContain("3");
  });

  it("shows spending, returns and added credits, page by page", async () => {
    const row = (id, type, amount, operation = null) => ({
      id, type, operation, credits: amount, createdAt: "2026-12-19T10:00:00Z",
    });
    api.listCredits.mockImplementation((type, cursor) =>
      Promise.resolve(
        type === "ACCRUALS"
          ? { items: [row("g", "MONTHLY_GRANT", 100), row("p", "PURCHASE", 300)], nextCursor: null }
          : cursor
            ? { items: [row("2", "REFUND", 5, "PLAN"), row("3", "SPEND", -5, "PLAN")], nextCursor: null }
            : { items: [row("1", "SPEND", -7, "REPORT"), row("2", "REFUND", 5, "PLAN")], nextCursor: "2" },
      ),
    );
    await show("credits");
    const rows = () => screen.getByRole("list", { name: /Spending|Added/ }).textContent;
    expect(rows()).toMatch(/AI report.*-7.*Returned: Content plan.*\+5/);
    await tap("Show more");
    expect(rows().match(/Returned: Content plan/g)).toHaveLength(1);
    await tap("Added");
    expect(rows()).toMatch(/Monthly credits.*\+100.*Purchased package.*\+300/);
  });

  it("stays away while credits are not in use, or with an older server", async () => {
    for (const answer of [() => Promise.resolve({ available: false }), () => Promise.reject(refusal({}, 404))]) {
      api.getCredits.mockImplementation(answer);
      await show("home");
      expect(screen.queryByRole("button", { name: "Credits" })).toBeNull();
      expect(screen.queryByText("Your Luna Credits")).toBeNull();
      document.body.innerHTML = "";
    }
  });

  it("offers to try again when the balance could not be read", async () => {
    api.getCredits.mockRejectedValue(refusal({ code: "INTERNAL_ERROR" }, 500));
    await show("credits");
    api.getCredits.mockResolvedValue(credits(93));
    await act(async () => fireEvent.click(screen.getAllByRole("button", { name: en.luna.retry })[0]));
    expect(screen.getAllByText("93").length).toBeGreaterThan(0);
  });
});

describe("before something is created", () => {
  it("names the price, which follows the size, and the balance", async () => {
    await show("plan");
    await tap("New content plan");
    expect(screen.getByText("Cost: 5 Luna Credits")).toBeTruthy();
    expect(screen.getByText("Your balance: 93")).toBeTruthy();
    fireEvent.click(button("1"));
    expect(screen.getByText("Cost: 4 Luna Credits")).toBeTruthy();
    expect(button("Create").disabled).toBe(false);
  });

  it("stops with too few credits, says when they renew and leads to the balance", async () => {
    api.getCredits.mockResolvedValue(credits(2, 1));
    await show("plan");
    await tap("New content plan");
    expect(screen.getByText("Not enough Luna Credits: 5 needed, 3 on your balance.")).toBeTruthy();
    expect(button("Create").disabled).toBe(true);
    await tap("Balance, prices and history");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { name: "Your Luna Credits" })).toBeTruthy();
  });

  it("the same for a report", async () => {
    api.getCredits.mockResolvedValue(credits(5));
    await show("reports");
    await tap("New AI report");
    expect(screen.getByText("Not enough Luna Credits: 6 needed, 5 on your balance.")).toBeTruthy();
    expect(button("Create report").disabled).toBe(true);
  });

  it("a video script has a price of its own", async () => {
    await show("drafts");
    await tap("New draft");
    expect(screen.getByText("Cost: 2 Luna Credits")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(en.lunaAssistant.creations.form.type), { target: { value: "VIDEO_SCRIPT" } });
    expect(screen.getByText("Cost: 3 Luna Credits")).toBeTruthy();
  });

  it.each([
    ["the free share", { paused: { reason: "FREE_BUDGET", resetAt: JANUARY } }, /only VIP users can create/],
    ["the whole budget", { paused: { reason: "BUDGET", resetAt: JANUARY } }, /paused for everyone/],
    ["failed attempts today", { paused: null, failedAttempts: attempts(5, 9) }, /too many failed attempts today/],
    ["failed attempts this month", { paused: null, failedAttempts: attempts(0, 30) }, /too many failed attempts this month/],
  ])("stops although there are credits: %s", async (_name, state, text) => {
    api.getCredits.mockResolvedValue(credits(93, 0, state));
    await show("ideas");
    await tap("New ideas");
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByText(/Available again/)).toBeTruthy();
    expect(button("Create").disabled).toBe(true);
  });

  it("does not stop while attempts are left", async () => {
    api.getCredits.mockResolvedValue(credits(93, 0, { paused: null, failedAttempts: attempts(4, 29) }));
    await show("ideas");
    await tap("New ideas");
    expect(button("Create").disabled).toBe(false);
  });

  it("the free share used up meanwhile: said once, the state is read again", async () => {
    await show("ideas");
    await tap("New ideas");
    api.createCreation.mockRejectedValue(refusal({ code: "LUNA_FREE_BUDGET_REACHED", details: { resetAt: JANUARY } }, 503));
    await tap("Create");
    expect(screen.getAllByText(/only VIP users can create/)).toHaveLength(1);
    api.getCredits.mockResolvedValue(credits(93, 0, { paused: { reason: "FREE_BUDGET", resetAt: JANUARY } }));
    await act(() => store.getState().load());
    expect(screen.getAllByText(/only VIP users can create/)).toHaveLength(1);
    expect(button("Create").disabled).toBe(true);
  });

  it("a refusal of the server is explained and brings the real balance", async () => {
    await show("ideas");
    await tap("New ideas");
    api.createCreation.mockRejectedValue(
      refusal({ code: "LUNA_CREDITS_INSUFFICIENT", details: { required: 4, available: 1, resetAt: "2027-01-01T00:00:00Z" } }),
    );
    api.getCredits.mockResolvedValue(credits(1));
    await tap("Create");
    expect(screen.getAllByText(/Not enough Luna Credits: 4 needed, 1 on your balance\./)).toHaveLength(1);
    expect(button("Create").disabled).toBe(true);
  });

  it("reads the balance again when the AI starts and when it ends; a failed one says that the credits are back", async () => {
    const creation = {
      id: "c", kind: "IDEAS", status: "PENDING", failure: null, language: "en", scopes: [], own: false, revision: 0,
      createdAt: "2026-12-19T10:00:00Z", request: {}, content: null,
    };
    await show("ideas");
    await tap("New ideas");
    api.createCreation.mockResolvedValue({ creation });
    api.getCreation.mockResolvedValue({ creation });
    api.getCredits.mockResolvedValue(credits(90));
    await tap("Create");
    expect(store.getState().credits.total).toBe(90);
    api.getCredits.mockResolvedValue(credits(93));
    api.getCreation.mockResolvedValue({ creation: { ...creation, status: "FAILED", failure: "AI_TIMEOUT" } });
    await act(() => creations.getState().refresh("c"));
    await act(async () => {});
    expect(store.getState().credits.total).toBe(93);
    expect(screen.getAllByText(/The credits were returned/).length).toBeGreaterThan(0);
  });

  it("after a lost answer the same request goes out again, so that it is charged once", async () => {
    await show("ideas");
    await tap("New ideas");
    api.createCreation.mockRejectedValue(new Error("network"));
    await tap("Create");
    await tap("Create");
    const [[first], [second]] = api.createCreation.mock.calls;
    expect(second).toEqual(first);
  });
});

it("another account never sees the balance of this one, also when the answer comes late", async () => {
  let answer;
  api.getCredits.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  const loading = store.getState().load();
  useAuthStore.setState({ user: { id: "b" } });
  answer(credits(77));
  await loading;
  expect(store.getState().credits).toBeNull();
});
