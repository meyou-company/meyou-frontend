import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { LuImage, LuWifiOff } from "react-icons/lu";
import { toast } from "sonner";

import AvatarCropModal from "../../../AvatarCropModal/AvatarCropModal";
import CreatePostModal from "../../../PostFeed/CreatePostModal";
import DeletePostConfirmDialog from "../../../PostFeed/DeletePostConfirmDialog";
import SharePostModal from "../../../PostFeed/SharePostModal";
import { DEFAULT_AVATAR } from "../../../../constants/brand";
import profileIcons from "../../../../constants/profileIcons";
import { getLocaleDirection } from "../../../../i18n/config";
import { authApi } from "../../../../services/auth";
import { conversationsApi } from "../../../../services/conversationsApi";
import { uploadPostImage } from "../../../../services/postImageUploadApi";
import { postsApi } from "../../../../services/postsApi";
import { audiencePayload, vipContentApi } from "../../../../services/vipContentApi";
import { AVATAR_OUTPUT_SIZE, cropImageToFile } from "../../../../utils/cropImageToFile";
import { getApiErrorMessage } from "../../../../utils/getApiErrorMessage";
import { mapApiPostToFeedItem } from "../../../../utils/mapApiPostToFeedItem";
import { downloadPhoto } from "../../../../utils/photoViewerActions";
import { createPostOnce, snapshotMyPostIds } from "../../../../utils/postCreateRecovery";
import {
  getDraftUploadedMedia,
  rememberDraftUploadedMedia,
} from "../../../../utils/postDraftUploadCache";
import {
  getPostMediaErrorMessage,
  isPostImageFile,
  isPostImageOverInputLimit,
  preparePostImageForUpload,
} from "../../../../utils/postImageOptimize";
import { isPostFullTextTooLong } from "../../../../utils/postText";
import { getOwnerVipEnabled } from "../../../../utils/profileVipUi";
import VipLock from "../../../VipLock/VipLock";
import PhotoActionsMenu from "./PhotoActionsMenu";
import PhotoCard from "./PhotoCard";
import PhotoCropModal from "./PhotoCropModal";
import PhotoViewer from "./PhotoViewer";
import { avatarPhoto, columnsFor, photoMonths, photosOfPost, withPostPhotos } from "./photoGallery";
import { deletesWholePost, removePhotoFromPost, replacePhotoInPost } from "./photoOps";
import { PhotosHero, PhotosSkeleton, PhotosState } from "./PhotosParts";
import { useProfilePhotos } from "./useProfilePhotos";
import "./ProfilePhotosView.scss";

const NO_PHOTOS = [];
/** The viewer asks for the next page this many photos before the end. */
const VIEWER_AHEAD = 3;

const revokePreviews = (items) => items.forEach((item) => URL.revokeObjectURL(item.previewUrl));

function useWidth(ref) {
  const [width, setWidth] = useState(() => window.innerWidth);
  useLayoutEffect(() => {
    const measure = () => setWidth(ref.current.clientWidth || window.innerWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

/** Calls `onVisible` while the end of the gallery is near the screen. */
function LoadMore({ onVisible }) {
  const ref = useRef(null);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => entries.some((entry) => entry.isIntersecting) && onVisible(),
      { rootMargin: "800px 0px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [onVisible]);
  return (
    <div ref={ref} className="photosMore">
      <span className="photosMore__spinner" aria-hidden="true" />
    </div>
  );
}

export default function ProfilePhotosView({ user, onBack, refreshMe, isOwner = true }) {
  const { t, i18n } = useTranslation();
  const userId = user?.id || user?._id;
  const list = useProfilePhotos(userId);
  const { update, loadMore } = list;

  const rootRef = useRef(null);
  const photoInputRef = useRef(null);
  const textareaRef = useRef(null);
  const composerPhotoInputRef = useRef(null);
  const composerVideoInputRef = useRef(null);
  const draftRef = useRef(NO_PHOTOS);

  const [menu, setMenu] = useState(null);
  const [viewer, setViewer] = useState(null);
  const [crop, setCrop] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [sharing, setSharing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [hiddenAvatarUrl, setHiddenAvatarUrl] = useState(null);

  const [draft, setDraft] = useState(NO_PHOTOS);
  const [composerOpen, setComposerOpen] = useState(false);
  const [postText, setPostText] = useState("");
  const [uploadVisibility, setUploadVisibility] = useState("DEFAULT");
  const [publishing, setPublishing] = useState(null);

  const unavailable = list.status === "blocked" || list.status === "notFound";
  const profileAvatar = user?.avatarUrl || user?.avatar || "";
  const avatarUrl = unavailable || profileAvatar === hiddenAvatarUrl ? "" : profileAvatar;
  const avatar = useMemo(() => avatarPhoto(avatarUrl), [avatarUrl]);
  // The viewer shows the profile photo first.
  const photos = useMemo(() => {
    const open = list.photos.filter((photo) => !photo.locked);
    return avatar ? [avatar, ...open] : open;
  }, [avatar, list.photos]);
  const ownerVipEnabled = getOwnerVipEnabled(user);
  const authorName =
    [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() ||
    user?.username ||
    t("common.user");

  const width = useWidth(rootRef);
  const columns = columnsFor(width);
  const side = width / columns;
  const months = useMemo(
    () => photoMonths(list.photos, columns, i18n.language),
    [columns, i18n.language, list.photos],
  );

  /* ── Viewer ── */
  const openViewer = (index) => setViewer({ id: photos[index].id, index });
  const viewerIndex = useMemo(() => {
    if (!viewer || !photos.length) return -1;
    const at = photos.findIndex((photo) => photo.id === viewer.id);
    // The shown photo was deleted or replaced: stay at its place.
    return at >= 0 ? at : Math.min(viewer.index, photos.length - 1);
  }, [photos, viewer]);

  useEffect(() => {
    if (viewerIndex < 0 || viewerIndex < photos.length - VIEWER_AHEAD) return;
    if (list.hasMore && !list.loadMoreFailed) loadMore();
  }, [list.hasMore, list.loadMoreFailed, loadMore, photos.length, viewerIndex]);

  /* ── Adding photos ── */
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);
  useEffect(() => () => revokePreviews(draftRef.current), []);

  const handlePhotoSelect = (event) => {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!picked.length) return;

    const images = picked.filter(isPostImageFile);
    const files = images.filter((file) => !isPostImageOverInputLimit(file));
    if (images.length < picked.length) toast.error(t("posts.toast.imageRequired"));
    if (files.length < images.length) toast.error(t("posts.imageErrors.POST_IMAGE_TOO_LARGE_INPUT"));
    if (!files.length) return;

    const added = files.map((file) => ({
      id: crypto.randomUUID?.() ?? `${file.name}-${file.size}-${Math.random()}`,
      file,
      type: "image",
      previewUrl: URL.createObjectURL(file),
    }));
    setDraft((current) => [...current, ...added]);
    setComposerOpen(true);
  };

  const removeDraftPhoto = (id) => {
    if (publishing) return;
    revokePreviews(draft.filter((item) => item.id === id));
    setDraft(draft.filter((item) => item.id !== id));
  };

  const resetComposer = () => {
    revokePreviews(draft);
    setDraft(NO_PHOTOS);
    setPostText("");
    setUploadVisibility("DEFAULT");
    setComposerOpen(false);
  };

  const handlePublish = async () => {
    if (!draft.length || publishing) return;
    if (isPostFullTextTooLong(postText)) {
      toast.error(t("posts.validation.tooLong"));
      return;
    }

    setPublishing({ phase: "optimize", photo: { current: 1, total: draft.length } });
    const snapshot = snapshotMyPostIds(userId);
    try {
      const media = [];
      for (const [index, { file }] of draft.entries()) {
        const photo = { current: index + 1, total: draft.length };
        // A retry after a failure does not upload the same photo again.
        let url = getDraftUploadedMedia(file)?.url;
        if (!url) {
          setPublishing({ phase: "optimize", photo });
          const ready = await preparePostImageForUpload(file);
          setPublishing({ phase: "upload", photo });
          url = await uploadPostImage(ready);
          rememberDraftUploadedMedia(file, { url, mediaType: "IMAGE" });
        }
        media.push({ url, type: "IMAGE", order: index });
      }
      setPublishing({ phase: "create", photo: null });
      const post = {
        fullText: postText.trim() || "\u200B",
        media,
        ...audiencePayload(ownerVipEnabled ? uploadVisibility : "DEFAULT"),
      };
      const created = await createPostOnce(userId, post, {
        snapshot,
        create: () => postsApi.create(post),
      });
      toast.success(t("posts.toast.published"), {
        description: created?.media?.some((item) => item.vipOnly) ? t("vipContent.publishedVip") : undefined,
      });
      resetComposer();
      const fresh = photosOfPost(created);
      if (fresh.length && list.status === "ready") update((current) => [...fresh, ...current]);
      else list.reload();
    } catch (err) {
      toast.error(getPostMediaErrorMessage(err, t) || getApiErrorMessage(err, "posts.toast.publishFailed"), {
        description: t("posts.toast.draftKept"),
      });
    } finally {
      setPublishing(null);
    }
  };

  /* ── Changing photos ── */
  const applyPost = (photo, post) => {
    if (!post) list.postDeleted();
    update((current) => withPostPhotos(current, photo.postId, post));
  };

  /** One operation at a time; the page changes only after the server has confirmed it. */
  const perform = async (operation, { success, description, failure }) => {
    if (busy) return;
    setBusy(true);
    try {
      await operation();
      toast.success(t(success), { description: description && t(description) });
    } catch (err) {
      console.error("[profile photos] operation failed", err);
      toast.error(getPostMediaErrorMessage(err, t) || getApiErrorMessage(err, failure));
    } finally {
      setBusy(false);
    }
  };

  const saveAvatar = async (pixels, options) => {
    const isEdit = crop.photo.type === "avatar";
    await perform(
      async () => {
        const file = await cropImageToFile(crop.photo.url, pixels, "avatar.jpg", {
          mode: options?.mode,
          outputSize: AVATAR_OUTPUT_SIZE,
        });
        await authApi.uploadAvatar(file);
        setHiddenAvatarUrl(null);
        await refreshMe?.();
        setCrop(null);
      },
      {
        success: isEdit ? "profile.photos.updated" : "profile.photos.profileUpdated",
        failure: isEdit ? "profile.photos.updateError" : "profile.photos.profileUpdateError",
      },
    );
  };

  const savePhoto = (file) =>
    perform(
      async () => {
        const url = await uploadPostImage(await preparePostImageForUpload(file));
        applyPost(crop.photo, await replacePhotoInPost(crop.photo, url));
        setCrop(null);
      },
      { success: "profile.photos.updated", failure: "profile.photos.updateError" },
    );

  const confirmDelete = () =>
    perform(
      async () => {
        if (deleting.type === "avatar") {
          await authApi.deleteAvatar();
          setHiddenAvatarUrl(deleting.url);
          await refreshMe?.();
        } else {
          applyPost(deleting, await removePhotoFromPost(deleting));
        }
        setDeleting(null);
      },
      { success: "profile.photos.deleted", failure: "profile.photos.deleteError" },
    );

  const toggleVisibility = (photo) =>
    perform(
      async () => {
        await vipContentApi.setItems("photos", { [photo.vip ? "open" : "close"]: [photo.mediaId] });
        applyPost(photo, await postsApi.getById(photo.postId));
      },
      {
        success: photo.vip ? "vipContent.nowPublic" : "vipContent.nowVip",
        description: photo.vip ? undefined : "vipContent.exposedOne",
        failure: "profile.photos.updateError",
      },
    );

  const handleDownload = async (photo) => {
    try {
      await downloadPhoto(
        photo.url,
        photo.type === "avatar" ? "lunmeyo-profile-photo.jpg" : "lunmeyo-photo.jpg",
      );
    } catch (err) {
      console.error("[profile photos] save failed", err);
      toast.error(t("profile.photos.downloadError"));
    }
  };

  const actionsFor = (photo) => {
    if (photo.postLocked) return [];
    const ofPost = photo.type === "post";
    return [
      isOwner && {
        id: "edit",
        label: t("profile.photos.edit"),
        icon: profileIcons.pencilBlack,
        run: () => setCrop({ photo, purpose: ofPost ? "photo" : "avatar" }),
      },
      isOwner && {
        id: "delete",
        label: t("profile.photos.delete"),
        icon: profileIcons.storyDelete,
        run: () => setDeleting(photo),
      },
      {
        id: "share",
        label: t("profile.photos.share"),
        icon: profileIcons.savedShareBlack,
        run: () => setSharing(photo),
      },
      isOwner && ofPost && {
        id: "profile",
        label: t("profile.photos.makeProfile"),
        icon: profileIcons.profileBlack,
        run: () => setCrop({ photo, purpose: "avatar" }),
      },
      isOwner && ofPost && (photo.vip || (ownerVipEnabled && ["PUBLIC", "VIP"].includes(photo.post.visibility))) && {
        id: "visibility",
        label: t(photo.vip ? "vipContent.makePublic" : "vipContent.makeVip"),
        icon: profileIcons.lockBlack,
        run: () => toggleVisibility(photo),
      },
    ].filter(Boolean);
  };

  const closeMenu = useCallback(() => setMenu(null), []);
  const openMenu = (photo, anchor) => {
    if (!busy) setMenu({ photo, anchor });
  };

  /* ── Sharing ── */
  const sharePost = sharing?.post ? mapApiPostToFeedItem(sharing.post) : null;

  const handleSendSharedPhoto = async ({ postId, recipientUserIds, message, shareUrl }) => {
    if (postId) {
      return postsApi.send(postId, { recipientUserIds, message });
    }

    if (!shareUrl || !Array.isArray(recipientUserIds) || recipientUserIds.length === 0) {
      throw new Error(t("posts.toast.sendFailed"));
    }

    await Promise.all(recipientUserIds.map(async (recipientUserId) => {
      const conversation = await conversationsApi.create(recipientUserId);
      const conversationId = conversation?.id || conversation?._id;
      if (!conversationId) throw new Error(t("posts.toast.sendFailed"));

      await conversationsApi.sendMessage(conversationId, {
        type: "IMAGE",
        text: message || undefined,
        attachments: [{
          url: shareUrl,
          mimeType: "image/jpeg",
          fileName: "profile-photo",
        }],
      });
    }));
  };

  const deleteText = () => {
    if (deleting.type === "avatar") return t("profile.photos.deleteAvatarDescription");
    return deletesWholePost(deleting)
      ? t("profile.photos.deleteLastDescription")
      : t("profile.photos.deleteDescription");
  };

  const tile = ({ photo }, big) => photo.locked ? (
    <div key={photo.id} className={`photoCard${big ? " photoCard--big" : ""}`}>
      <VipLock tile label={t("vipContent.locked.photo")} />
    </div>
  ) : (
    <PhotoCard
      key={photo.id}
      photo={photo}
      index={photos.indexOf(photo)}
      big={big}
      side={big ? side * 2 : side}
      vip={photo.vip}
      menuOpen={menu?.photo.id === photo.id}
      onOpen={openViewer}
      onMenu={photo.postLocked ? undefined : openMenu}
    />
  );

  const errorText = getApiErrorMessage(list.error, "profile.photos.loadError");
  let gallery;
  if (unavailable) {
    gallery = (
      <PhotosState
        icon={<LuImage />}
        text={list.status === "blocked" ? t("errors.USER_BLOCKED") : t("profile.notFound", { username: "" })}
      />
    );
  } else if (list.status === "error" || (!list.photos.length && list.loadMoreFailed)) {
    gallery = <PhotosState alert icon={<LuWifiOff />} text={errorText} onRetry={list.reload} />;
  } else if (!list.photos.length && (list.status === "loading" || list.hasMore)) {
    gallery = <PhotosSkeleton columns={columns} />;
  } else if (!list.photos.length) {
    gallery = <PhotosState icon={<LuImage />} text={t("profile.photos.empty")} />;
  } else {
    gallery = months.map((month) => (
      <section key={month.key} className="photosMonth">
        {month.label ? <h2 className="photosMonth__title">{month.label}</h2> : null}
        {month.rows.map((row) => (
          <div key={row.key} className={`photosRow${row.side ? ` photosRow--${row.side}` : ""}`}>
            {row.photos.map((placed, i) => tile(placed, Boolean(row.side) && i === 0))}
          </div>
        ))}
      </section>
    ));
  }

  return (
    <main
      ref={rootRef}
      className="profilePhotos"
      style={{ "--photo-columns": columns }}
      dir={getLocaleDirection(i18n.language)}
    >
      <header className="profilePhotos__head">
        <button type="button" className="profilePhotos__back" onClick={onBack} aria-label={t("common.back")}>
          <img src={profileIcons.arrowGradient} alt="" />
        </button>
        <h1 className="profilePhotos__title">
          {isOwner ? t("profile.photos.title") : t("profile.photos.userTitle", { name: authorName })}
        </h1>
      </header>

      {isOwner ? (
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*,.heic,.heif"
          multiple
          className="profilePhotos__input"
          onChange={handlePhotoSelect}
          tabIndex={-1}
          aria-hidden="true"
        />
      ) : null}

      <PhotosHero
        avatar={avatar}
        name={authorName}
        isOwner={isOwner}
        menuOpen={menu?.photo.id === "avatar"}
        onOpen={openViewer}
        onMenu={openMenu}
        onAdd={() => photoInputRef.current?.click()}
      />

      <div className="profilePhotos__gallery" aria-busy={list.status === "loading"}>
        {gallery}
        {list.loadMoreFailed && list.photos.length ? (
          <button type="button" className="photosMore photosMore--failed" onClick={loadMore}>
            {t("profile.photos.loadMoreFailed")} · {t("common.retry")}
          </button>
        ) : null}
        {list.hasMore && !list.loadMoreFailed && !list.loadingMore ? (
          <LoadMore key={list.photos.length} onVisible={loadMore} />
        ) : null}
        {list.loadingMore && list.photos.length ? (
          <div className="photosMore" role="status" aria-label={t("common.loading")}>
            <span className="photosMore__spinner" aria-hidden="true" />
          </div>
        ) : null}
      </div>

      {menu ? (
        <PhotoActionsMenu actions={actionsFor(menu.photo)} anchor={menu.anchor} onClose={closeMenu} />
      ) : null}

      {viewerIndex >= 0 ? (
        <PhotoViewer
          photos={photos}
          index={viewerIndex}
          onIndex={openViewer}
          onClose={() => setViewer(null)}
          actionsFor={actionsFor}
          busy={busy}
          covered={Boolean(crop || deleting || sharing)}
        />
      ) : null}

      {crop?.purpose === "photo" ? (
        <PhotoCropModal
          src={crop.photo.url}
          busy={busy}
          onClose={() => setCrop(null)}
          onConfirm={savePhoto}
          onError={() => {
            setCrop(null);
            toast.error(t("profile.photos.updateError"));
          }}
        />
      ) : null}

      {createPortal(
        <>
          {crop?.purpose === "avatar" ? (
            <AvatarCropModal
              src={crop.photo.url}
              onClose={() => !busy && setCrop(null)}
              onConfirm={saveAvatar}
            />
          ) : null}
          <DeletePostConfirmDialog
            isOpen={Boolean(deleting)}
            title={t("profile.photos.deleteTitle")}
            description={deleting ? deleteText() : ""}
            confirming={busy}
            onCancel={() => !busy && setDeleting(null)}
            onConfirm={confirmDelete}
          />
          {composerOpen ? (
            <CreatePostModal
              authorName={authorName}
              displayAvatar={avatarUrl || DEFAULT_AVATAR}
              showOnlineDot={user?.isOnline === true || user?.online === true}
              text={postText}
              onTextChange={setPostText}
              textareaRef={textareaRef}
              postMediaFiles={draft}
              onRemoveMedia={removeDraftPhoto}
              postMediaInputRef={composerPhotoInputRef}
              postVideoInputRef={composerVideoInputRef}
              onPhotoSelect={handlePhotoSelect}
              onVideoSelect={handlePhotoSelect}
              isPublishing={Boolean(publishing)}
              photoProgress={publishing?.photo ?? null}
              publishPhase={publishing?.phase ?? null}
              onPublish={handlePublish}
              onClose={() => !publishing && resetComposer()}
              canPublish={draft.length > 0 && !isPostFullTextTooLong(postText)}
              showVisibilityPicker={ownerVipEnabled}
              visibility={uploadVisibility}
              onVisibilityChange={setUploadVisibility}
            />
          ) : null}
        </>,
        document.body,
      )}

      <SharePostModal
        post={sharePost}
        isOpen={Boolean(sharing)}
        onClose={() => setSharing(null)}
        onSendToUsers={handleSendSharedPhoto}
        onRepostToFeed={sharePost ? (post) => postsApi.repost(post?.id) : undefined}
        isReposted={sharePost?.viewerState?.isReposted === true}
        shareUrl={sharePost ? undefined : sharing?.url}
        shareText={t("profile.photos.shareText", { name: authorName })}
        onDownload={() => handleDownload(sharing)}
        downloadLabel={t("profile.photos.download")}
      />
    </main>
  );
}
