import { beforeEach, expect, it, vi } from "vitest";

vi.mock("../services/pricingApi", () => ({ pricingApi: { get: vi.fn() } }));

import { pricingApi } from "../services/pricingApi";
import { PRICING_ANSWER } from "../test/pricingFixture";
import { readPricing, usePricingStore } from "./usePricingStore";

const known = {
  currency: "EUR", vipCents: 499, rewardCents: 199, lunaFreeCents: 0, lunaPremiumCents: 399, lunaPremiumDays: 30,
};
const load = () => usePricingStore.getState().load();
const pricing = () => usePricingStore.getState().pricing;

beforeEach(() => {
  vi.resetAllMocks();
  usePricingStore.setState({ pricing: null });
});

it("reads the answer; anything incomplete is unknown, never a zero", () => {
  expect(readPricing(PRICING_ANSWER)).toEqual(known);
  for (const answer of [
    undefined,
    "<html>",
    {},
    { ...PRICING_ANSWER, currency: "euro" },
    { ...PRICING_ANSWER, vipAccess: {} },
    { ...PRICING_ANSWER, vipOwnerReward: { amountCents: "199" } },
    { ...PRICING_ANSWER, lunaAi: { free: { priceCents: 0 } } },
  ]) {
    expect(readPricing(answer)).toBeNull();
  }
});

it("asks once at a time and keeps known prices when a refresh fails", async () => {
  pricingApi.get.mockResolvedValueOnce(PRICING_ANSWER);
  await Promise.all([load(), load()]);
  expect(pricingApi.get).toHaveBeenCalledTimes(1);
  expect(pricing()).toEqual(known);
  pricingApi.get.mockRejectedValueOnce(new Error("Network Error"));
  await load();
  expect(pricing()).toEqual(known);
  pricingApi.get.mockResolvedValueOnce({});
  await load();
  expect(pricing()).toEqual(known);
});

it("an older backend without the route: no prices", async () => {
  pricingApi.get.mockRejectedValueOnce({ response: { status: 404 } });
  await load();
  expect(pricing()).toBeNull();
});
