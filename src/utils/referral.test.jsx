import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const claimReferral = vi.hoisted(() => vi.fn());
vi.mock("../services/walletApi", () => ({ walletApi: { claimReferral } }));

import { useReferralClaim } from "../hooks/useReferralClaim";
import { useAuthStore } from "../zustand/useAuthStore";
import { forgetReferral, pendingReferral, rememberReferral } from "./referral";
import { formatBucket, toCents } from "./wallet";

const App = () => {
  useReferralClaim();
  return null;
};
const visit = async () => {
  render(<App />);
  await act(async () => {});
};
const signIn = (user) => useAuthStore.setState({ user, isAuthed: Boolean(user) });

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  claimReferral.mockResolvedValue({ counted: true });
});
afterEach(() => {
  cleanup();
  signIn(null);
  vi.useRealTimers();
});

describe("the code of a registration link", () => {
  it("is kept only when it looks like a code, and for 30 days", () => {
    rememberReferral("?ref=<script>");
    expect(pendingReferral()).toBeNull();
    rememberReferral("?ref=abcdefgh23");
    expect(pendingReferral()).toBe("ABCDEFGH23");
    vi.useFakeTimers({ now: Date.now() + 31 * 86_400_000 });
    expect(pendingReferral()).toBeNull();
    localStorage.setItem("lunmeyo_ref", "broken{");
    expect(pendingReferral()).toBeNull();
    forgetReferral();
  });

  it("waits for the sign-in and the age question, is sent once and forgotten", async () => {
    rememberReferral("?ref=ABCDEFGH23");
    await visit();
    expect(claimReferral).not.toHaveBeenCalled();
    await act(async () => signIn({ id: "u-1", ageConfirmedAt: null }));
    expect(claimReferral).not.toHaveBeenCalled();
    await act(async () => signIn({ id: "u-1", ageConfirmedAt: "2027-01-01" }));
    expect(claimReferral).toHaveBeenCalledExactlyOnceWith("ABCDEFGH23");
    expect(pendingReferral()).toBeNull();
  });

  it("without an answer it waits for the next visit; a refused one is dropped", async () => {
    signIn({ id: "u-1" });
    rememberReferral("?ref=ABCDEFGH23");
    claimReferral.mockRejectedValueOnce(new Error("Network Error"));
    await visit();
    expect(pendingReferral()).toBe("ABCDEFGH23");
    cleanup();
    claimReferral.mockRejectedValueOnce({ response: { status: 400 } });
    await visit();
    expect(claimReferral).toHaveBeenCalledTimes(2);
    expect(pendingReferral()).toBeNull();
  });
});

describe("amounts and days", () => {
  it("only exact amounts", () => {
    expect(["12", "12,5", "12.50", " 0.07 ", "-3"].map(toCents)).toEqual([1200, 1250, 1250, 7, -300]);
    expect(["", "1.234", "1e3", "12 €", "99999999"].map(toCents)).toEqual([null, null, null, null, null]);
  });
  it("a day of the server is not moved by the time zone", () => {
    expect(formatBucket("en", "2027-01-01")).toBe("Jan 1, 2027");
    expect(formatBucket("en", "2027-01")).toBe("January 2027");
  });
});
