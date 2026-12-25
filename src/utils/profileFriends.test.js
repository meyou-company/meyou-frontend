import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getFriendsCountNumber,
  getFriendsFromUser,
  getOwnProfileFriendsCount,
  hasFriendsData,
} from "./profileFriends.js";

describe("getOwnProfileFriendsCount", () => {
  it("uses classified friends count even when the preview list is empty", () => {
    assert.equal(getOwnProfileFriendsCount(4, 0), 4);
  });

  it("does not treat following totals as friends", () => {
    assert.equal(getOwnProfileFriendsCount(0, 1), 0);
  });

  it("falls back to preview length only before classified counts arrive", () => {
    assert.equal(getOwnProfileFriendsCount(undefined, 2), 2);
    assert.equal(getOwnProfileFriendsCount(null, 0), 0);
  });
});

describe("friends of another profile", () => {
  const row = (id, extra) => ({ _id: id, username: id, avatar: `${id}.jpg`, ...extra });
  const ids = (u) => getFriendsFromUser(u).map((f) => f.id);

  it("lists only people who are in both followers and following", () => {
    const u = {
      followers: [row("friend-1"), row("follower"), row("friend-2")],
      following: [row("followed"), row("friend-2"), row("friend-1")],
    };
    assert.deepEqual(ids(u), ["friend-2", "friend-1"]);
    assert.equal(getFriendsFromUser(u)[0].avatarUrl, "friend-2.jpg");
  });

  it("does not trust the item's isFriend: it is about the viewer, not the owner", () => {
    assert.deepEqual(ids({ followers: [row("a", { isFriend: true })], following: [] }), []);
  });

  it("keeps a mutual VIP friend", () => {
    const vip = row("vip", { isVip: true });
    assert.deepEqual(ids({ followers: [vip], following: [vip] }), ["vip"]);
  });

  it("lists a repeated person once", () => {
    assert.deepEqual(ids({ followers: [row("a"), row("a")], following: [row("a"), row("a")] }), ["a"]);
  });

  it("never fills missing data with one-way follows", () => {
    for (const u of [null, undefined, {}, { followers: [row("a")] }, { following: [row("a")] }, { followers: null, following: [row("a")] }]) {
      assert.deepEqual(ids(u), []);
      assert.equal(hasFriendsData(u), false);
    }
    assert.equal(hasFriendsData({ followers: [], following: [] }), true);
    assert.deepEqual(ids({ followers: [null, {}], following: [null, {}] }), []);
  });

  it("counts friends by total only, never by followers or following", () => {
    assert.equal(getFriendsCountNumber({ followers: 3, following: 3, total: 2 }), 2);
    assert.equal(getFriendsCountNumber({ followers: 3, following: 3, total: 0 }), 0);
    assert.equal(getFriendsCountNumber({ followers: 3, following: 3 }), undefined);
  });
});
