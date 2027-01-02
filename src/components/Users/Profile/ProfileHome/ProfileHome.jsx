// ProfileHome.jsx
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import AvatarCropModal from "../../../AvatarCropModal/AvatarCropModal";
import { cropImageToFile } from "../../../../utils/cropImageToFile";
import { AVATAR_OUTPUT_SIZE } from "../../../../utils/avatarCrop";
import { getPostPublishFailureToast } from "../../../../utils/postPublishError";
import { getApiErrorCode, getApiErrorMessage } from "../../../../utils/getApiErrorMessage";
import { isPostFullTextTooLong } from "../../../../utils/postText";
import { authApi } from "../../../../services/auth";
import { postsApi } from "../../../../services/postsApi";
import { audiencePayload } from "../../../../services/vipContentApi";
import { createPostOnce, snapshotMyPostIds } from "../../../../utils/postCreateRecovery";
import { storiesApi } from "../../../../services/storiesApi";
import {
  isPostImageUploadEnabled,
  resolvePostMediaMime,
  uploadPostMedia,
} from "../../../../services/postImageUploadApi";
import {
  getRegularVideoErrorMessage,
  isRegularVideoFile,
} from "../../../../utils/regularVideoUpload.js";
import {
  getPostMediaErrorMessage,
  isPostImageOverInputLimit,
  preparePostImageForUpload,
} from "../../../../utils/postImageOptimize.js";
import {
  getDraftUploadedMedia,
  rememberDraftUploadedMedia,
} from "../../../../utils/postDraftUploadCache.js";

import MessagesNavBadge from "../../../Messages/MessagesNavBadge";
import GiftInboxBadge from "../../../Gifts/GiftInboxBadge";
import profileIcons from "../../../../constants/profileIcons";
import { DEFAULT_AVATAR } from "../../../../constants/brand";
import { getOwnProfileFriendsCount } from "../../../../utils/profileFriends";
import {
  normalizeFriendListItem,
  getFriendRouteHandle,
  getFriendDisplayLabel,
} from "../../../../utils/profileFriendNav";
import { dedupeAsync } from "../../../../utils/dedupeAsync";
import { mapApiPostToFeedItem } from "../../../../utils/mapApiPostToFeedItem";
import { useProfileAuthorFeed } from "../../../../hooks/useProfileAuthorFeed";
import ProfilePostsFeed from "../ProfilePostsFeed/ProfilePostsFeed";
import CreatePostModal from "../../../PostFeed/CreatePostModal";
import DeletePostConfirmDialog from "../../../PostFeed/DeletePostConfirmDialog";
import { usePostComposerTransferStore } from "../../../../zustand/usePostComposerTransferStore";
import { detectCurrentLocationLabel } from "../../../../utils/postGeolocation";
import StoryViewerModalGate from "../../../Stories/StoryViewerModalGate";
import StoryUploadModal from "../../../Stories/StoryUploadModal";
import { CLOUDINARY_DISPLAY_PROFILE } from "../../../../utils/cloudinaryDisplayProfiles";
import ProfileVipFriendAvatar from "../ProfileVipFriendAvatar";
import ProfileInfoPanel from "../ProfileInfoPanel/ProfileInfoPanel";
import OnlineStatus from "../../../Presence/OnlineStatus";
import UserAvatar from "../../../UserAvatar/UserAvatar";
import MobileVipPhotoLightbox from "../../../UserAvatar/MobileVipPhotoLightbox";
import { shouldShowProfileVipVisual } from "../../../../utils/shouldShowOwnProfileVipVisual";
import { useTouchAvatarUx } from "../../../../utils/isTouchAvatarUx";
import "./ProfileHome.scss";

/** Іконки тільки для actionsBlock (чорно-білі SVG) */
const actionIcons = {
  plus: "/icon-black/plus.svg",
  video: "/icon-black/videocamera.svg",
  pencil: "/icon-black/pencil.svg",
  music: profileIcons.storyEditorMusic,
};

export default function ProfileHome({
  user,
  /** User id whose posts to show — must match profile owner (GET /posts/users/:id/posts) */
  postsAuthorId,
  /** Defer posts/stories fetch until profile shell is painted */
  loadSecondary = true,
  /** Список взаємних друзів (GET /subscriptions/connections?tab=friends) для блоку «Друзі» */
  followingList,
  /** Counters of the friends-page lists (friends / followers / following / vip); null until loaded. */
  connectionCounts = null,
  /** Open /friends on the given list */
  onOpenConnections,
  friendsLoadState = "ready",
  onRetryFriends,
  /** Відкрити профіль користувача за username (клік по аватару друга) */
  onOpenUser,
  /** Open /friends with all contact tabs */
  onShowMore,
  /** Open people search to find new users */
  onFindFriends,
  refreshMe,
  onEditProfile,
  onMessages,
  onGifts,
  onSaved,
  onWallet,
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const composerTextareaRef = useRef(null);
  const postMediaInputRef = useRef(null);
  const postVideoMediaInputRef = useRef(null);

  const [newPostText, setNewPostText] = useState("");
  const [postAudience, setPostAudience] = useState("DEFAULT");
  const [postLocation, setPostLocation] = useState("");
  const [isDetectingLocation, setIsDetectingLocation] = useState(false);
  const [postMediaFiles, setPostMediaFiles] = useState([]);
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [locationPanelOpen, setLocationPanelOpen] = useState(false);
  const [isPublishingPost, setIsPublishingPost] = useState(false);
  const [postVideoUploadProgress, setPostVideoUploadProgress] = useState(null);
  const [postPublishPhase, setPostPublishPhase] = useState(null);
  /** { current, total } photo counter for optimise / upload status */
  const [postPhotoProgress, setPostPhotoProgress] = useState(null);
  const [cropModalSrc, setCropModalSrc] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  /** URL фото для перегляду в повному розмірі (null = закрито) */
  const [viewImageUrl, setViewImageUrl] = useState(null);
  const touchAvatarUx = useTouchAvatarUx();
  const profileVipVisual = shouldShowProfileVipVisual(user);
  const mobileVipPhotoViewer = profileVipVisual && touchAvatarUx;
  const [profileStories, setProfileStories] = useState([]);
  const [profileStoriesLoading, setProfileStoriesLoading] = useState(false);
  const [isStoryViewerOpen, setIsStoryViewerOpen] = useState(false);
  const [storyViewerStoryIndex, setStoryViewerStoryIndex] = useState(0);
  const [isStoryUploadOpen, setIsStoryUploadOpen] = useState(false);
  const [isInfoOpen, setIsInfoOpen] = useState(false);

  const {
    feedPosts,
    setFeedPosts,
    feedLoading,
    feedError,
    feedActions,
    postsCount: profilePostsCount,
  } = useProfileAuthorFeed(postsAuthorId, {
    enabled: loadSecondary,
    username: user?.username || user?.nick || user?.nickname || "",
  });

  useEffect(() => {
    if (!viewImageUrl) return;
    const onEscape = (e) => e.key === "Escape" && setViewImageUrl(null);
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [viewImageUrl]);

  // Preview URLs are revoked when an item is removed, after publishing, and on unmount — not on
  // every list change (that broke previews of files still in the draft, e.g. after reopening it).
  const postMediaFilesRef = useRef(postMediaFiles);
  useEffect(() => {
    postMediaFilesRef.current = postMediaFiles;
  }, [postMediaFiles]);
  useEffect(() => {
    return () => {
      postMediaFilesRef.current.forEach((f) => {
        if (f?.previewUrl) URL.revokeObjectURL(f.previewUrl);
      });
    };
  }, []);

  const myPhotosSectionRef = useRef(null);

  const handleMyPhotos = () => {
    navigate("/profile/photos");
  };

  const username =
    user?.username || user?.nick || user?.nickname || user?.login || "";

  const fullNameReal =
    [user?.firstName, user?.lastName].filter(Boolean).join(" ") || "";

  const titleName = username || fullNameReal || t('common.user');
  const displayAvatar = user?.avatarUrl || user?.avatar || DEFAULT_AVATAR;
  const profileUserId = user?.id || user?._id || postsAuthorId;
  useEffect(() => {
    if (!loadSecondary) return;

    let cancelled = false;

    const loadProfileStories = async () => {
      if (!profileUserId) {
        setProfileStories([]);
        return;
      }

      try {
        setProfileStoriesLoading(true);

        const list = await dedupeAsync(`stories:user:${profileUserId}`, () =>
          storiesApi.getUserStories(profileUserId),
        );

        if (cancelled) return;

        const sortStoriesOldToNew = (stories = []) =>
          [...stories].sort(
            (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0)
          );

        const normalized = Array.isArray(list?.[0]?.stories)
          ? list[0].stories
          : Array.isArray(list)
            ? list
            : [];

        setProfileStories(sortStoriesOldToNew(normalized));

      } catch (e) {
        if (!cancelled) {
          console.error("[profile stories] failed", e);
          setProfileStories([]);
        }
      } finally {
        if (!cancelled) setProfileStoriesLoading(false);
      }
    };

    loadProfileStories();

    return () => {
      cancelled = true;
    };
  }, [profileUserId, loadSecondary]);
  const hasProfileStories = profileStories.length > 0;

  const profileStoryGroups = hasProfileStories
    ? [
      {
        author: {
          id: profileUserId,
          firstName: user?.firstName,
          lastName: user?.lastName,
          username,
          avatarUrl: displayAvatar,
        },
        stories: profileStories,
      },
    ]
    : [];

  const findFirstUnviewedStoryIndex = (stories = []) => {
    const index = stories.findIndex((story) => story?.viewedByMe !== true);
    return index >= 0 ? index : 0;
  };

  const openProfileStories = () => {
    setViewImageUrl(null);
    setStoryViewerStoryIndex(findFirstUnviewedStoryIndex(profileStories));
    setIsStoryViewerOpen(true);
  };

  const composerFirstName =
    (user?.firstName && String(user.firstName).trim()) ||
    (fullNameReal ? fullNameReal.split(/\s+/)[0] : "") ||
    (username || "");
  const composerPlaceholder = composerFirstName
    ? t('posts.placeholderWithName', { name: composerFirstName })
    : t('posts.placeholder');

  const profileCity = String(user?.city || "").trim();
  const profileCountry = String(user?.country || "").trim();
  const bioLine1 = fullNameReal;

  const friends = useMemo(() => {
    if (Array.isArray(followingList) && followingList.length > 0) {
      return followingList.map(normalizeFriendListItem).filter(Boolean);
    }
    return Array.isArray(user?.friends)
      ? user.friends.map(normalizeFriendListItem).filter(Boolean)
      : [];
  }, [followingList, user?.friends]);

  const openFriendProfile = (f) => {
    const h = getFriendRouteHandle(f);
    if (h) onOpenUser?.(h);
  };
  const hasFriends = friends.length > 0;
  const classifiedFriendsCount = connectionCounts?.friends ?? null;
  const displayFriendsCount = getOwnProfileFriendsCount(
    classifiedFriendsCount,
    friends.length,
  );

  const onFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => setCropModalSrc(reader.result);
    reader.readAsDataURL(file);

    e.target.value = "";
  };

  const appendPostMediaFiles = (files, { preferKind } = {}) => {
    const oversizedPhotos = files.filter(isPostImageOverInputLimit);
    if (oversizedPhotos.length) {
      toast.error(t("posts.imageErrors.POST_IMAGE_TOO_LARGE_INPUT"));
      files = files.filter((file) => !isPostImageOverInputLimit(file));
      if (!files.length) return;
    }
    const accepted = files.filter((file) => {
      const mime = resolvePostMediaMime(file);
      if (preferKind === "image") return mime.startsWith("image/");
      if (preferKind === "video") return isRegularVideoFile(file);
      return mime.startsWith("image/") || isRegularVideoFile(file);
    });
    if (!accepted.length) {
      toast.error(
        preferKind === "video"
          ? t("posts.toast.videoRequired")
          : t("posts.toast.imageRequired")
      );
      return;
    }

    setPostMediaFiles((prev) => {
      const next = accepted.map((file) => {
        resolvePostMediaMime(file);
        return {
          id: `${file.name}-${file.size}-${file.lastModified}`,
          file,
          type: isRegularVideoFile(file) ? "video" : "image",
          previewUrl: URL.createObjectURL(file),
        };
      });
      return [...prev, ...next];
    });
  };

  const onPostPhotoSelect = (e) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    appendPostMediaFiles(files, { preferKind: "image" });
  };

  const onPostVideoSelect = (e) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    appendPostMediaFiles(files, { preferKind: "video" });
  };

  // A draft the user sends here from the Luna assistant. It opens the editor; text that is already there is replaced
  // only after the user has agreed. Nothing is published.
  const transferOffer = usePostComposerTransferStore((s) => s.offer);
  const [transferText, setTransferText] = useState(null);
  useEffect(() => {
    if (!transferOffer || isPublishingPost) return;
    const text = usePostComposerTransferStore.getState().take(user?.id);
    if (!text) return;
    if (newPostText.trim() && newPostText !== text) setTransferText(text);
    else setNewPostText(text);
    setIsComposerOpen(true);
  }, [transferOffer, isPublishingPost, newPostText, user?.id]);

  const closeComposer = () => {
    setIsComposerOpen(false);
    setIsDetectingLocation(false);
    setLocationPanelOpen(false);
  };

  const handleUseCurrentLocation = async () => {
    if (isDetectingLocation) return;
    setIsDetectingLocation(true);
    try {
      const label = await detectCurrentLocationLabel();
      if (label) {
        setPostLocation(label);
        setLocationPanelOpen(true);
      }
    } catch {
      /* permission denied / unavailable — silent */
    } finally {
      setIsDetectingLocation(false);
    }
  };

  const removePostMedia = (id) => {
    setPostMediaFiles((prev) => {
      const fileToRemove = prev.find((item) => item.id === id);
      if (fileToRemove?.previewUrl) URL.revokeObjectURL(fileToRemove.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const handlePublishPost = async () => {
    const trimmedText = newPostText.trim();

    if (!trimmedText && postMediaFiles.length === 0) {
      toast.error(t('posts.validation.emptyTextOrPhoto'));
      return;
    }

    if (isPostFullTextTooLong(newPostText)) {
      toast.error(t('posts.validation.tooLong'));
      return;
    }

    let publishPhase = "upload";
    // IDs of my newest posts before anything is sent (duplicate guard, started with the uploads).
    const myPostsSnapshot = profileUserId ? snapshotMyPostIds(profileUserId) : Promise.resolve(null);
    try {
      setIsPublishingPost(true);
      setPostPublishPhase("upload");
      setPostVideoUploadProgress(null);
      setPostPhotoProgress(null);

      // Upload all selected media first. If any file fails — do NOT create the post.
      let media = [];
      if (postMediaFiles.length > 0) {
        if (!isPostImageUploadEnabled()) {
          toast.error(t('posts.toast.mediaUploadDisabled'));
          return;
        }

        const uploaded = [];
        const photoTotal = postMediaFiles.filter(
          (item) => item?.file && !isRegularVideoFile(item.file)
        ).length;
        let photoIndex = 0;
        for (const [index, item] of postMediaFiles.entries()) {
          if (!item?.file) {
            throw new Error(t('posts.toast.mediaUploadFileFailed'));
          }

          let file = item.file;
          console.info("[post-media-upload] selected", {
            name: file.name,
            type: file.type,
            resolvedType: resolvePostMediaMime(file),
            size: file.size,
          });

          const isVideo = isRegularVideoFile(file);
          if (!isVideo) photoIndex += 1;
          // Retry after a failure: files that already reached Cloudinary are not uploaded again.
          const alreadyUploaded = getDraftUploadedMedia(item.file);
          if (alreadyUploaded) {
            uploaded.push({ url: alreadyUploaded.url, type: alreadyUploaded.mediaType, order: index });
            continue;
          }
          if (isVideo) {
            setPostPhotoProgress(null);
            setPostVideoUploadProgress(0);
          } else {
            // Photos are optimised one at a time right before upload (≤ 15 MB in, ≤ 5 MB out).
            setPostPhotoProgress({ current: photoIndex, total: photoTotal });
            setPostPublishPhase("optimize");
            file = await preparePostImageForUpload(file);
            setPostPublishPhase("upload");
          }
          const { url, mediaType } = await uploadPostMedia(file, {
            onProgress: isVideo ? setPostVideoUploadProgress : undefined,
          });
          rememberDraftUploadedMedia(item.file, { url, mediaType });
          if (isVideo) setPostVideoUploadProgress(100);
          uploaded.push({
            url,
            type: mediaType,
            order: index,
          });
        }
        media = uploaded;
      }

      publishPhase = "create";
      setPostPhotoProgress(null);
      setPostPublishPhase("create");
      const locationName = postLocation.trim();
      const createPayload = {
        fullText: trimmedText || "\u200B",
        media,
        location: locationName || undefined,
        ...audiencePayload(user?.vipEnabled ? postAudience : "DEFAULT"),
      };
      // Duplicate guard after a lost response (best effort, not idempotency): postCreateRecovery.js.
      const created = profileUserId
        ? await createPostOnce(profileUserId, createPayload, {
            snapshot: myPostsSnapshot,
            create: () => postsApi.create(createPayload),
          })
        : await postsApi.create(createPayload);

      const feedItem = mapApiPostToFeedItem(created);
      const createdAuthorId = created?.author?.id;
      const belongsOnThisProfile =
        !postsAuthorId ||
        !createdAuthorId ||
        createdAuthorId === postsAuthorId;
      if (feedItem && belongsOnThisProfile) {
        setFeedPosts((prev) => {
          const withoutDup = prev.filter((p) => p.id !== feedItem.id);
          return [feedItem, ...withoutDup];
        });
      }
      // Also inject new post into global first-page cache so it appears at the top there.
      if (feedItem && typeof window !== "undefined") {
        try {
          const key = "first-page-feed-cache";
          const raw = window.localStorage.getItem(key);
          const parsed = raw ? JSON.parse(raw) : [];
          const prevList = Array.isArray(parsed) ? parsed : [];
          const withoutDup = prevList.filter((p) => String(p?.id) !== String(feedItem.id));
          const next = [feedItem, ...withoutDup].sort(
            (a, b) =>
              new Date(b?.createdAt || 0).getTime() - new Date(a?.createdAt || 0).getTime()
          );
          window.localStorage.setItem(key, JSON.stringify(next.slice(0, 100)));
        } catch {
          // ignore cache write errors
        }
      }

      toast.success(t('posts.toast.published'), {
        description: created?.visibility === "VIP" ? t('vipContent.publishedVip') : undefined,
      });
      setPostAudience("DEFAULT");
      setNewPostText("");
      setPostLocation("");
      postMediaFiles.forEach((f) => {
        if (f?.previewUrl) URL.revokeObjectURL(f.previewUrl);
      });
      setPostMediaFiles([]);
      closeComposer();
    } catch (err) {
      const details = getApiErrorMessage(err);
      console.error("[post-publish] failed", {
        details,
        raw: err,
        selectedMedia: postMediaFiles.map((item) => ({
          name: item?.file?.name,
          type: item?.file?.type,
          resolvedType: item?.file ? resolvePostMediaMime(item.file) : null,
          size: item?.file?.size,
        })),
      });
      toast.error(
        getPostMediaErrorMessage(err, t) ||
          getPostPublishFailureToast({
            phase: publishPhase,
            details,
            errorCode: getApiErrorCode(err),
            videoMessage: getRegularVideoErrorMessage(err, t),
            t,
          }),
        { description: t("posts.toast.draftKept") }
      );
      // Keep modal open and preserve text / selected media.
    } finally {
      setIsPublishingPost(false);
      setPostPublishPhase(null);
      setPostVideoUploadProgress(null);
      setPostPhotoProgress(null);
    }
  };

  const handleAvatarConfirm = async (croppedPixels, options) => {
    if (!cropModalSrc || !croppedPixels) return;

    try {
      setIsSaving(true);
      const file = await cropImageToFile(cropModalSrc, croppedPixels, "avatar.jpg", {
        mode: options?.mode,
        outputSize: AVATAR_OUTPUT_SIZE,
      });
      await authApi.uploadAvatar(file);
      await refreshMe?.();
      setCropModalSrc(null);
      toast.success(t("profile.editForm.toast.avatarUpdated"));
    } catch (err) {
      const msg =
        err?.response?.status === 401
          ? t('profile.toast.avatarSessionExpired')
          : getApiErrorMessage(err) || t('profile.toast.avatarSaveError');
      toast.error(String(msg));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="profile-home">
      <div className="profile-container">
        {/* ================= TOP: avatar + name + badges ================= */}
        <section className="profileBlock">
          {/* LEFT: avatar */}
          <div className="profileLeft">
            <div className="leftStack">
              <div className="avatarWrap">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="fileInput"
                  onChange={onFileSelect}
                />

                <div className={`avatarBorder ${hasProfileStories ? "avatarBorder--hasStories" : ""}`}>
                  <div
                    className="avatarInner avatarInner--clickable"
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (profileStoriesLoading) return;

                      if (hasProfileStories) {
                        openProfileStories();
                        return;
                      }

                      setViewImageUrl(displayAvatar);
                    }}

                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      if (profileStoriesLoading) return;

                      if (hasProfileStories) {
                        openProfileStories();
                        return;
                      }

                      setViewImageUrl(displayAvatar);
                    }}
                    aria-label={t('profile.viewPhotoFull')}
                  >
                    <UserAvatar
                      user={user}
                      src={displayAvatar}
                      alt={titleName}
                      className="avatar"
                      flip
                      introFlip
                      vipVisual={profileVipVisual}
                      displayProfile={CLOUDINARY_DISPLAY_PROFILE.AVATAR_PROFILE}
                      fetchPriority="high"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  className="avatarEdit"
                  aria-label={t('profile.editForm.changePhoto')}
                  onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
                  disabled={isSaving}
                >
                  <img src={profileIcons.live} alt="" />
                </button>
              </div>

              <button
                type="button"
                className={`profileAvatarInfoBtn${isInfoOpen ? " is-active" : ""}`}
                onClick={() => setIsInfoOpen((open) => !open)}
                aria-expanded={isInfoOpen}
                aria-controls="profile-info-panel"
              >
                {isInfoOpen ? t('common.close') : t('profile.tabs.info')}
              </button>
            </div>
          </div>

          {/* CENTER: name + bio + badges */}
          <div className="profileInfo">
            <h1 className="name">
              <span className="nameText">{titleName}</span>
            </h1>

            <div className="profileBioWrap">
              {bioLine1 && <p className="bio bioName">{bioLine1}</p>}
              {(profileCity || profileCountry) && (
                <p className="bio bioLocation">
                  {profileCity ? (
                    <span className="bioLocation__city">
                      {profileCity}{profileCountry ? "," : null}
                    </span>
                  ) : null}
                  {profileCity && profileCountry ? " " : null}
                  {profileCountry ? <span className="bioLocation__country">{profileCountry}</span> : null}
                </p>
              )}
            </div>

            <div className="profileInfoAside">
              <div className="profileMobileBadges">
                <button
                  type="button"
                  className="profileMobileBadges__btn"
                  onClick={handleMyPhotos}
                  aria-label={t('profile.myPhotos')}
                >
                  <img src={profileIcons.myPhotos} alt="" className="profileMobileBadges__icon" />
                  <span className="profileMobileBadges__label">{t('profile.myPhotos')}</span>
                </button>

                <button type="button" className="profileMobileBadges__btn" onClick={onSaved} aria-label={t('profile.saved')}>
                  <img src={profileIcons.saved} alt="" className="profileMobileBadges__icon" />
                  <span className="profileMobileBadges__label">{t('profile.saved')}</span>
                </button>

                <button type="button" className="profileMobileBadges__btn" onClick={onGifts} aria-label={t('profile.gifts')}>
                  <span className="profileMobileBadges__iconWrap">
                    <img src={profileIcons.giftIcon} alt="" className="profileMobileBadges__icon" />
                    <GiftInboxBadge />
                  </span>
                  <span className="profileMobileBadges__label">{t('profile.gifts')}</span>
                </button>

                <button type="button" className="profileMobileBadges__btn" onClick={onWallet} aria-label={t('profile.myBalance')}>
                  <img src={profileIcons.balance} alt="" className="profileMobileBadges__icon" />
                  <span className="profileMobileBadges__label">{t('profile.myBalance')}</span>
                </button>
              </div>

              <div className="badgesRow">
                <button type="button" className="badgeItem" onClick={handleMyPhotos} aria-label={t('profile.myPhotos')}>
                  <img className="badgeIcon" src={profileIcons.myPhotos} alt="" />
                  <span className="badgeText">{t('profile.myPhotos')}</span>
                </button>

                <button type="button" className="badgeItem" onClick={onWallet} aria-label={t('profile.myBalance')}>
                  <img className="badgeIcon" src={profileIcons.balance} alt="" />
                  <span className="badgeText">{t('profile.myBalance')}</span>
                </button>

                <button type="button" className="badgeItem" onClick={onSaved} aria-label={t('profile.saved')}>
                  <img className="badgeIcon" src={profileIcons.saved} alt="" />
                  <span className="badgeText">{t('profile.saved')}</span>
                </button>
              </div>

              <div className="profileMobileGifts">
                <button type="button" className="profileMobileGifts__btn" onClick={onGifts} aria-label={t('profile.gifts')}>
                  <span className="profileMobileGifts__iconWrap">
                    <img src={profileIcons.giftIcon} alt="" className="profileMobileGifts__icon" />
                    <GiftInboxBadge />
                  </span>
                  <span className="profileMobileGifts__label">{t('profile.gifts')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* RIGHT */}
          <div className="profileRight">
            <div className="profileRight__stack">
              <button
                type="button"
                className="btnMessages btnMessages--inbox"
                onClick={onMessages}
                aria-label={t('profile.myMessages')}
              >
                <span className="btnMessages__iconWrap">
                  <img src={profileIcons.chat} alt="" className="msgIcon" />
                  <MessagesNavBadge />
                </span>
                <span className="msgText">{t('profile.myMessages')}</span>
              </button>
              <button
                type="button"
                className="btnMessages"
                onClick={onGifts}
                aria-label={t('profile.myGifts')}
              >
                <span className="btnMessages__iconWrap">
                  <img src={profileIcons.giftIcon} alt="" className="msgIcon" />
                  <GiftInboxBadge />
                </span>
                <span className="msgText">{t('profile.myGifts')}</span>
              </button>
              <button
                type="button"
                className="btnMessages btnMessages--desktopExtra"
                onClick={onSaved}
                aria-label={t('profile.saved')}
              >
                <img src={profileIcons.saved} alt="" className="msgIcon" />
                <span className="msgText">{t('profile.saved')}</span>
              </button>
              <button
                type="button"
                className="btnMessages btnMessages--desktopExtra"
                onClick={handleMyPhotos}
                aria-label={t('profile.myPhotos')}
              >
                <img src={profileIcons.myPhotos} alt="" className="msgIcon" />
                <span className="msgText">{t('profile.myPhotos')}</span>
              </button>
            </div>
          </div>
        </section>

        <ProfileInfoPanel
          user={user}
          isOpen={isInfoOpen}
          editable
          connectionCounts={connectionCounts}
          onOpenConnections={onOpenConnections}
          postsCount={profilePostsCount}
          onEditProfile={onEditProfile}
          onUserUpdated={refreshMe}
          id="profile-info-panel"
        />

        {/* ================= ACTIONS ================= */}
        <section className="actionsSection">
          <div className="actionsBlock">
            <div className="actionsRowDesktop">
              <button
                className="actionBtn actionBtnDesktop"
                type="button"
                onClick={() => setIsStoryUploadOpen(true)}
                aria-label={t("profile.tabs.stories")}
              >
                <span className="actionBtnLeft">
                  <span className="actionRound">
                    <img src={actionIcons.plus} alt="" />
                  </span>
                  <span className="actionLabel actionLabel--mobile">{t("profile.tabs.stories")}</span>
                  <span className="actionLabel actionLabel--desktop">{t("profile.tabs.stories")}</span>
                </span>
              </button>

              <button
                className="actionBtn actionBtnDesktop"
                type="button"
                onClick={() => navigate("/video")}
                aria-label={t("profile.actions.reels")}
              >
                <span className="actionBtnLeft">
                  <span className="actionRound">
                    <img src={actionIcons.video} alt="" />
                  </span>
                  <span className="actionLabel actionLabel--mobile">{t("profile.actions.reels")}</span>
                  <span className="actionLabel actionLabel--desktop">{t("profile.actions.reels")}</span>
                </span>
              </button>

              <button
                className="actionBtn actionBtnDesktop"
                type="button"
                onClick={() => navigate("/live", { state: { mode: "owner" } })}
                aria-label={t('profile.actions.liveDesktop')}
              >
                <span className="actionBtnLeft">
                  <span className="actionRound">
                    <img src={actionIcons.video} alt="" />
                  </span>
                  <span className="actionLabel actionLabel--mobile">{t('profile.actions.live')}</span>
                  <span className="actionLabel actionLabel--desktop">{t('profile.actions.liveDesktop')}</span>
                </span>
                <span className="actionRightArrow" aria-hidden="true">›</span>
              </button>

              <button
                className="actionBtn actionBtnDesktop"
                type="button"
                onClick={() => navigate("/music")}
                aria-label={t('profile.actions.music')}
              >
                <span className="actionBtnLeft">
                  <span className="actionRound">
                    <img src={actionIcons.music} alt="" />
                  </span>
                  <span className="actionLabel actionLabel--mobile">{t('profile.actions.music')}</span>
                  <span className="actionLabel actionLabel--desktop">{t('profile.actions.music')}</span>
                </span>
              </button>
            </div>

            <div className="actionsRow1">
              <button
                className="actionBtn"
                type="button"
                onClick={() => navigate("/video")}
                aria-label={t('profile.actions.reels')}
              >
                <span>{t('profile.actions.reels')}</span>
                <img src={actionIcons.video} alt="" />
              </button>

              <button
                type="button"
                className="actionBtn"
                onClick={onEditProfile}
              >
                <span>{t('profile.editProfile')}</span>
                <img src={actionIcons.pencil} alt="" />
              </button>

              <button className="actionBtn actionMore" type="button" aria-label={t('profile.more')}>
                …
              </button>
            </div>

            <div className="actionsRow2">
              <button className="actionBtn" type="button">
                <span>{t('profile.actions.addStoryShort')}</span>
                <span className="actionPlus">
                  <img src={actionIcons.plus} alt="" />
                </span>
              </button>

              <button className="actionBtn" type="button">
                <span>{t('profile.actions.live')}</span>
                <img src={actionIcons.video} alt="" />
              </button>
            </div>
          </div>
        </section>

        {/* ================= VIP / FRIENDS ================= */}
        <section className="vipCard">
          <button
            type="button"
            className="friendsTitle"
            onClick={onShowMore}
            aria-label={t('profile.friends.titleWithCount', { count: displayFriendsCount })}
          >
            <span className="friendsTitle__label">{t('profile.friends.title')}</span>{" "}
            <span className="friendsTitle__count">{friendsLoadState !== "ready" && !hasFriends && classifiedFriendsCount == null ? "—" : displayFriendsCount}</span>
          </button>

          {hasFriends ? (
            <div className="vipRow">
              {friends.slice(0, 7).map((v) => {
                const handle = getFriendRouteHandle(v);
                const canOpen = Boolean(handle);
                const label = getFriendDisplayLabel(v);
                return (
                  <div key={v.id} className="vipItem">
                    <div className="vipFriendCell">
                      <button
                        type="button"
                        className="vipAvatarWrap vipAvatarWrap--clickable"
                        onClick={() => openFriendProfile(v)}
                        disabled={!canOpen}
                        aria-label={
                          canOpen
                            ? t('profile.friends.profileOf', { name: handle })
                            : t('profile.friends.profileUnavailable')
                        }
                      >
                        <ProfileVipFriendAvatar src={v.avatar} />
                        <OnlineStatus
                          userId={v.id}
                          user={v}
                          className="onlineStatus--onAvatar onlineDot"
                        />
                      </button>
                      {(label || canOpen) && (
                        <button
                          type="button"
                          className="vipFriendNameBtn"
                          onClick={() => openFriendProfile(v)}
                          disabled={!canOpen}
                          aria-label={
                            canOpen
                              ? t('profile.friends.openProfile', { name: handle })
                              : undefined
                          }
                        >
                          <span className="vipFriendNameText">
                            {label || handle || "—"}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : friendsLoadState !== "ready" ? (
            <p className="friendsEmptyMsg" role="status">
              {friendsLoadState === "error" ? t('friends.page.loadError') : t('common.loading')}
            </p>
          ) : (
            <p className="friendsEmptyMsg">{t('profile.friends.empty')}</p>
          )}

          {friendsLoadState === "error" && (
            <button type="button" className="findFriendsBtn" onClick={onRetryFriends}>
              {t('common.retry')}
            </button>
          )}

          <div className="friendsActions">
            <button
              className="showMoreBtn"
              type="button"
              onClick={onShowMore}
            >
              {t('profile.friends.allContacts')}
            </button>
            <button
              type="button"
              className="findFriendsBtn"
              onClick={onFindFriends}
            >
              {t('profile.friends.findFriends')}
            </button>
          </div>
        </section>

        {/* ================= NEW POST ================= */}
        <section className="newPost" ref={myPhotosSectionRef} id="profile-my-photos">
          <div className="newPostHead">
            <h3 className="newPostTitle">{t('posts.createTitle')}</h3>
          </div>

          <button
            type="button"
            className="postInputTrigger"
            onClick={() => setIsComposerOpen(true)}
          >
            {composerPlaceholder}
          </button>
        </section>

        <ProfilePostsFeed
          feedPosts={feedPosts}
          feedLoading={feedLoading}
          feedError={feedError}
          feedActions={feedActions}
          displayAvatar={displayAvatar}
          titleName={titleName}
          onViewProfileAvatar={() => setViewImageUrl(displayAvatar)}
        />

      </div>

      {cropModalSrc && (
        <AvatarCropModal
          src={cropModalSrc}
          onClose={() => setCropModalSrc(null)}
          onConfirm={handleAvatarConfirm}
        />
      )}

      {isComposerOpen && (
        <CreatePostModal
          authorName={titleName}
          displayAvatar={displayAvatar}
          showOnlineDot={user?.isOnline === true || user?.online === true}
          text={newPostText}
          onTextChange={setNewPostText}
          placeholder={t('posts.placeholder')}
          textareaRef={composerTextareaRef}
          postMediaFiles={postMediaFiles}
          onRemoveMedia={removePostMedia}
          postMediaInputRef={postMediaInputRef}
          postVideoInputRef={postVideoMediaInputRef}
          onPhotoSelect={onPostPhotoSelect}
          onVideoSelect={onPostVideoSelect}
          postLocation={postLocation}
          onPostLocationChange={setPostLocation}
          onClearLocation={() => setPostLocation("")}
          locationPanelOpen={locationPanelOpen}
          onToggleLocationPanel={() => setLocationPanelOpen((v) => !v)}
          onUseCurrentLocation={handleUseCurrentLocation}
          isDetectingLocation={isDetectingLocation}
          isPublishing={isPublishingPost}
          uploadProgress={postVideoUploadProgress}
          photoProgress={postPhotoProgress}
          publishPhase={postPublishPhase}
          onPublish={handlePublishPost}
          onClose={closeComposer}
          canPublish={
            (Boolean(newPostText.trim()) || postMediaFiles.length > 0) &&
            !isPostFullTextTooLong(newPostText)
          }
          showVisibilityPicker={user?.vipEnabled === true}
          visibility={postAudience}
          onVisibilityChange={setPostAudience}
        />
      )}

      <DeletePostConfirmDialog
        isOpen={transferText !== null}
        title={t('lunaAssistant.creations.transfer.title')}
        description={t('lunaAssistant.creations.transfer.description')}
        confirmLabel={t('lunaAssistant.creations.transfer.confirm')}
        cancelLabel={t('lunaAssistant.creations.transfer.cancel')}
        onCancel={() => setTransferText(null)}
        onConfirm={() => {
          setNewPostText(transferText);
          setTransferText(null);
        }}
      />

      {/* Перегляд фото в повному розмірі */}
      {viewImageUrl && !mobileVipPhotoViewer && (
        <div
          className="profile-home__imageViewer"
          role="dialog"
          aria-modal="true"
          aria-label={t('profile.viewPhotoFull')}
          onClick={() => setViewImageUrl(null)}
        >
          <button
            type="button"
            className="profile-home__imageViewerClose"
            onClick={() => setViewImageUrl(null)}
            aria-label={t('common.close')}
          >
            ×
          </button>
          <img
            src={viewImageUrl}
            alt=""
            className="profile-home__imageViewerImg"
            onClick={(e) => e.stopPropagation()}
            draggable={false}
          />
        </div>
      )}
      <MobileVipPhotoLightbox
        user={user}
        photoUrl={viewImageUrl}
        isOpen={Boolean(viewImageUrl) && mobileVipPhotoViewer}
        vipVisual={profileVipVisual}
        onClose={() => setViewImageUrl(null)}
      />
      <StoryViewerModalGate
        isOpen={isStoryViewerOpen}
        groups={profileStoryGroups}
        initialGroupIndex={0}
        initialStoryIndex={storyViewerStoryIndex}
        currentUserId={profileUserId}
        onClose={() => setIsStoryViewerOpen(false)}
        onViewed={() => {
          setProfileStories((prev) =>
            prev.map((story) => ({
              ...story,
              viewedByMe: true,
            }))
          );
        }}
        onDeleteStory={async (storyId) => {
          await storiesApi.deleteStory(storyId);

          setProfileStories((prev) =>
            prev.filter((story) => String(story.id) !== String(storyId))
          );

          setIsStoryViewerOpen(false);
        }}
      />
      <StoryUploadModal
        isOpen={isStoryUploadOpen}
        onClose={() => setIsStoryUploadOpen(false)}
        onCreated={() => {
          setIsStoryUploadOpen(false);
        }}
      />
    </div>
  );
}
