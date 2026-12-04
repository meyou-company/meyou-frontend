import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import EmojiPickerButton from "../EmojiPicker/EmojiPickerButton";
import LunmeyoDraftChips from "../Lunmeyo/LunmeyoDraftChips";
import {
  addLunmeyoComposerSticker,
  parseLunmeyoComposer,
  removeLunmeyoComposerSticker,
  replaceLunmeyoComposerDisplay,
} from "../../utils/lunmeyoComposer";
import profileIcons from "../../constants/profileIcons";
import {
  isPostImageUploadEnabled,
  resolvePostMediaMime,
  uploadPostMedia,
} from "../../services/postImageUploadApi";
import { getApiErrorMessage } from "../../utils/getApiErrorMessage";
import {
  getRegularVideoErrorMessage,
  isRegularVideoFile,
} from "../../utils/regularVideoUpload.js";
import {
  getPostMediaErrorMessage,
  isPostImageOverInputLimit,
  preparePostImageForUpload,
} from "../../utils/postImageOptimize.js";
import {
  getDraftUploadedMedia,
  rememberDraftUploadedMedia,
} from "../../utils/postDraftUploadCache.js";
import {
  countPostChars,
  formatPostCharCounter,
  isPostFullTextTooLong,
  POST_FULL_TEXT_MAX,
} from "../../utils/postText";
import "./EditPostModal.scss";

function mediaItemId() {
  return `m-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function EditPostModal({
  post,
  isOpen,
  onClose,
  onSave,
  saving = false,
  displayAvatar,
}) {
  const { t } = useTranslation();
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const [text, setText] = useState("");
  const [location, setLocation] = useState("");
  const [existingMedia, setExistingMedia] = useState([]);
  const [newMediaFiles, setNewMediaFiles] = useState([]);
  const newMediaFilesRef = useRef(newMediaFiles);
  const [uploadProgress, setUploadProgress] = useState(null);
  /** { phase: 'optimize' | 'upload', current, total } while new photos are prepared / uploaded */
  const [photoStatus, setPhotoStatus] = useState(null);
  const mediaBusy = uploadProgress != null || photoStatus != null;
  const locked = saving || photoStatus != null;

  useEffect(() => {
    if (!isOpen || !post) return;
    setText(post.text ?? post.fullText ?? "");
    setLocation(post.location ?? "");
    setExistingMedia(
      Array.isArray(post.media)
        ? post.media.map((m, idx) => ({
            id: `existing-${idx}`,
            url: m.url,
            type: m.type === "VIDEO" ? "VIDEO" : "IMAGE",
            order: m.order ?? idx,
          }))
        : []
    );
    // Opening the modal for a post starts a new draft: release previews of the previous one.
    newMediaFilesRef.current.forEach((f) => {
      if (f?.previewUrl) URL.revokeObjectURL(f.previewUrl);
    });
    newMediaFilesRef.current = [];
    setNewMediaFiles([]);
  }, [isOpen, post]);

  // Preview URLs are revoked on removal, new draft and unmount — not on every list change
  // (that broke previews of files still in the draft).
  useEffect(() => {
    newMediaFilesRef.current = newMediaFiles;
  }, [newMediaFiles]);
  useEffect(() => {
    return () => {
      newMediaFilesRef.current.forEach((f) => {
        if (f?.previewUrl) URL.revokeObjectURL(f.previewUrl);
      });
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape" && !locked) onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, locked, onClose]);

  if (!isOpen || !post) return null;

  const onPickMedia = (e) => {
    let files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    if (files.some(isPostImageOverInputLimit)) {
      toast.error(t("posts.imageErrors.POST_IMAGE_TOO_LARGE_INPUT"));
      files = files.filter((file) => !isPostImageOverInputLimit(file));
      if (!files.length) return;
    }
    const accepted = files.filter((file) => {
      const mime = resolvePostMediaMime(file);
      return mime.startsWith("image/") || isRegularVideoFile(file);
    });
    if (!accepted.length) {
      toast.error(
        t("posts.toast.mediaRequired")
      );
      return;
    }
    const next = accepted.map((file) => {
      resolvePostMediaMime(file);
      return {
        id: mediaItemId(),
        file,
        previewUrl: URL.createObjectURL(file),
        type: isRegularVideoFile(file) ? "video" : "image",
      };
    });
    setNewMediaFiles((prev) => [...prev, ...next]);
  };

  const removeExisting = (id) => {
    setExistingMedia((prev) => prev.filter((m) => m.id !== id));
  };

  const removeNew = (id) => {
    setNewMediaFiles((prev) => {
      const item = prev.find((m) => m.id === id);
      if (item?.previewUrl) URL.revokeObjectURL(item.previewUrl);
      return prev.filter((m) => m.id !== id);
    });
  };

  const handleSave = async () => {
    const trimmed = (text ?? "").trim();
    const hasMedia = existingMedia.length > 0 || newMediaFiles.length > 0;
    if (!trimmed && !hasMedia) {
      toast.error(t('posts.validation.emptyContent'));
      return;
    }
    if (isPostFullTextTooLong(text)) {
      toast.error(t('posts.validation.tooLong'));
      return;
    }

    try {
      const media = [...existingMedia]
        .sort((a, b) => a.order - b.order)
        .map((m, idx) => ({
          url: m.url,
          type: m.type,
          order: idx,
        }));

      if (newMediaFiles.length > 0) {
        if (!isPostImageUploadEnabled()) {
          toast.error(t('posts.toast.editMediaUploadDisabled'));
          return;
        }
        const photoTotal = newMediaFiles.filter(
          (item) => item?.file && !isRegularVideoFile(item.file)
        ).length;
        let photoIndex = 0;
        for (const item of newMediaFiles) {
          if (!item?.file) {
            throw new Error(t('posts.toast.editMediaUploadFileFailed'));
          }
          let file = item.file;
          const isVideo = isRegularVideoFile(file);
          if (!isVideo) photoIndex += 1;
          // Retry after a failure: files that already reached Cloudinary are not uploaded again.
          const alreadyUploaded = getDraftUploadedMedia(item.file);
          if (alreadyUploaded) {
            media.push({ url: alreadyUploaded.url, type: alreadyUploaded.mediaType, order: media.length });
            continue;
          }
          if (isVideo) {
            setPhotoStatus(null);
            setUploadProgress(0);
          } else {
            // Optimise one photo at a time right before upload (≤ 15 MB in, ≤ 5 MB out).
            setPhotoStatus({ phase: "optimize", current: photoIndex, total: photoTotal });
            file = await preparePostImageForUpload(file);
            setPhotoStatus({ phase: "upload", current: photoIndex, total: photoTotal });
          }
          const { url, mediaType } = await uploadPostMedia(file, {
            onProgress: isVideo ? setUploadProgress : undefined,
          });
          rememberDraftUploadedMedia(item.file, { url, mediaType });
          if (isVideo) setUploadProgress(100);
          media.push({
            url,
            type: mediaType,
            order: media.length,
          });
        }
      }

      setPhotoStatus(null);
      await onSave?.({
        text: trimmed || "\u200B",
        location: (location ?? "").trim(),
        media,
      });
    } catch (err) {
      toast.error(
        getPostMediaErrorMessage(err, t) ||
          getRegularVideoErrorMessage(err, t) ||
          getApiErrorMessage(err) ||
          t('posts.toast.editMediaUploadFileFailed'),
        { description: t("posts.toast.draftKept") }
      );
    } finally {
      setUploadProgress(null);
      setPhotoStatus(null);
    }
  };

  const { displayText, stickerIds } = parseLunmeyoComposer(text);
  const photoStatusLabel = photoStatus
    ? t(
        photoStatus.phase === "optimize"
          ? "posts.create.optimizingPhoto"
          : "posts.create.uploadingPhoto",
        { current: photoStatus.current, total: photoStatus.total }
      )
    : null;

  return (
    <div
      className="editPostModalOverlay"
      role="presentation"
      onClick={() => !locked && onClose?.()}
    >
      <div
        className="editPostModal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-post-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="editPostModal__header">
          <h2 id="edit-post-title" className="editPostModal__title">
            {t('posts.edit.title')}
          </h2>
          <button
            type="button"
            className="editPostModal__close"
            aria-label={t('posts.edit.close')}
            disabled={locked}
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="editPostModal__inputShell">
          {displayAvatar ? (
            <img src={displayAvatar} alt="" className="editPostModal__avatar" />
          ) : null}
          <textarea
            ref={textareaRef}
            className="editPostModal__textarea"
            value={displayText}
            onChange={(e) => setText(replaceLunmeyoComposerDisplay(text, e.target.value))}
            placeholder={t('posts.edit.textPlaceholder')}
            rows={4}
          />
          <EmojiPickerButton
            inputRef={textareaRef}
            value={displayText}
            onChange={(next) => setText(replaceLunmeyoComposerDisplay(text, next))}
            onSelectLunmeyo={(item) => setText(addLunmeyoComposerSticker(text, item.id))}
            layout="post"
            className="editPostModal__emojiBtn"
            ariaLabel={t('posts.edit.addEmoji')}
          />
        </div>
        <LunmeyoDraftChips
          stickerIds={stickerIds}
          onRemove={(index) => setText(removeLunmeyoComposerSticker(text, index))}
        />
        <div className="editPostModal__charRow">
          <span
            className={`editPostModal__charCount${isPostFullTextTooLong(text) ? " is-over" : ""}`}
          >
            {formatPostCharCounter(countPostChars(text), POST_FULL_TEXT_MAX)}
          </span>
          {isPostFullTextTooLong(text) ? (
            <p className="editPostModal__charError" role="alert">
              {t("posts.validation.tooLong")}
            </p>
          ) : null}
        </div>

        <label className="editPostModal__locationLabel">
          {t('posts.edit.locationLabel')}
          <input
            type="text"
            className="editPostModal__locationInput"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder={t('posts.edit.locationPlaceholder')}
          />
        </label>

        {(existingMedia.length > 0 || newMediaFiles.length > 0) && (
          <div className="editPostModal__mediaGrid">
            {existingMedia.map((m) => (
              <div key={m.id} className="editPostModal__mediaItem">
                {m.type === "VIDEO" ? (
                  <video src={m.url} className="editPostModal__mediaPreview" controls />
                ) : (
                  <img src={m.url} alt="" className="editPostModal__mediaPreview" />
                )}
                <button
                  type="button"
                  className="editPostModal__mediaRemove"
                  aria-label={t('posts.edit.removeMedia')}
                  onClick={() => removeExisting(m.id)}
                >
                  ×
                </button>
              </div>
            ))}
            {newMediaFiles.map((m) => (
              <div key={m.id} className="editPostModal__mediaItem">
                {m.type === "video" ? (
                  <video src={m.previewUrl} className="editPostModal__mediaPreview" controls />
                ) : (
                  <img src={m.previewUrl} alt="" className="editPostModal__mediaPreview" />
                )}
                <button
                  type="button"
                  className="editPostModal__mediaRemove"
                  aria-label={t('posts.edit.removeFile')}
                  onClick={() => removeNew(m.id)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/*,video/mp4,video/quicktime,video/webm,video/x-m4v,.mp4,.mov,.m4v,video/*"
          multiple
          className="editPostModal__fileInput"
          onChange={onPickMedia}
        />

        {typeof uploadProgress === "number" && (
          <p className="editPostModal__progress" aria-live="polite">
            {t("posts.create.uploadingVideo", { percent: uploadProgress })}
          </p>
        )}
        {photoStatus && (
          <p className="editPostModal__progress" aria-live="polite">
            {photoStatusLabel}
          </p>
        )}

        <div className="editPostModal__footer">
          <button
            type="button"
            className="editPostModal__addMediaBtn"
            disabled={saving || mediaBusy}
            onClick={() => fileInputRef.current?.click()}
          >
            <img src={profileIcons.live} alt="" aria-hidden="true" />
            {t('posts.edit.addMedia')}
          </button>
          <button
            type="button"
            className="editPostModal__saveBtn"
            disabled={saving || mediaBusy || isPostFullTextTooLong(text)}
            onClick={handleSave}
          >
            {typeof uploadProgress === "number"
              ? t("posts.create.uploadingVideo", { percent: uploadProgress })
              : photoStatus
                ? photoStatusLabel
                : saving
                ? t('posts.edit.saving')
                : t('posts.edit.save')}
          </button>
        </div>
      </div>
    </div>
  );
}
