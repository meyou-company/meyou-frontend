/**
 * «My balance» (parity with Mobile tests/components/Wallet.test.tsx): only numbers of the server, sales apart from the
 * earning and from the money for a payout, and «—» (never a zero) without an answer.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const me = vi.hoisted(() => vi.fn());
vi.mock("../../services/auth", () => ({ authApi: { me } }));
const api = vi.hoisted(() => ({
  overview: vi.fn(),
  statistics: vi.fn(),
  entries: vi.fn(),
  referral: vi.fn(),
  claimReferral: vi.fn(),
  payoutQuote: vi.fn(),
  requestPayout: vi.fn(),
}));
vi.mock("../../services/walletApi", () => ({ walletApi: api }));
const copyText = vi.hoisted(() => vi.fn());
vi.mock("../../utils/copyText", () => ({ copyText }));

import { SUPPORTED_LOCALES } from "../../i18n/config";
import { changeLanguage, i18n, initI18n } from "../../i18n";
import { entry, REFERRAL, statistics, WALLET_BUSY, WALLET_ZERO } from "../../test/walletFixture";
import { useAuthStore } from "../../zustand/useAuthStore";
import Wallet from "./Wallet";

const onGoBack = vi.fn();
const onGoNotifications = vi.fn();
const Path = () => {
  const { pathname, search } = useLocation();
  return <div data-testid="path">{pathname + search}</div>;
};
const show = async () => {
  const view = render(
    <MemoryRouter initialEntries={["/wallet"]}>
      <Wallet onGoBack={onGoBack} onGoNotifications={onGoNotifications} />
      <Path />
    </MemoryRouter>,
  );
  await act(async () => {});
  return view;
};
const signIn = (user) => useAuthStore.setState({ user });
const w = (key, options) => i18n.t(`walletPage.${key}`, options);
const card = (key) => within(screen.getByRole("region", { name: w(key) }));
/** Values under one label, in the order of the page. */
const values = (root, key) =>
  [...root.querySelectorAll(".wallet-amount")]
    .filter((a) => a.querySelector(".wallet-amount__label").textContent === w(key))
    .map((a) => a.querySelector(".wallet-amount__value").textContent);
const down = Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" });

beforeAll(() => initI18n());
beforeEach(async () => {
  await changeLanguage("en");
  vi.clearAllMocks();
  me.mockImplementation(() => new Promise(() => {}));
  api.overview.mockResolvedValue(WALLET_ZERO);
  api.statistics.mockResolvedValue(statistics());
  api.entries.mockResolvedValue({ items: [], nextCursor: null });
  api.referral.mockResolvedValue(REFERRAL);
  copyText.mockResolvedValue(true);
  signIn({ id: "u-1", vipEnabled: true });
});
afterEach(() => {
  cleanup();
  signIn(null);
});

describe("payments are not connected", () => {
  it("real zeros, the explanation, no approved terms and a closed withdrawal", async () => {
    const { container } = await show();
    expect(values(container, "available")).toEqual(["€0.00"]);
    expect(screen.getByText(w("offTitle"))).toBeTruthy();
    expect(screen.getByRole("button", { name: w("withdraw") }).disabled).toBe(true);
    expect(screen.getByText(w("infoRewardNone"))).toBeTruthy();
    expect(screen.getByText(w("chartEmpty"))).toBeTruthy();
    // No reward, percentage or example of the task is named anywhere.
    expect(container.textContent).not.toMatch(/1[.,]99|2[.,]00|4[.,]99|\d\s?%/);
  });

  it("VIP off: the switch is offered, the history stays", async () => {
    signIn({ id: "u-1", vipEnabled: false });
    await show();
    expect(screen.getByText(w("historyEmpty"))).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: w("vipEnable") }));
    expect(screen.getByTestId("path").textContent).toBe("/settings/vip-access");
  });
});

describe("no answer is not a zero", () => {
  it("«—» everywhere, a retry, then the numbers", async () => {
    for (const key of ["overview", "statistics", "entries", "referral"]) api[key].mockRejectedValue(down);
    const { container } = await show();
    for (const amount of container.querySelectorAll(".wallet-amount")) {
      expect(amount.textContent).toContain("—");
      expect(amount.textContent).toContain("not available yet");
    }
    expect(screen.queryByText(w("historyEmpty"))).toBeNull();
    expect(screen.queryByText(w("offTitle"))).toBeNull();
    api.overview.mockResolvedValue(WALLET_BUSY);
    fireEvent.click(screen.getAllByRole("button", { name: i18n.t("common.retry") })[0]);
    await waitFor(() => expect(values(container, "available")).toEqual(["€123.45"]));
  });

  it("an older API (404) says «unavailable»", async () => {
    api.overview.mockRejectedValue({ response: { status: 404 } });
    await show();
    expect(screen.getByText(w("unavailable"))).toBeTruthy();
  });

  it("a late answer of the previous account is dropped", async () => {
    let answer;
    api.overview.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const { container } = await show();
    await act(async () => signIn({ id: "u-2", vipEnabled: true }));
    await act(async () => answer(WALLET_BUSY));
    expect(values(container, "available")).toEqual(["€0.00"]);
  });
});

describe("sales, earning and available money are three numbers", () => {
  beforeEach(() => {
    api.overview.mockResolvedValue(WALLET_BUSY);
    api.statistics.mockResolvedValue(statistics({ salesCents: 998, netSalesCents: 998, netCents: 360, purchases: 2 }));
  });

  it("the main figure of the wallet is the available money; total sales are large in the statistics", async () => {
    const { container } = await show();
    expect(container.querySelector(".wallet-hero .wallet-amount__value").textContent).toBe("€123.45");
    const sales = container.querySelector(".wallet-sales");
    expect(sales.textContent).toContain("€998.00");
    expect(sales.textContent).toContain("not your income");
    expect(values(container, "net")).toEqual(["€221.45", "€3.60"]);
    expect([values(container, "pending"), values(container, "reserved")]).toEqual([["€21.00"], ["€33.00"]]);
    expect(values(container, "withdrawn")).toEqual(["€44.00", "€0.00"]);
    expect(values(container, "activeSubscribers")).toEqual(["7"]);
    expect(values(container, "purchases")).toEqual(["200", "2"]);
  });

  it("a period asks the server in the time zone of the person and does not change the balance", async () => {
    const { container } = await show();
    expect(api.statistics).toHaveBeenLastCalledWith({ period: "LAST_30_DAYS", timeZone: expect.any(String) });
    api.statistics.mockResolvedValue(statistics({ salesCents: 499 }));
    fireEvent.click(screen.getByRole("button", { name: w("period.TODAY") }));
    await waitFor(() => expect(values(container, "sales")).toEqual(["€4.99"]));
    expect(api.statistics).toHaveBeenLastCalledWith(expect.objectContaining({ period: "TODAY" }));
    expect(values(container, "available")).toEqual(["€123.45"]);
    expect(api.overview).toHaveBeenCalledTimes(1);
  });

  it("a custom period needs two dates in order", async () => {
    await show();
    fireEvent.click(screen.getByRole("button", { name: w("period.CUSTOM") }));
    const set = (side, value) => fireEvent.change(screen.getByLabelText(w(side)), { target: { value } });
    const apply = () => fireEvent.click(screen.getByRole("button", { name: w("apply") }));
    set("from", "2026-12-31");
    set("to", "2026-12-01");
    apply();
    expect(screen.getByRole("alert").textContent).toBe(w("dateInvalid"));
    expect(api.statistics).toHaveBeenCalledTimes(1);
    set("from", "2026-11-01");
    apply();
    await waitFor(() =>
      expect(api.statistics).toHaveBeenLastCalledWith(
        expect.objectContaining({ period: "CUSTOM", from: "2026-11-01", to: "2026-12-01" }),
      ),
    );
  });

  it("the chart has a table with the same numbers", async () => {
    const { container } = await show();
    expect(container.querySelectorAll(".wallet-chart__bar")).toHaveLength(6);
    const rows = container.querySelectorAll(".wallet-chart__table tbody tr");
    expect([...rows].map((r) => r.textContent)).toEqual(["Dec 31, 2026€9.98€3.60"]);
  });

  it("an approved rule is shown as the server gives it", async () => {
    await show();
    const info = card("infoTitle");
    expect(info.getByText(/12\.5%/)).toBeTruthy();
    expect(info.getByText(w("infoHold", { days: 9 }))).toBeTruthy();
    expect(info.getByText(w("infoPayoutTerms", { min: "€10.00" }))).toBeTruthy();
  });
});

describe("withdrawal", () => {
  beforeEach(() => api.overview.mockResolvedValue(WALLET_BUSY));

  it("fee and final amount first, then one confirmed request", async () => {
    api.payoutQuote.mockResolvedValue({ amountCents: 1250, feeCents: 50, netCents: 1200 });
    api.requestPayout.mockRejectedValueOnce(down).mockResolvedValue({});
    await show();
    fireEvent.click(screen.getByRole("button", { name: w("withdraw") }));
    fireEvent.change(screen.getByLabelText(new RegExp(w("payout.amount"))), { target: { value: "12,50" } });
    fireEvent.click(screen.getByRole("button", { name: w("payout.check") }));
    expect(await screen.findByText("€12.00")).toBeTruthy();
    expect(api.requestPayout).not.toHaveBeenCalled();
    // A lost answer and a second click are the same payout.
    fireEvent.click(screen.getByRole("button", { name: w("payout.confirm") }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: w("payout.confirm") }));
    await waitFor(() => expect(api.overview).toHaveBeenCalledTimes(2));
    const [[a], [b]] = api.requestPayout.mock.calls;
    expect(a).toEqual({ clientId: expect.any(String), amountCents: 1250, feeCents: 50, currency: "EUR" });
    expect(b.clientId).toBe(a.clientId);
  });

  it("a wrong amount is not sent", async () => {
    await show();
    fireEvent.click(screen.getByRole("button", { name: w("withdraw") }));
    for (const value of ["", "0", "-5", "1.234", "abc"]) {
      fireEvent.change(screen.getByLabelText(new RegExp(w("payout.amount"))), { target: { value } });
      fireEvent.click(screen.getByRole("button", { name: w("payout.check") }));
      expect(screen.getByRole("alert").textContent).toBe(w("payout.invalid"));
    }
    expect(api.payoutQuote).not.toHaveBeenCalled();
  });
});

describe("referral link", () => {
  it("the link of the server, copy, share and numbers apart from the sales", async () => {
    const share = vi.fn().mockResolvedValue();
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { share }));
    const { container } = await show();
    expect(screen.getByLabelText(w("referralLink")).value).toBe(REFERRAL.url);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("live.copyLink") }));
    expect(copyText).toHaveBeenCalledWith(REFERRAL.url);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("live.share") }));
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: REFERRAL.url }));
    vi.unstubAllGlobals();
    expect(values(container, "invited")).toEqual(["6"]);
    expect(values(container, "registrations")).toEqual(["5"]);
    expect(values(container, "referralPurchases")).toEqual(["3"]);
    expect(values(container, "referralSales")).toEqual(["€14.97"]);
    expect(screen.getByText(w("referralNote"))).toBeTruthy();
  });
});

describe("history", () => {
  it("sale and earning are told apart; filter and next page", async () => {
    api.entries.mockResolvedValue({
      items: [entry(), entry({ id: "cccccccc-1", type: "CREATOR_EARNING", status: "PENDING", amountCents: 180, affectsBalance: true })],
      nextCursor: "next",
    });
    await show();
    const list = card("historyTitle");
    const [sale, earning] = list.getAllByRole("listitem").map((li) => li.textContent);
    expect(sale).toContain("€4.99");
    expect(sale).toContain(w("notBalance"));
    expect(sale).toContain("BBBBBBBB");
    expect(earning).toContain("+€1.80");
    expect(earning).toContain(w("status.PENDING"));
    api.entries.mockResolvedValue({ items: [entry({ id: "dddddddd-1" })], nextCursor: null });
    fireEvent.click(screen.getByRole("button", { name: w("more") }));
    await waitFor(() => expect(list.getAllByRole("listitem")).toHaveLength(3));
    expect(api.entries).toHaveBeenLastCalledWith({ limit: 20, cursor: "next" });
    fireEvent.click(screen.getByRole("button", { name: w("filter.PAYOUTS") }));
    await waitFor(() => expect(list.getAllByRole("listitem")).toHaveLength(1));
    expect(api.entries).toHaveBeenLastCalledWith({ limit: 20, type: "PAYOUTS" });
  });
});

describe("VIP rules and navigation", () => {
  it("paid once, a new payment after leaving, no automatic refund, the rights by law", async () => {
    await changeLanguage("uk");
    await show();
    const rules = card("rulesTitle").getAllByRole("listitem").map((li) => li.textContent);
    expect(rules[0]).toContain("не передбачає щомісячних списань");
    expect(rules[0]).toContain("для повторної активації необхідна нова оплата");
    expect(rules.at(-1)).toContain("не обмежують прав");
  });

  it("back, notifications and the VIP list", async () => {
    await show();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("common.back") }));
    fireEvent.click(screen.getByRole("button", { name: i18n.t("navigation.notifications") }));
    expect(onGoBack).toHaveBeenCalledTimes(1);
    expect(onGoNotifications).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("link", { name: new RegExp(w("reportHint")) }));
    expect(screen.getByTestId("path").textContent).toBe("/friends?tab=vip");
  });
});

describe("languages", () => {
  it.each([...SUPPORTED_LOCALES])("%s: no missing text", async (lng) => {
    await changeLanguage(lng);
    api.overview.mockResolvedValue(WALLET_BUSY);
    api.entries.mockResolvedValue({ items: [entry()], nextCursor: null });
    const { container } = await show();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(i18n.t("profile.myBalance"));
    expect(container.textContent).not.toMatch(/walletPage\.|friends\.page|menu\.|live\.|\{\{/);
    if (lng !== "en") expect(w("offText")).not.toBe(i18n.getFixedT("en")("walletPage.offText"));
  });
});
