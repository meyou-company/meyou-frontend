/**
 * «My balance» (parity with Mobile tests/components/Wallet.test.tsx). The server has no balance, payments, referral
 * links or payouts yet: the page never shows an amount of its own. Real: the VIP switch of my own profile.
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const me = vi.hoisted(() => vi.fn());
vi.mock("../../services/auth", () => ({ authApi: { me } }));
const getPricing = vi.hoisted(() => vi.fn());
vi.mock("../../services/pricingApi", () => ({ pricingApi: { get: getPricing } }));

import { SUPPORTED_LOCALES } from "../../i18n/config";
import { changeLanguage, i18n, initI18n } from "../../i18n";
import { PRICING_ANSWER } from "../../test/pricingFixture";
import { useAuthStore } from "../../zustand/useAuthStore";
import { usePricingStore } from "../../zustand/usePricingStore";
import Wallet from "./Wallet";

const onGoBack = vi.fn();
const onGoNotifications = vi.fn();
const Path = () => {
  const { pathname, search } = useLocation();
  return <div data-testid="path">{pathname + search}</div>;
};
const show = () =>
  render(
    <MemoryRouter initialEntries={["/wallet"]}>
      <Wallet onGoBack={onGoBack} onGoNotifications={onGoNotifications} />
      <Path />
    </MemoryRouter>,
  );
const signIn = (user) => useAuthStore.setState({ user });
const never = () => new Promise(() => {});
const w = (key) => i18n.t(`walletPage.${key}`);

beforeAll(() => initI18n());
beforeEach(async () => {
  await changeLanguage("en");
  vi.clearAllMocks();
  me.mockImplementation(never);
  getPricing.mockResolvedValue(PRICING_ANSWER);
  usePricingStore.setState({ pricing: null });
  signIn({ id: "u-1", vipEnabled: true });
});
afterEach(() => {
  cleanup();
  signIn(null);
});

describe("VIP earnings", () => {
  it("VIP on: statistics, the earning per new subscriber and the referral block", async () => {
    show();
    for (const key of ["subscribers", "payments", "earned", "perSubscriberTitle", "referralTitle"]) {
      expect(screen.getByText(w(key)), key).toBeTruthy();
    }
    expect(await screen.findByText("€1.99")).toBeTruthy();
    expect(screen.queryByText(w("vipEnable"))).toBeNull();
  });

  it("the earning comes only from the server: «—» without an answer", async () => {
    getPricing.mockRejectedValue(new Error("Network Error"));
    const { container } = show();
    await act(async () => {});
    const earn = container.querySelector(".wallet-earn");
    expect(earn.textContent).toContain("—");
    expect(earn.textContent).toContain("not available yet");
    expect(earn.textContent).not.toMatch(/\d/);
  });

  it("VIP off: no earnings; the button opens the VIP switch", () => {
    signIn({ id: "u-1", vipEnabled: false });
    show();
    for (const key of ["earned", "perSubscriberTitle", "referralTitle"]) expect(screen.queryByText(w(key))).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: w("vipEnable") }));
    expect(screen.getByTestId("path").textContent).toBe("/settings/vip-access");
  });

  it("reads the switch again: it was changed on another device", async () => {
    signIn({ id: "u-1", vipEnabled: false });
    me.mockResolvedValue({ id: "u-1", vipEnabled: true });
    show();
    expect(await screen.findByText(w("perSubscriberTitle"))).toBeTruthy();
    expect(me).toHaveBeenCalledWith({ force: true });
  });

  it("unknown: loading, then an error with «Retry», never «VIP off»", async () => {
    signIn({ id: "u-1" });
    let fail;
    me.mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)));
    show();
    expect(screen.getByRole("status")).toBeTruthy();
    await act(async () => fail(new Error("Network Error")));
    expect(screen.getByRole("alert").textContent).not.toMatch(/Network Error|undefined/);
    expect(screen.queryByText(w("vipOff"))).toBeNull();
    me.mockResolvedValue({ id: "u-1", vipEnabled: true });
    fireEvent.click(screen.getByRole("button", { name: i18n.t("common.retry") }));
    expect(await screen.findByText(w("perSubscriberTitle"))).toBeTruthy();
  });

  it("an answer without the switch is an error too", async () => {
    signIn({ id: "u-1" });
    me.mockResolvedValue({ id: "u-1" });
    show();
    expect((await screen.findByRole("alert")).querySelector("p").textContent).not.toBe("");
  });

  it("a failed refresh keeps the known state", async () => {
    me.mockRejectedValue(new Error("Network Error"));
    show();
    await act(async () => {});
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText(w("perSubscriberTitle"))).toBeTruthy();
  });

  it("a late answer of the previous account does not reach the next one", async () => {
    let answer;
    me.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    show();
    await act(async () => signIn({ id: "u-2", vipEnabled: false }));
    await act(async () => answer({ id: "u-1", vipEnabled: true }));
    expect(useAuthStore.getState().user).toEqual({ id: "u-2", vipEnabled: false });
    expect(screen.getByText(w("vipOff"))).toBeTruthy();
  });
});

describe("no invented money", () => {
  it("every amount is «—» and is read as not available; no demo numbers, no buttons without an effect", () => {
    const { container } = show();
    const amounts = [...container.querySelectorAll(".wallet-amount")];
    expect(amounts).toHaveLength(7);
    for (const amount of amounts) {
      expect(amount.querySelector(".wallet-amount__value").textContent).toBe("—");
      expect(amount.textContent).toContain("not available yet");
    }
    expect(container.textContent).not.toMatch(/50\.00|5\.00|30\.00|0\.00/);
    expect(screen.getAllByRole("button")).toHaveLength(2); // back, notifications
  });

  it("the division of a payment with the platform is nowhere", async () => {
    for (const lng of SUPPORTED_LOCALES) {
      await changeLanguage(lng);
      const { container, unmount } = show();
      await act(async () => {});
      if (lng === "uk") expect(container.querySelector(".wallet-earn__value").textContent).toMatch(/^1,99\s€$/);
      expect(container.textContent, lng).not.toMatch(/4[.,]99|2[.,]99|3[.,]00/);
      unmount();
    }
  });
});

describe("VIP rules", () => {
  it("paid once, a new payment after leaving, no refund: the approved text", async () => {
    await changeLanguage("uk");
    show();
    const rule = screen.getAllByRole("listitem")[0].textContent;
    expect(rule).toContain("не передбачає щомісячних списань");
    expect(rule).toContain("для повторної активації необхідна нова оплата");
    expect(rule).toContain("не є підставою для повернення коштів");
  });
});

describe("navigation", () => {
  it("back, notifications and the VIP list", () => {
    show();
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
    const { container } = show();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(i18n.t("profile.myBalance"));
    expect(container.textContent).not.toMatch(/walletPage\.|friends\.page|\{\{/);
    if (lng !== "en") expect(w("offText")).not.toBe(i18n.getFixedT("en")("walletPage.offText"));
  });
});
