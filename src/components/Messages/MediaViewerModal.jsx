import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useChatAttachmentDelivery } from '../../hooks/useChatAttachmentDelivery';
import { useSteadyImageSrc, useSteadyMediaSrc } from '../../hooks/useSteadyMediaSrc';
import './MediaViewerModal.scss';

function ViewerMedia({ media }) {
  const { t } = useTranslation();
  const isVideo = media.type === 'video';
  const isPrivate = Boolean(media.conversationId && media.attachmentId);
  const delivery = useChatAttachmentDelivery({
    conversationId: media.conversationId,
    attachmentId: media.attachmentId,
    legacyUrl: media.url,
    enabled: isPrivate,
    lazy: false,
    keepFresh: isVideo,
  });
  const onMediaError = isPrivate ? delivery.onMediaError : media.onMediaError;
  const video = useSteadyMediaSrc({
    url: delivery.url,
    expiresAtMs: delivery.expiresAtMs,
    steady: isPrivate && isVideo,
    onMediaError,
  });
  const image = useSteadyImageSrc({
    url: delivery.url,
    steady: isPrivate && !isVideo,
    onMediaError,
  });

  if (isVideo) {
    return (
      <video
        ref={video.elementRef}
        className="msgMediaViewer__video"
        src={video.src || undefined}
        controls
        autoPlay
        playsInline
        {...video.mediaProps}
      />
    );
  }
  return (
    <img
      className="msgMediaViewer__image"
      src={image.src || undefined}
      alt={media.fileName || t('messenger.attachmentPreview')}
      draggable={false}
      {...image.imageProps}
    />
  );
}

export default function MediaViewerModal({ isOpen, media, onClose }) {
  const { t } = useTranslation();

  useEffect(() => {
    if (!isOpen) return undefined;

    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen || !media?.url) return null;

  return (
    <div
      className="msgMediaViewer"
      role="dialog"
      aria-modal="true"
      aria-label={t('messenger.mediaViewer.title')}
      onClick={onClose}
    >
      <button
        type="button"
        className="msgMediaViewer__close"
        onClick={onClose}
        aria-label={t('messenger.mediaViewer.close')}
      >
        ×
      </button>

      <div
        className="msgMediaViewer__content"
        onClick={(e) => e.stopPropagation()}
      >
        <ViewerMedia media={media} />
      </div>
    </div>
  );
}
