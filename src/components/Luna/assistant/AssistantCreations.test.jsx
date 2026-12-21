import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LunaAssistant from "./LunaAssistant";
import { lunaAssistantApi as api } from "../../../services/lunaAssistantApi";
import { useAuthStore } from "../../../zustand/useAuthStore";
import { useLunaAssistantStore as assistant } from "../../../zustand/useLunaAssistantStore";
import { useLunaCreationsStore as store } from "../../../zustand/useLunaCreationsStore";
import { usePostComposerTransferStore as transfer } from "../../../zustand/usePostComposerTransferStore";
import { LUNA_CONSENT_TEXT_VERSION } from "../../../utils/lunaAssistant";
import en from "../../../i18n/locales/en.json";

const t = (key, options = {}) => {
  const text = key.split(".").reduce((node, part) => node?.[part], en);
  if (typeof text !== "string") return options.defaultValue ?? key;
  return text.replace(/{{(\w+)}}/g, (_, name) => options[name] ?? "");
};
vi.mock("react-i18next", async (original) => ({
  ...(await original()),
  useTranslation: () => ({ t, i18n: { language: "en" } }),
}));
vi.mock("../../../services/lunaAssistantApi", () => ({
  lunaAssistantApi: Object.fromEntries(
    ["getState", "getStats", "listReports", "latestReport", "createReport", "createCreation", "listCreations",
      "getCreation", "editCreation", "editPlanItem", "deletePlanItem", "deleteCreation", "deleteAllCreations",
    ].map((name) => [name, vi.fn()]),
  ),
}));

const state = (over = {}) => ({
  available: true, status: "ACTIVE", textVersion: LUNA_CONSENT_TEXT_VERSION, catalog: { neverAccessed: [] },
  consent: { scopes: ["POSTS"], restrictedContent: false, grantedAt: "2026-12-19T09:00:00Z" },
  aiAnalysisAvailable: true, creationsAvailable: true, ownDrafts: 0, ...over,
});
const quota = (used = 0) => ({ day: { limit: 5, used, resetAt: "2026-12-20T00:00:00Z" }, month: { limit: 9, used, resetAt: null } });
const limits = { available: true, plans: quota(), texts: quota(), maxPlanItems: 17, maxIdeas: 10 };
const base = { status: "READY", failure: null, language: "en", scopes: ["POSTS"], own: false, revision: 1, createdAt: "2026-12-19T10:00:00Z", editedAt: null };
const item = (id, date, over = {}) => ({
  id, date, format: "PHOTO", topic: "Coffee", idea: "Show the cup", title: `Title ${id}`, description: "Short", purpose: "ENGAGE",
  designTip: "Daylight", callToAction: "Tell me yours", hashtags: ["#coffee"], done: false, ...over,
});
const plan = (items, over = {}) => ({
  ...base, id: "p1", kind: "PLAN", request: { goal: "BUSINESS" }, content: { personal: "LITTLE", title: "My plan", items }, ...over,
});
const draft = (over = {}) => ({
  ...base, id: "d1", kind: "DRAFT", request: { type: "POST_TEXT" },
  content: { personal: "ENOUGH", title: "Morning", text: "Good <b>morning</b>", hashtags: ["#coffee"] }, ...over,
});
const Path = () => <output data-testid="path">{useLocation().pathname}</output>;
const show = (view, over) => {
  assistant.setState({ assistant: state(over), mode: "assistant", view });
  return render(
    <MemoryRouter initialEntries={["/feed"]}>
      <LunaAssistant appearance="MOON" />
      <Path />
    </MemoryRouter>,
  );
};
const button = (name) => screen.getByRole("button", { name });
const settle = () => act(async () => {});

beforeEach(() => {
  vi.resetAllMocks();
  assistant.getState().reset();
  store.getState().reset();
  transfer.setState({ offer: null });
  useAuthStore.setState({ user: { id: "a" } });
  api.listCreations.mockResolvedValue({ items: [], nextCursor: null, limits });
  api.listReports.mockResolvedValue({ items: [], nextCursor: null, limits: null });
  api.latestReport.mockResolvedValue({ report: null });
});

describe("new plan", () => {
  it("asks for goal, length, frequency and formats, and stops a plan that is too large", async () => {
    show("plan");
    await settle();
    fireEvent.click(button("New content plan"));
    fireEvent.change(screen.getByLabelText("Goal"), { target: { value: "BUSINESS" } });
    fireEvent.click(button("30 days"));
    fireEvent.click(button("7"));
    expect(screen.getByText(/That makes 30 entries, and 17 is the most/)).toBeTruthy();
    expect(button("Create").disabled).toBe(true);
    fireEvent.click(button("4"));
    fireEvent.click(button("Story"));
    expect(screen.getByText("Entries in the plan: 17")).toBeTruthy();
    expect(screen.getByText(/Nothing is published automatically/)).toBeTruthy();
    api.createCreation.mockResolvedValue({ creation: plan(null, { status: "PENDING", content: null }) });
    api.getCreation.mockResolvedValue({ creation: plan(null, { status: "PENDING", content: null }) });
    await act(async () => fireEvent.click(button("Create")));
    expect(api.createCreation).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "PLAN", goal: "BUSINESS", days: 30, perWeek: 4, formats: ["POST", "PHOTO"], language: "en",
        startDate: expect.stringMatching(/^\d{4}-\d\d-\d\d$/), clientNonce: expect.any(String),
      }),
    );
    expect(screen.getByText("Lun is writing for you…")).toBeTruthy();
  });

  it("cannot be started while the server does not offer it, saved ones stay", async () => {
    api.listCreations.mockResolvedValue({
      items: [{ ...plan(null, { content: undefined }), summary: { title: "Old plan", items: 2, done: 1, from: "2026-12-20", to: "2026-12-22" } }],
      nextCursor: null, limits: { available: false, plans: null, texts: null },
    });
    show("plan", { creationsAvailable: false });
    await settle();
    expect(button("New content plan").disabled).toBe(true);
    expect(screen.getByText(/Everything you have saved is available/)).toBeTruthy();
    expect(button(/Old plan/)).toBeTruthy();
  });

  it("explains a used up limit", async () => {
    api.listCreations.mockResolvedValue({ items: [], nextCursor: null, limits: { ...limits, texts: quota(5) } });
    show("ideas");
    await settle();
    fireEvent.click(button("New ideas"));
    expect(screen.getByText(/You have used today’s ideas and drafts\. Available again/)).toBeTruthy();
    expect(button("Create").disabled).toBe(true);
  });
});

describe("plan", () => {
  const open = async (items) => {
    api.getCreation.mockResolvedValue({ creation: plan(items) });
    show("plan");
    await act(async () => store.getState().open("p1"));
  };

  it("shows days, ticks off, moves and deletes without publishing or asking the AI", async () => {
    const items = [item("1", "2027-01-04"), item("2", "2027-01-06"), item("3", "2027-01-06", { format: "LIVE" })];
    await open(items);
    expect(screen.getByText(/The plan publishes nothing/)).toBeTruthy();
    expect(screen.getByText(/part of the advice is general/)).toBeTruthy();
    fireEvent.click(button(/January 6.*entries – 2/));
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    fireEvent.click(button(/Title 2/));
    expect(screen.getByText("Daylight")).toBeTruthy();
    expect(screen.getByText("Start a conversation")).toBeTruthy();

    api.editPlanItem.mockResolvedValue({ creation: plan([items[0], { ...items[1], done: true }, items[2]], { revision: 2 }) });
    await act(async () => fireEvent.click(screen.getByRole("checkbox", { name: "Done: Title 2" })));
    expect(api.editPlanItem).toHaveBeenLastCalledWith("p1", "2", { done: true, revision: 1 });
    expect(screen.getByText("Done: 1 of 3")).toBeTruthy();

    fireEvent.click(button("Edit"));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Date"), { target: { value: "2027-01-04" } });
    fireEvent.change(dialog.getByLabelText("Topic"), { target: { value: "Tea" } });
    await act(async () => fireEvent.click(dialog.getByRole("button", { name: "Save" })));
    expect(api.editPlanItem).toHaveBeenLastCalledWith("p1", "2", { date: "2027-01-04", topic: "Tea", revision: 2 });

    fireEvent.click(button("Delete"));
    api.deletePlanItem.mockResolvedValue({ creation: plan([items[0], items[2]], { revision: 3 }) });
    await act(async () => fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" })));
    expect(api.deletePlanItem).toHaveBeenCalledWith("p1", "2", 2);
    expect(screen.queryByText("Title 2")).toBeNull();
    expect(api.createCreation).not.toHaveBeenCalled();
    expect(transfer.getState().offer).toBeNull();
  });

  it("turns an entry into the request for a draft, which still needs a tap", async () => {
    await open([item("1", "2027-01-04", { format: "VIDEO" })]);
    fireEvent.click(button("Write a draft"));
    expect(screen.getByLabelText("What to write").value).toBe("VIDEO_SCRIPT");
    expect(screen.getByLabelText("Topic").value).toBe("Title 1. Show the cup");
    expect(api.createCreation).not.toHaveBeenCalled();
  });
});

describe("drafts", () => {
  const open = async (over) => {
    api.getCreation.mockResolvedValue({ creation: draft(over) });
    await act(async () => store.getState().open("d1"));
  };

  it("edits and saves, and keeps unsaved text when the user leaves the screen", async () => {
    show("drafts");
    await open();
    expect(screen.getByLabelText("Text").value).toBe("Good <b>morning</b>");
    expect(button("Save").disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Text"), { target: { value: "Good evening" } });
    expect(screen.getByText("There are unsaved changes")).toBeTruthy();
    fireEvent.click(button("Back"));
    await open();
    expect(screen.getByLabelText("Text").value).toBe("Good evening");
    api.editCreation.mockResolvedValue({
      creation: draft({ own: true, revision: 2, content: { title: "Morning", text: "Good evening", hashtags: ["#coffee"] } }),
    });
    await act(async () => fireEvent.click(button("Save")));
    expect(api.editCreation).toHaveBeenCalledWith("d1", {
      title: "Morning", text: "Good evening", hashtags: ["#coffee"], revision: 1,
    });
    expect(screen.getByText(/it is yours and stays/)).toBeTruthy();
    expect(screen.getByText("Saved").getAttribute("role")).toBe("status");
  });

  it("warns when the draft was changed elsewhere, and can show that version", async () => {
    show("drafts");
    await open();
    fireEvent.change(screen.getByLabelText("Text"), { target: { value: "Mine" } });
    expect(screen.queryByText(/changed on another device/)).toBeNull();
    api.editCreation.mockRejectedValue({ response: { status: 409, data: { code: "LUNA_CREATION_CHANGED" } } });
    api.getCreation.mockResolvedValue({
      creation: draft({ revision: 2, content: { title: "Morning", text: "Theirs", hashtags: [] } }),
    });
    await act(async () => fireEvent.click(button("Save")));
    expect(screen.getByLabelText("Text").value).toBe("Mine");
    expect(screen.getByText(/changed on another device/)).toBeTruthy();
    expect(screen.queryByText(en.lunaAssistant.creations.errors.LUNA_CREATION_CHANGED)).toBeNull();
    fireEvent.click(button("Show the saved version"));
    expect(screen.getByLabelText("Text").value).toBe("Theirs");
    expect(screen.queryByText(/changed on another device/)).toBeNull();
  });

  it("goes to the post editor only after a tap", async () => {
    show("drafts");
    await open();
    expect(transfer.getState().offer).toBeNull();
    fireEvent.click(button("Use in a post"));
    expect(screen.getByTestId("path").textContent).toBe("/profile");
    expect(transfer.getState().offer).toEqual({ userId: "a", text: "Good <b>morning</b>\n\n#coffee" });
  });

  it("stay reachable without a consent once they are the user's own", async () => {
    show("home", { status: "OFF", consent: null, creationsAvailable: false, ownDrafts: 1 });
    expect(screen.queryByRole("navigation")).toBeNull();
    await act(async () => fireEvent.click(button("My edited drafts: 1")));
    expect(api.listCreations).toHaveBeenCalledWith("DRAFT", undefined);
    expect(screen.queryByRole("button", { name: "New draft" })).toBeNull();
    fireEvent.click(button("Back"));
    expect(button("Connect the personal assistant")).toBeTruthy();
  });
});

describe("strategy", () => {
  it("shows the goal, plain text, real numbers and no promise", async () => {
    api.getCreation.mockResolvedValue({
      creation: {
        ...base, id: "s1", kind: "STRATEGY", request: { goal: "PERSONAL_BRAND", formats: ["VIDEO"] },
        content: {
          version: 1, personal: "NONE", summary: "<i>Short</i>", facts: [{ key: "posts.likes", category: "POSTS", value: 1234 }],
          pillars: [{ title: "Craft", text: "Show how", basis: ["posts.likes"], formats: ["VIDEO", "TOMORROW"] }],
          steps: [{ title: "Start", text: "One clip", basis: [] }],
        },
      },
    });
    show("home");
    await act(async () => store.getState().open("s1"));
    expect(screen.getByText("<i>Short</i>")).toBeTruthy();
    expect(screen.getByText("Personal brand")).toBeTruthy();
    expect(screen.getByText("1,234")).toBeTruthy();
    expect(screen.getByText(/nobody can guarantee/)).toBeTruthy();
    expect(screen.getByText(/none of your personal data/)).toBeTruthy();
    expect(screen.queryByText(/TOMORROW/)).toBeNull();
    fireEvent.click(button("Make a content plan"));
    expect(screen.getByLabelText("Goal").value).toBe("PERSONAL_BRAND");
  });
});
