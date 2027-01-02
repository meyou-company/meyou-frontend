import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

vi.mock("../../../../services/pricingApi", () => ({ pricingApi: { get: vi.fn() } }));

import { changeLanguage, i18n, initI18n } from "../../../../i18n";
import { SUPPORTED_LOCALES } from "../../../../i18n/config";
import { pricingApi } from "../../../../services/pricingApi";
import { PRICING_ANSWER } from "../../../../test/pricingFixture";
import { usePricingStore } from "../../../../zustand/usePricingStore";
import VipAccessInfoModal from "./VipAccessInfoModal";

const show = async (props) => {
  const view = render(<VipAccessInfoModal isOpen onClose={() => {}} {...props} />);
  await act(async () => {});
  return view;
};
const dialog = () => screen.getByRole("dialog").textContent;

beforeAll(() => initI18n());
beforeEach(() => {
  vi.resetAllMocks();
  usePricingStore.setState({ pricing: null });
  pricingApi.get.mockResolvedValue(PRICING_ANSWER);
});
afterEach(cleanup);

it.each([...SUPPORTED_LOCALES])("%s: the price of the server, paid once; still nothing to pay with", async (lng) => {
  await changeLanguage(lng);
  await show({ variant: "purchase" });
  expect(dialog()).toMatch(/4[.,]99/);
  expect(dialog()).toContain("€");
  expect(dialog()).not.toMatch(/2[.,]99|1[.,]99|\{\{|vipAccess\./);
  expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([i18n.t("profile.vipAccess.gotIt")]);
});

it("no price while it is unknown, and none where VIP is off or the chat is locked", async () => {
  await changeLanguage("en");
  pricingApi.get.mockRejectedValue(new Error("Network Error"));
  const { unmount } = await show({ variant: "purchase" });
  expect(dialog()).toContain("Payment will be available soon");
  expect(dialog()).not.toMatch(/\d/);
  unmount();
  pricingApi.get.mockClear();
  for (const variant of ["info", "chatLocked"]) {
    const view = await show({ variant });
    expect(dialog()).not.toMatch(/\d/);
    view.unmount();
  }
  render(<VipAccessInfoModal isOpen={false} variant="purchase" />);
  expect(pricingApi.get).not.toHaveBeenCalled();
});

it("the window is read right to left in Arabic only", async () => {
  for (const [lng, dir] of [["ar", "rtl"], ["uk", "ltr"]]) {
    await changeLanguage(lng);
    for (const variant of ["purchase", "chatLocked"]) {
      const view = await show({ variant });
      expect(screen.getByRole("dialog").getAttribute("dir")).toBe(dir);
      view.unmount();
    }
  }
});
