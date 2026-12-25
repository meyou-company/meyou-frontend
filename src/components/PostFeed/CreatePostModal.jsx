import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import profileIcons from "../../constants/profileIcons";
import EmojiPickerButton from "../EmojiPicker/EmojiPickerButton";
import LunmeyoDraftChips from "../Lunmeyo/LunmeyoDraftChips";
import {
  addLunmeyoComposerSticker,
  parseLunmeyoComposer,
  removeLunmeyoComposerSticker,
  replaceLunmeyoComposerDisplay,
} from "../../utils/lunmeyoComposer";
import {
  countPostChars,
  formatPostCharCounter,
  isPostFullTextTooLong,
  POST_FULL_TEXT_MAX,
} from "../../utils/postText";
import "./CreatePostModal.scss";
import { useEscapeClose } from "../../hooks/useEscapeClose";

const TEXTAREA_MIN_PX = 72;
const TEXTAREA_MAX_VH = 0.28;

function syncComposerTextareaHeight(el) {
  if (!el) return;
  // On mobile we rely on CSS fixed height to avoid "compressed" feeling.
  if (window.innerWidth <= 480) {
    el.style.height = "";
    return;
  }
  const cap = Math.max(TEXTAREA_MIN_PX, Math.floor(window.innerHeight * TEXTAREA_MAX_VH));
  el.style.height = "auto";
  el.style.height = `${Math.min(Math.max(el.scrollHeight, TEXTAREA_MIN_PX), cap)}px`;
}

function ActionCard({
  icon,
  label,
  active,
  locationActive = false,
  onClick,
  ariaLabel,
}) {
  return (
    <button
      type="button"
      className={[
        "createPostModal__actionCard",
        active ? "createPostModal__actionCard--active" : "",
        locationActive ? "createPostModal__actionCard--locationActive" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      onClick={onClick}
      aria-label={ariaLabel ?? label}
      aria-pressed={active}
    >
      <img src={icon} alt="" className="createPostModal__actionIcon" aria-hidden="true" />
      <span className="createPostModal__actionLabel">{label}</span>
    </button>
  );
}

/**
 * Модалка створення допису (premium pastel UI).
 */
export default function CreatePostModal({
  authorName,
  displayAvatar,
  showOnlineDot = false,
  text,
  onTextChange,
  placeholder,
  textareaRef,
  postMediaFiles = [],
  onRemoveMedia,
  postMediaInputRef,
  postVideoInputRef,
  onPhotoSelect,
  onVideoSelect,
  postLocation = "",
  onPostLocationChange,
  onClearLocation,
  locationPanelOpen = false,
  onToggleLocationPanel,
  onUseCurrentLocation,
  isDetectingLocation = false,
  isPublishing = false,
  uploadProgress = null,
  /** @type {{ current: number, total: number } | null} photo counter while optimising / uploading */
  photoProgress = null,
  /** @type {'optimize' | 'upload' | 'create' | null} */
  publishPhase = null,
  onPublish,
  onClose,
  canPublish = false,
  showVisibilityPicker = false,
  visibility = "PUBLIC",
  onVisibilityChange,
}) {
  const { t } = useTranslation();
  const resolvedPlaceholder = placeholder ?? t('posts.placeholder');

  useEscapeClose(!isPublishing, onClose);

  const hasPhoto = postMediaFiles.some((m) => m.type === "image");
  const hasVideo = postMediaFiles.some((m) => m.type === "video");
  const hasLocation = Boolean(postLocation.trim());
  const showLocationPanel = locationPanelOpen || hasLocation;

  const locationPanelRef = useRef(null);
  const prevShowLocationPanelRef = useRef(false);

  useEffect(() => {
    const isMobile = typeof window !== "undefined" && window.innerWidth <= 480;
    const openedNow = showLocationPanel && !prevShowLocationPanelRef.current;

    if (isMobile && openedNow) {
      setTimeout(() => {
        locationPanelRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
        });
      }, 100);
    }

    prevShowLocationPanelRef.current = showLocationPanel;
  }, [showLocationPanel]);

  useEffect(() => {
    syncComposerTextareaHeight(textareaRef?.current);
  }, [text, textareaRef, showLocationPanel, postMediaFiles.length]);

  useEffect(() => {
    const prevHtml = document.documentElement.style.overflow;
    const prevBody = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = prevHtml;
      document.body.style.overflow = prevBody;
    };
  }, []);

  const progressLabel = (() => {
    if (!isPublishing) return null;
    if (publishPhase === "create") {
      return t("posts.create.creatingPost");
    }
    if (publishPhase === "optimize" && photoProgress) {
      return t("posts.create.optimizingPhoto", photoProgress);
    }
    if (publishPhase === "upload" && photoProgress && typeof uploadProgress !== "number") {
      return t("posts.create.uploadingPhoto", photoProgress);
    }
    if (typeof uploadProgress === "number") {
      if (uploadProgress >= 100) {
        return t("posts.create.processingMedia");
      }
      return t("posts.create.uploadingVideo", { percent: uploadProgress });
    }
    return t("posts.create.publishing");
  })();

  const charCount = countPostChars(text);
  const overLimit = isPostFullTextTooLong(text);
  const publishEnabled = canPublish && !overLimit;

  const { displayText, stickerIds } = parseLunmeyoComposer(text);

  const handleTextChange = useCallback(
    (next) => {
      onTextChange(next);
      requestAnimationFrame(() => syncComposerTextareaHeight(textareaRef?.current));
    },
    [onTextChange, textareaRef]
  );

  const handleDisplayChange = useCallback(
    (nextDisplay) => {
      handleTextChange(replaceLunmeyoComposerDisplay(text, nextDisplay));
    },
    [handleTextChange, text]
  );

  return (
    <div
      className="createPostModal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-post-title"
      onClick={onClose}
    >
      <div className="createPostModal__card" onClick={(e) => e.stopPropagation()}>
        <header className="createPostModal__header">
          <h2 id="create-post-title" className="createPostModal__title">
            {t('posts.create.title')}
          </h2>
          <button
            type="button"
            className="createPostModal__close"
            onClick={onClose}
            aria-label={t('posts.create.close')}
          >
            <img src={profileIcons.close} alt="" aria-hidden="true" />
          </button>
        </header>

        <div className="createPostModal__body">
          <div className="createPostModal__user">
            <div className="createPostModal__avatarWrap">
              <img
                src={displayAvatar}
                alt=""
                className="createPostModal__avatar"
              />
              {showOnlineDot ? (
                <span className="createPostModal__onlineDot" aria-hidden="true" />
              ) : null}
            </div>
            <div className="createPostModal__userMeta">
              <span className="createPostModal__userName">{authorName}</span>
            </div>
          </div>

          <div className="createPostModal__textareaWrap">
            <textarea
              ref={textareaRef}
              className="createPostModal__textarea"
              value={displayText}
              onChange={(e) => handleDisplayChange(e.target.value)}
              placeholder={resolvedPlaceholder}
              rows={3}
              aria-labelledby="create-post-title"
            />
            <EmojiPickerButton
              inputRef={textareaRef}
              value={displayText}
              onChange={handleDisplayChange}
              onSelectLunmeyo={(item) =>
                handleTextChange(addLunmeyoComposerSticker(text, item.id))
              }
              layout="post"
              className="createPostModal__emojiBtn"
              ariaLabel={t('posts.create.addEmoji')}
            />
          </div>
          <LunmeyoDraftChips
            stickerIds={stickerIds}
            onRemove={(index) =>
              handleTextChange(removeLunmeyoComposerSticker(text, index))
            }
          />
          <div className="createPostModal__charRow">
            <span
              className={`createPostModal__charCount${overLimit ? " is-over" : ""}`}
            >
              {formatPostCharCounter(charCount, POST_FULL_TEXT_MAX)}
            </span>
            {overLimit ? (
              <p className="createPostModal__charError" role="alert">
                {t("posts.validation.tooLong")}
              </p>
            ) : null}
          </div>

          {showVisibilityPicker ? (
            <fieldset className="createPostModal__visibility" disabled={isPublishing}>
              <legend className="createPostModal__visibilityLegend">
                {t('profile.photos.visibilityLabel')}
              </legend>
              <label className="createPostModal__visibilityOption">
                <input
                  type="radio"
                  name="post-visibility"
                  value="PUBLIC"
                  checked={visibility === "PUBLIC"}
                  onChange={() => onVisibilityChange?.("PUBLIC")}
                />
                <span>{t('profile.photos.visibilityPublic')}</span>
              </label>
              <label className="createPostModal__visibilityOption">
                <input
                  type="radio"
                  name="post-visibility"
                  value="VIP"
                  checked={visibility === "VIP"}
                  onChange={() => onVisibilityChange?.("VIP")}
                />
                <span>{t('profile.photos.visibilityVip')}</span>
              </label>
            </fieldset>
          ) : null}

          <input
            ref={postMediaInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/*"
            multiple
            className="createPostModal__fileInput"
            onChange={onPhotoSelect}
            tabIndex={-1}
            aria-hidden="true"
          />
          <input
            ref={postVideoInputRef}
            type="file"
            accept="video/mp4,video/quicktime,video/webm,video/x-m4v,.mp4,.mov,.m4v,video/*"
            multiple
            className="createPostModal__fileInput"
            onChange={onVideoSelect}
            tabIndex={-1}
            aria-hidden="true"
          />

          <div className="createPostModal__actions">
            <ActionCard
              icon={profileIcons.live}
              label={t('posts.create.photo')}
              active={hasPhoto}
              onClick={() => postMediaInputRef?.current?.click()}
            />
            <ActionCard
              icon={profileIcons.video}
              label={t('posts.create.video')}
              active={hasVideo}
              onClick={() => postVideoInputRef?.current?.click()}
            />
            <ActionCard
              icon={profileIcons.location}
              label={t('posts.create.location')}
              active={hasLocation || locationPanelOpen}
              locationActive={hasLocation || locationPanelOpen}
              onClick={onToggleLocationPanel}
            />
            <ActionCard
              icon={profileIcons.layoutBlack}
              label={t('posts.create.more')}
              active={false}
              onClick={() => textareaRef?.current?.focus()}
              ariaLabel={t('posts.create.moreAria')}
            />
          </div>

          {postMediaFiles.length > 0 && (
            <div className="createPostModal__mediaGrid">
              {postMediaFiles.map((media) => (
                <div key={media.id} className="createPostModal__mediaItem">
                  {media.type === "video" ? (
                    <video
                      src={media.previewUrl}
                      className="createPostModal__mediaPreview"
                      controls
                    />
                  ) : (
                    <img
                      src={media.previewUrl}
                      alt=""
                      className="createPostModal__mediaPreview"
                    />
                  )}
                  <button
                    type="button"
                    className="createPostModal__mediaRemove"
                    onClick={() => onRemoveMedia?.(media.id)}
                    aria-label={t('posts.create.removeMedia')}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          {showLocationPanel && (
            <section
              ref={locationPanelRef}
              className="createPostModal__locationPanel"
              aria-label={t('posts.create.locationPanelAria')}
            >
              <h3 className="createPostModal__locationTitle">
                {t('posts.create.locationTitle')}
              </h3>
              <p className="createPostModal__locationSubtitle">
                {t('posts.create.locationSubtitle')}
              </p>

              <div className="createPostModal__mapPreview" aria-hidden="true">
                <span className="createPostModal__mapPin">📍</span>
              </div>

              <div className="createPostModal__locationManual">
                <label className="createPostModal__locationManualField">
                  <span className="visually-hidden">{t('posts.create.locationPlaceholder')}</span>
                  <input
                    type="text"
                    className="createPostModal__locationInput"
                    value={postLocation}
                    onChange={(e) => onPostLocationChange?.(e.target.value)}
                    placeholder={t('posts.create.locationPlaceholder')}
                    autoComplete="off"
                  />
                </label>
                {hasLocation ? (
                  <button
                    type="button"
                    className="createPostModal__locationClear"
                    onClick={onClearLocation}
                    aria-label={t('posts.create.locationClear')}
                  >
                    ×
                  </button>
                ) : null}
              </div>

              <button
                type="button"
                className="createPostModal__locationDetect"
                onClick={onUseCurrentLocation}
                disabled={isDetectingLocation}
                aria-busy={isDetectingLocation}
              >
                {isDetectingLocation
                  ? t('posts.create.locationDetecting')
                  : t('posts.create.locationDetect')}
              </button>
            </section>
          )}

        </div>

        {isPublishing && progressLabel ? (
          <div className="createPostModal__progress" aria-live="polite">
            {typeof uploadProgress === 'number' ? (
              <div className="createPostModal__progressTrack">
                <div
                  className="createPostModal__progressBar"
                  style={{ width: `${Math.min(100, uploadProgress)}%` }}
                />
              </div>
            ) : null}
            <span className="createPostModal__progressLabel">{progressLabel}</span>
          </div>
        ) : null}

        <footer className="createPostModal__footer">
          <button
            type="button"
            className="createPostModal__cancelBtn"
            onClick={onClose}
            disabled={isPublishing}
          >
            {t('posts.create.cancel')}
          </button>
          <button
            type="button"
            className="createPostModal__publishBtn"
            disabled={isPublishing || !publishEnabled}
            onClick={onPublish}
          >
            {isPublishing ? progressLabel || t('posts.create.publishing') : t('posts.create.publish')}
          </button>
        </footer>

        <p className="createPostModal__privacy">
          <span className="createPostModal__privacyLock" aria-hidden="true">
            🔒
          </span>
          <span>{t('posts.create.privacy')}</span>
        </p>
      </div>
    </div>
  );
}
