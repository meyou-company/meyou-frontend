import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const t = (key) => key;
vi.mock("react-i18next", async (original) => ({
  ...(await original()),
  useTranslation: () => ({ t, i18n: { language: "en" } }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("../../../../services/postsApi", () => ({
  postsApi: {
    listByAuthorPage: vi.fn(),
    getById: vi.fn(),
    update: vi.fn(),
    create: vi.fn(),
    deletePost: vi.fn(),
  },
}));
vi.mock("../../../../services/vipContentApi", async (original) => ({
  ...(await original()),
  vipContentApi: { setItems: vi.fn() },
}));
vi.mock("../../../../services/auth", () => ({
  authApi: { uploadAvatar: vi.fn(), deleteAvatar: vi.fn() },
}));
vi.mock("../../../../services/postImageUploadApi", async (original) => ({
  ...(await original()),
  uploadPostImage: vi.fn(),
}));
vi.mock("../../../../utils/postImageOptimize", async (original) => ({
  ...(await original()),
  preparePostImageForUpload: vi.fn(async (file) => file),
}));
vi.mock("../../../../utils/postCreateRecovery", () => ({
  snapshotMyPostIds: vi.fn(async () => null),
  createPostOnce: (_id, _post, { create }) => create(),
}));
vi.mock("../../../PostFeed/SharePostModal", () => ({
  default: ({ isOpen, shareUrl, post }) => (isOpen ? <div>share {post?.id ?? shareUrl}</div> : null),
}));

import { toast } from "sonner";
import { authApi } from "../../../../services/auth";
import { uploadPostImage } from "../../../../services/postImageUploadApi";
import { postsApi } from "../../../../services/postsApi";
import { vipContentApi } from "../../../../services/vipContentApi";
import ProfilePhotosView from "./ProfilePhotosView";

const user = { id: "me", username: "anna", avatarUrl: "https://x/avatar.jpg", vipEnabled: true };
const post = (id, extra) => ({
  id,
  createdAt: "2026-12-10T12:00:00Z",
  visibility: "PUBLIC",
  fullText: "\u200B",
  media: [{ url: `https://x/${id}.jpg`, type: "IMAGE", order: 0 }],
  ...extra,
});
const observers = new Set();
const page = (items, hasMore = false) => ({ items, hasMore });
const file = (name, type = "image/jpeg") => new File(["x"], name, { type });
const fileInput = () => document.querySelector(".profilePhotos__input");
const tiles = () => document.querySelectorAll(".photosMonth .photoCard");
const openMenu = (at) =>
  fireEvent.click(screen.getAllByRole("button", { name: "profile.photos.actions" })[at]);

async function show(props) {
  render(<ProfilePhotosView user={user} onBack={vi.fn()} {...props} />);
  await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull());
}

beforeEach(() => {
  vi.clearAllMocks();
  observers.clear();
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  globalThis.IntersectionObserver = class {
    constructor(callback) {
      this.callback = callback;
    }
    observe() {
      observers.add(this.callback);
    }
    disconnect() {
      observers.delete(this.callback);
    }
  };
  window.matchMedia = vi.fn(() => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:${(n += 1)}`);
  URL.revokeObjectURL = vi.fn();
  postsApi.listByAuthorPage.mockResolvedValue(page([post("p1"), post("p2")]));
});

describe("ProfilePhotosView", () => {
  it("«Add photos» opens the file picker", async () => {
    await show();
    const click = vi.spyOn(fileInput(), "click");
    fireEvent.click(screen.getByRole("button", { name: "profile.photos.add" }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(fileInput().multiple).toBe(true);
  });

  it("publishes several photos with the chosen visibility; they appear without a reload", async () => {
    await show();
    fireEvent.change(fileInput(), { target: { files: [file("a.jpg"), file("b.heic", "")] } });
    expect(document.querySelectorAll(".createPostModal__mediaPreview")).toHaveLength(2);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    uploadPostImage.mockResolvedValueOnce("https://x/1.jpg").mockResolvedValueOnce("https://x/2.jpg");
    postsApi.create.mockImplementation(async (body) => ({ ...post("new"), ...body }));
    fireEvent.click(screen.getByLabelText("vipContent.audience.VIP"));
    fireEvent.click(screen.getByRole("button", { name: "posts.create.publish" }));
    await waitFor(() => expect(tiles()).toHaveLength(4));
    expect(postsApi.create.mock.calls[0][0]).toMatchObject({
      visibility: "VIP",
      media: [{ url: "https://x/1.jpg" }, { url: "https://x/2.jpg" }],
    });
    expect(postsApi.listByAuthorPage).toHaveBeenCalledTimes(1);
  });

  it("keeps the chosen photos after a failure and does not upload them twice", async () => {
    await show();
    fireEvent.change(fileInput(), { target: { files: [file("a.jpg")] } });
    uploadPostImage.mockResolvedValue("https://x/1.jpg");
    postsApi.create.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce(post("new"));
    const publish = () => screen.getByRole("button", { name: "posts.create.publish" });
    fireEvent.click(publish());
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await waitFor(() => expect(publish().disabled).toBe(false));
    fireEvent.click(publish());
    await waitFor(() => expect(tiles()).toHaveLength(3));
    expect(uploadPostImage).toHaveBeenCalledTimes(1);
  });

  it("rejects files that are not photos", async () => {
    await show();
    fireEvent.change(fileInput(), { target: { files: [file("a.mp4", "video/mp4")] } });
    expect(toast.error).toHaveBeenCalledWith("posts.toast.imageRequired");
    expect(document.querySelector(".createPostModal")).toBeNull();
  });

  it("deletes only after a confirmation; a failure leaves the photo", async () => {
    await show();
    postsApi.getById.mockResolvedValue(post("p1"));
    openMenu(1);
    fireEvent.click(screen.getByRole("menuitem", { name: "profile.photos.delete" }));
    expect(postsApi.deletePost).not.toHaveBeenCalled();
    const confirm = () =>
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "posts.delete.confirm" });

    postsApi.deletePost.mockRejectedValueOnce(new Error("boom"));
    fireEvent.click(confirm());
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(tiles()).toHaveLength(2);

    fireEvent.click(confirm());
    await waitFor(() => expect(tiles()).toHaveLength(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("switches VIP visibility and shows the badge", async () => {
    await show();
    vipContentApi.setItems.mockResolvedValue({});
    postsApi.getById.mockResolvedValue(
      post("p1", { media: [{ id: "m1", url: "https://x/p1.jpg", type: "IMAGE", order: 0, vipOnly: true }] }),
    );
    openMenu(1);
    fireEvent.click(screen.getByRole("menuitem", { name: "vipContent.makeVip" }));
    await waitFor(() => expect(screen.getByText("uiText.vip")).toBeTruthy());
    // Only this photo is closed, not its post; the owner learns what closing cannot undo.
    expect(vipContentApi.setItems).toHaveBeenCalledWith("photos", { close: ["p1"] });
    expect(postsApi.update).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("vipContent.nowVip", { description: "vipContent.exposedOne" });
  });

  it("turns photos in the viewer, the profile photo first, and closes it with Escape", async () => {
    await show();
    fireEvent.click(screen.getAllByRole("button", { name: "profile.viewPhotoFull" })[0]);
    const viewer = screen.getByRole("dialog");
    expect(viewer.textContent).toContain("1 / 3");
    // The profile photo itself cannot be made the profile photo.
    expect(within(viewer).queryByText("profile.photos.makeProfile")).toBeNull();
    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(viewer.textContent).toContain("2 / 3");
    expect(within(viewer).getByText("profile.photos.makeProfile")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows a visitor locks that do not open, and only open photos in the viewer", async () => {
    postsApi.listByAuthorPage.mockResolvedValue(
      page([
        post("p1", { media: [{ id: "m1", type: "IMAGE", url: null, locked: true, order: 0 }] }),
        post("p2"),
      ]),
    );
    await show({ isOwner: false });
    expect(postsApi.listByAuthorPage.mock.calls[0][1]).toMatchObject({ view: "photos" });
    expect(screen.getByText("vipContent.locked.photo")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "profile.viewPhotoFull" })[1]);
    expect(screen.getByRole("dialog").textContent).toContain("2 / 2");
  });

  it("gives a visitor sharing only", async () => {
    await show({ isOwner: false });
    expect(fileInput()).toBeNull();
    openMenu(1);
    expect(screen.getAllByRole("menuitem")).toHaveLength(1);
    fireEvent.click(screen.getByRole("menuitem"));
    expect(screen.getByText("share p1")).toBeTruthy();
  });

  it("deletes the profile photo", async () => {
    const refreshMe = vi.fn();
    await show({ refreshMe });
    openMenu(0);
    fireEvent.click(screen.getByRole("menuitem", { name: "profile.photos.delete" }));
    fireEvent.click(screen.getByRole("button", { name: "posts.delete.confirm" }));
    await waitFor(() => expect(refreshMe).toHaveBeenCalled());
    expect(authApi.deleteAvatar).toHaveBeenCalled();
    expect(document.querySelector(".photosHero__ring")).toBeNull();
  });

  it("loads further pages, steps back after deletions and reports a failed page", async () => {
    postsApi.listByAuthorPage.mockResolvedValueOnce(page([post("p1"), post("p2")], true));
    await show();
    postsApi.getById.mockResolvedValue(post("p1"));
    openMenu(1);
    fireEvent.click(screen.getByRole("menuitem", { name: "profile.photos.delete" }));
    fireEvent.click(screen.getByRole("button", { name: "posts.delete.confirm" }));
    await waitFor(() => expect(tiles()).toHaveLength(1));

    const reachEnd = () =>
      act(async () => [...observers].forEach((callback) => callback([{ isIntersecting: true }])));
    postsApi.listByAuthorPage.mockRejectedValueOnce(new Error("offline"));
    await reachEnd();
    const retry = screen.getByRole("button", { name: /loadMoreFailed/ });
    postsApi.listByAuthorPage.mockResolvedValueOnce(page([post("p2"), post("p3")]));
    await act(async () => fireEvent.click(retry));
    expect(postsApi.listByAuthorPage.mock.calls.map((c) => c[1].page)).toEqual([1, 1, 1]);
    expect(tiles()).toHaveLength(2);
  });

  it("shows empty, failed and blocked galleries differently", async () => {
    postsApi.listByAuthorPage.mockRejectedValueOnce(new Error("offline"));
    await show();
    expect(screen.getByRole("alert")).toBeTruthy();
    postsApi.listByAuthorPage.mockResolvedValueOnce(page([]));
    fireEvent.click(screen.getByRole("button", { name: "common.retry" }));
    await waitFor(() => expect(screen.getByText("profile.photos.empty")).toBeTruthy());
  });

  it("hides everything of a user who blocked me", async () => {
    postsApi.listByAuthorPage.mockRejectedValue(
      Object.assign(new Error(), { response: { status: 403, data: { code: "USER_BLOCKED" } } }),
    );
    await show({ isOwner: false });
    expect(screen.getByText("errors.USER_BLOCKED")).toBeTruthy();
    expect(document.querySelector(".photosHero")).toBeNull();
  });
});
