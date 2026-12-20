import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CONNECTION_TAB_IDS,
  CONNECTION_TABS,
  actionForConnectionTab,
  matchesConnectionQuery,
  moveConnectionCounts,
  normalizeConnectionCounts,
  parseConnectionTab,
} from "./connectionTabs.js";

describe("connectionTabs", () => {
  it("has four exclusive friends-page tabs", () => {
    assert.deepEqual(CONNECTION_TAB_IDS, [
      "friends",
      "followers",
      "following",
      "vip",
    ]);
    assert.equal(CONNECTION_TABS.length, 4);
  });

  it("maps follow-back and unfollow without a VIP unfollow action", () => {
    assert.equal(actionForConnectionTab("followers"), "subscribe");
    assert.equal(actionForConnectionTab("following"), "unsubscribe");
    assert.equal(actionForConnectionTab("friends"), "unsubscribe");
    assert.equal(actionForConnectionTab("vip"), null);
  });

  it("normalizes connection counts", () => {
    assert.deepEqual(normalizeConnectionCounts({ friends: 2, vip: 1 }), {
      friends: 2,
      followers: 0,
      following: 0,
      vip: 1,
    });
  });

  it("parses friends-page tab query values", () => {
    assert.equal(parseConnectionTab("following"), "following");
    assert.equal(parseConnectionTab("vip"), "vip");
    assert.equal(parseConnectionTab("nope"), "friends");
    assert.equal(parseConnectionTab(null), "friends");
  });

  it("moves one person between counters and keeps unknown counters unknown", () => {
    const counts = { friends: 3, followers: 2, following: 1, vip: 4 };
    assert.deepEqual(moveConnectionCounts(counts, "friends", {}), { friends: 2, followers: 3, following: 1, vip: 4 });
    assert.deepEqual(moveConnectionCounts(counts, "followers", {}), { friends: 4, followers: 1, following: 1, vip: 4 });
    assert.deepEqual(moveConnectionCounts(counts, "following", {}), { friends: 3, followers: 2, following: 0, vip: 4 });
    assert.equal(moveConnectionCounts(null, "friends", {}), null);
  });

  it("matches username, names in any order, accents and case", () => {
    const user = { username: "ivan.k", firstName: "Čestmír", lastName: "Іваненко" };
    for (const q of ["", "  ", "@ivan", "IVAN.K", "cestmir", "іваненко", "Іваненко  Čest"]) {
      assert.equal(matchesConnectionQuery(user, q), true, q);
    }
    assert.equal(matchesConnectionQuery(user, "petro"), false);
    assert.equal(matchesConnectionQuery({ firstName: "İpek" }, "ipek"), true);
    assert.equal(matchesConnectionQuery({}, "x"), false);
  });
});
