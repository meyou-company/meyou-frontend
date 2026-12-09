import { useTranslation } from "react-i18next";
import { useEffect, useRef, useState } from 'react';
import profileIcons from '../../constants/profileIcons';
import { useVideoViewRegistration } from '../../hooks/useVideoViewRegistration';
import { resolveVideoCardThumbnail } from '../../utils/videoThumbnail';
import { useMediaSoundElement } from '../../music/useMediaSoundElement';
import './VideoPlayerModal.scss';

export default function VideoPlayerModal({
  video,
  isOpen,
  onClose,
  onNext,
  onPrev,
  hasNext = false,
  hasPrev = false,
  isAuthorFollowed = false,
  onFollowAuthor,
  onOpenAuthor,
  isAuthed,
  currentUserId,
  onViewRecorded,
  onToggleLike,
  onToggleSave,
  likeLoadingId,
  saveLoadingId,
  canDelete = false,
  onDeleteRequest,
}) {
  const { t } = useTranslation();
  const videoRef = useRef(null);
  const mediaSoundRef = useMediaSoundElement({
    kind: 'video',
    active: Boolean(isOpen && video?.videoUrl),
  });
  const [posterUrl, setPosterUrl] = useState(undefined);
  // Display-only: lets the tablet/desktop layout size the player to the video's own ratio.
  const [videoRatio, setVideoRatio] = useState(null);
  const [isMobileVideo, setIsMobileVideo] = useState(
    () => window.matchMedia('(max-width: 550px)').matches
  );
  const touchStart = useRef(null);
  const authorId = video?.raw?.author?.id ?? video?.authorId ?? null;
  const canFollowAuthor = Boolean(
    onFollowAuthor && !isAuthorFollowed && String(video?.authorId) !== String(currentUserId)
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 550px)');

    const handleChange = (e) => {
      setIsMobileVideo(e.matches);
      touchStart.current = null;
    };

    mediaQuery.addEventListener('change', handleChange);

    return () => {
      mediaQuery.removeEventListener('change', handleChange);
    };
  }, []);

  const handleTouchStart = (e) => {
    if (!isMobileVideo) return;
    const touch = e.touches?.[0];

    if (!touch) return;

    touchStart.current = {
      x: touch.clientX,
      y: touch.clientY,
    };
  };

  const handleTouchEnd = (e) => {
    if (!isMobileVideo) {
      touchStart.current = null;
      return;
    }
    const start = touchStart.current;
    const touch = e.changedTouches?.[0];

    touchStart.current = null;

    if (!start || !touch) return;

    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;

    const isVerticalSwipe = Math.abs(deltaY) >= 48 && Math.abs(deltaY) > Math.abs(deltaX);

    if (!isVerticalSwipe) return;

    if (deltaY < 0) {
      if (hasNext) {
        onNext?.();
      }
    } else if (hasPrev) {
      onPrev?.();
    }
  };

  useVideoViewRegistration({
    videoRef,
    videoId: video?.id,
    authorId,
    currentUserId,
    isAuthed,
    isActive: isOpen,
    onViewRecorded,
  });

  useEffect(() => {
    setVideoRatio(null);
  }, [video?.id, video?.videoUrl]);

  useEffect(() => {
    if (!isOpen || !video) {
      setPosterUrl(undefined);
      return undefined;
    }

    let cancelled = false;

    resolveVideoCardThumbnail(video.thumbnailUrl, video.videoUrl).then((url) => {
      if (!cancelled) setPosterUrl(url);
    });

    return () => {
      cancelled = true;
    };
  }, [isOpen, video?.id, video?.thumbnailUrl, video?.videoUrl]);

  useEffect(() => {
    if (!isOpen || !video?.videoUrl) return undefined;

    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onEscape = (e) => {
      if (e.key === 'Escape') onClose?.();
    };

    window.addEventListener('keydown', onEscape);

    const playTimer = window.setTimeout(() => {
      videoRef.current?.play()?.catch(() => {});
    }, 0);

    return () => {
      window.removeEventListener('keydown', onEscape);
      document.body.style.overflow = previousBodyOverflow;
      window.clearTimeout(playTimer);
      videoRef.current?.pause();
    };
  }, [isOpen, video?.id, video?.videoUrl, onClose]);

  if (!isOpen || !video?.videoUrl) return null;

  return (
    <div
      className="videoPlayerModal"
      role="dialog"
      aria-modal="true"
      aria-label={video.title || t("videoUi.title")}
    >
      <div className="videoPlayerModal__backdrop" onClick={onClose} />

      <div
        className="videoPlayerModal__panel"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div className="videoPlayerModal__head">
          <div className="videoPlayerModal__meta">
            <h2 className="videoPlayerModal__title" dir="auto">{video.title || video.name || t("videoUi.title")}</h2>
            {video.name && video.title && (
              <div className="videoPlayerModal__authorRow">
                <p className="videoPlayerModal__author" dir="auto">{video.name}</p>
                {canFollowAuthor && (
                  <button
                    type="button"
                    className="videoPlayerModal__follow--text"
                    onClick={(e) => onFollowAuthor?.(e, video)}
                    aria-label={t("videoUi.followAuthor")}
                  >
                    {t("videoUi.follow")}
                  </button>
                )}
              </div>
            )}
            {video.location && <p className="videoPlayerModal__location" dir="auto">{video.location}</p>}
          </div>
          <div className="videoPlayerModal__actions">
            {canDelete && (
              <button
                type="button"
                className="videoPlayerModal__delete"
                onClick={onDeleteRequest}
                aria-label={t("videoUi.delete")}
              >
                {t("videoUi.deleteAction")}
              </button>
            )}

            <button
              type="button"
              className="videoPlayerModal__close"
              onClick={onClose}
              aria-label={t("common.close")}
            >
              <img src={profileIcons.close} alt="" />
            </button>
          </div>
        </div>
        <button
          type="button"
          className="videoPlayerModal__back"
          onClick={onClose}
          aria-label={t("videoUi.backToVideo")}
        >
          <img
            className="videoPlayerModal__back-icon"
            alt={t("common.back")}
            src="/icon-black/arrow-left.svg"
          ></img>
        </button>
        <video
          ref={(node) => {
            videoRef.current = node;
            mediaSoundRef(node);
          }}
          className="videoPlayerModal__player"
          style={videoRatio ? { '--video-ratio': videoRatio } : undefined}
          data-fit={videoRatio && 1 / videoRatio < 1.5 ? 'contain' : 'cover'}
          onLoadedMetadata={(e) => {
            const { videoWidth, videoHeight } = e.currentTarget;
            if (videoWidth > 0 && videoHeight > 0) setVideoRatio(videoWidth / videoHeight);
          }}
          src={video.videoUrl}
          poster={posterUrl}
          controls
          playsInline
          autoPlay
        />
        <div className="videoPlayerModal__mobileInfo">
          <div className="videoPlayerModal__mobileAuthorRow">
            {video.name && <p className="videoPlayerModal__mobileAuthor" dir="auto">{video.name}</p>}
            {canFollowAuthor && (
              <button
                type="button"
                className="videoPlayerModal__follow--text"
                onClick={(e) => onFollowAuthor?.(e, video)}
                aria-label={t("videoUi.followAuthor")}
              >
                {t("videoUi.follow")}
              </button>
            )}
          </div>
          {video.title && <h2 className="videoPlayerModal__mobileTitle" dir="auto">{video.title}</h2>}

          {/* {video.location && <p className="videoPlayerModal__mobileLocation">{video.location}</p>} */}
        </div>

        <div className="videoPlayerModal__rail">
          <div className="videoPlayerModal__railAuthor">
            <button
              type="button"
              className="videoPlayerModal__authorAvatar"
              onClick={() => onOpenAuthor?.(video.authorUsername)}
              aria-label={t("videoUi.openAuthor")}
              disabled={!onOpenAuthor || !video.authorUsername}
            >
              {video.avatarUrl ? (
                <img src={video.avatarUrl} alt="" />
              ) : (
                <span>{video.name?.charAt(0) || '?'}</span>
              )}
            </button>

            {canFollowAuthor && (
              <button
                type="button"
                className="videoPlayerModal__followPlus"
                onClick={(e) => onFollowAuthor?.(e, video)}
                aria-label={t("videoUi.followAuthor")}
              >
                <span aria-hidden="true">+</span>
              </button>
            )}
          </div>

          {onToggleLike && (
            <button
              type="button"
              className={`videoPlayerModal__action ${video.isLikedByMe ? 'active' : ''}`}
              onClick={(e) => onToggleLike(e, video)}
              disabled={likeLoadingId === video.id}
              aria-label={video.isLikedByMe ? t("videoUi.unlike") : t("videoUi.like")}
              aria-pressed={Boolean(video.isLikedByMe)}
            >
              <span className="videoPlayerModal__actionDisc">
                <img src={profileIcons.heartVideo} alt="" />
              </span>
              <span className="videoPlayerModal__actionCount">{video.likes ?? 0}</span>
            </button>
          )}

          {onToggleSave && (
            <button
              type="button"
              className={`videoPlayerModal__action ${video.isSavedByMe ? 'active' : ''}`}
              onClick={(e) => onToggleSave(e, video)}
              disabled={saveLoadingId === video.id}
              aria-label={video.isSavedByMe ? t("videoUi.unsave") : t("videoUi.save")}
              aria-pressed={Boolean(video.isSavedByMe)}
            >
              <span className="videoPlayerModal__actionDisc">
                <img src={profileIcons.savedPost} alt="" />
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
