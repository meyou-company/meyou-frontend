import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../services/postsApi", () => ({
  postsApi: { getById: vi.fn(), update: vi.fn(), deletePost: vi.fn() },
}));

import { postsApi } from "../../../../services/postsApi";
import { columnsFor, photoMonths, photosOfPost, withPostPhotos } from "./photoGallery";
import { deletesWholePost, removePhotoFromPost, replacePhotoInPost } from "./photoOps";

const DEC = "2026-12-10T12:00:00Z";
const NOV = "2026-11-10T12:00:00Z";
const many = (count, createdAt) =>
  Array.from({ length: count }, (_, i) => ({ id: `${createdAt.slice(0, 7)}-${i}`, createdAt }));
const image = (url, order) => ({ url, type: "IMAGE", order });
const post = (extra) => ({ id: "p1", createdAt: DEC, fullText: "\u200B", media: [], ...extra });

describe("photoMonths", () => {
  it("starts a month with a big photo and keeps the order and viewer numbers", () => {
    const photos = [...many(15, DEC), ...many(2, NOV)];
    const months = photoMonths(photos, 3, "en", 1);
    expect(months.map((m) => m.label)).toEqual(["December 2026", "November 2026"]);
    expect(months[0].rows.map((r) => [r.side, r.photos.length])).toEqual([
      ["start", 3],
      [null, 3],
      [null, 3],
      [null, 3],
      ["end", 3],
    ]);
    const placed = months.flatMap((m) => m.rows.flatMap((r) => r.photos));
    expect(placed.map((p) => p.photo)).toEqual(photos);
    expect(placed.map((p) => p.index)).toEqual(photos.map((_, i) => i + 1));
  });

  it("does not move full rows when the next page arrives", () => {
    const first = photoMonths(many(12, DEC), 3, "en")[0].rows;
    expect(photoMonths(many(30, DEC), 3, "en")[0].rows.slice(0, first.length)).toEqual(first);
  });

  it("keeps a photo without a date beside its neighbours", () => {
    const photos = [{ id: "a", createdAt: DEC }, { id: "b" }, { id: "c", createdAt: "bad" }];
    expect(photoMonths(photos, 4, "uk")).toHaveLength(1);
    expect(photoMonths([{ id: "a" }], 3, "ar")[0].label).toBeNull();
  });

  it("widens the grid with the page", () => {
    expect([320, 430, 768, 1200].map(columnsFor)).toEqual([3, 3, 4, 5]);
  });
});

describe("photosOfPost", () => {
  it("takes photos only: no videos, reposts or media without an address", () => {
    const media = [image("a", 0), { url: "v", type: "VIDEO", order: 1 }, { url: null, order: 2 }];
    expect(photosOfPost(post({ media })).map((p) => p.url)).toEqual(["a"]);
    expect(photosOfPost(post({ media, originalPostId: "x" }))).toEqual([]);
    expect(photosOfPost(post({ imageUrl: "old" })).map((p) => p.url)).toEqual(["old"]);
  });

  it("shows closed photos as locks in their places, without an address", () => {
    const media = [
      { id: "m1", type: "IMAGE", url: null, locked: true, order: 0 },
      { ...image("a", 1), id: "m2", vipOnly: true },
      { id: "m3", type: "VIDEO", url: null, locked: true, order: 2 },
    ];
    const list = photosOfPost(post({ media }));
    expect(list.map((p) => [Boolean(p.locked), p.url, p.mediaId, p.vip])).toEqual([
      [true, undefined, undefined, undefined],
      [false, "a", "m2", true],
    ]);
  });

  it("keeps an open photo of a closed post, marked as such", () => {
    const [photo] = photosOfPost(post({ accessLocked: true, visibility: "VIP", media: [{ ...image("a", 0), id: "m1" }] }));
    expect(photo).toMatchObject({ url: "a", postLocked: true });
  });

  it("gives the same photo added twice different ids", () => {
    const ids = photosOfPost(post({ media: [image("a", 0), image("a", 1)] })).map((p) => p.id);
    expect(new Set(ids).size).toBe(2);
  });

  it("replaces the photos of a post in place", () => {
    const list = [{ id: "x", postId: "p0" }, ...photosOfPost(post({ media: [image("a", 0)] })), { id: "y", postId: "p2" }];
    const next = withPostPhotos(list, "p1", post({ media: [image("b", 0), image("c", 1)] }));
    expect(next.map((p) => p.url ?? p.id)).toEqual(["x", "b", "c", "y"]);
    expect(withPostPhotos(list, "p1", null).map((p) => p.id)).toEqual(["x", "y"]);
  });
});

describe("photo operations", () => {
  const notFound = Object.assign(new Error(), { response: { status: 404 } });
  beforeEach(() => {
    vi.resetAllMocks();
    postsApi.update.mockImplementation(async (id, body) => ({ id, ...body }));
  });

  it("removes one photo and sends the others as the server has them now", async () => {
    const [photo] = photosOfPost(post({ media: [image("a", 0), image("b", 1)] }));
    postsApi.getById.mockResolvedValue(post({ media: [image("c", 2), image("b", 1), image("a", 0)] }));
    await removePhotoFromPost(photo);
    expect(postsApi.update).toHaveBeenCalledWith("p1", { media: [image("b", 0), image("c", 1)] });
  });

  it("deletes a post that has nothing left, but keeps its text", async () => {
    const bare = post({ media: [image("a", 0)] });
    const [photo] = photosOfPost(bare);
    postsApi.getById.mockResolvedValue(bare);
    expect(deletesWholePost(photo)).toBe(true);
    expect(await removePhotoFromPost(photo)).toBeNull();
    expect(postsApi.deletePost).toHaveBeenCalledWith("p1");

    const texted = post({ media: [image("a", 0)], fullText: "Hi" });
    postsApi.getById.mockResolvedValue(texted);
    expect(deletesWholePost(photosOfPost(texted)[0])).toBe(false);
    await removePhotoFromPost(photosOfPost(texted)[0]);
    expect(postsApi.update).toHaveBeenCalledWith("p1", { media: [] });
    expect(postsApi.deletePost).toHaveBeenCalledTimes(1);
  });

  it("handles an old post with a single imageUrl and a post that is already gone", async () => {
    const old = post({ imageUrl: "old", fullText: "Hi" });
    postsApi.getById.mockResolvedValue(old);
    const [photo] = photosOfPost(old);
    await replacePhotoInPost(photo, "new");
    await removePhotoFromPost(photo);
    expect(postsApi.update.mock.calls.map((c) => c[1])).toEqual([{ imageUrl: "new" }, { imageUrl: "" }]);
    postsApi.getById.mockRejectedValue(notFound);
    expect(await removePhotoFromPost(photo)).toBeNull();
  });

  it("refuses to rebuild a post whose media are not all readable", async () => {
    const [photo] = photosOfPost(post({ media: [image("a", 0)] }));
    postsApi.getById.mockResolvedValue(post({ media: [image("a", 0), { url: null, locked: true }] }));
    await expect(replacePhotoInPost(photo, "b")).rejects.toThrow();
    expect(postsApi.update).not.toHaveBeenCalled();
  });
});
