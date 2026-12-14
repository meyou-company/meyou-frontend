import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useChatAttachmentDelivery } from '../../hooks/useChatAttachmentDelivery';
import { useSteadyImageSrc, useSteadyMediaSrc } from '../../hooks/useSteadyMediaSrc';
import {
  cloudinaryAttachmentDisplayUrl,
  inferMediaKind,
  normalizeAttachment,
} from '../../utils/messageAttachmentMedia';
import ProtectedFileAttachment from './ProtectedFileAttachment';
import VoiceMessagePlayer from './VoiceMessagePlayer';

function resolveDisplayUrl(url, kind, useProtectedUrl) {
  if (!url) return url;
  if (useProtectedUrl) return url;
  return cloudinaryAttachmentDisplayUrl(url, kind);
}

export default function ChatAttachmentMedia({
  rawAtt,
  messageType,
  conversationId,
  isMine,
  protectedDeliveryEnabled,
  onOpenViewer,
}) {
  const { t } = useTranslation();
  const att = normalizeAttachment(rawAtt, messageType);
  // Private files say so themselves; the flag covers only Cloudinary attachments (SEC-009).
  const isPrivateFile = att.protectedDelivery === true;
  const isLocalPreview = String(att.url).startsWith('blob:');
  const kind = inferMediaKind({
    mimeType: att.mimeType,
    url: att.url,
    // Their type is exact: a PDF next to a photo must not become a picture because the message is an IMAGE.
    messageType: isPrivateFile || isLocalPreview ? undefined : messageType,
  });
  const rootRef = useRef(null);

  const canUseProtectedDelivery = Boolean(
    (isPrivateFile || protectedDeliveryEnabled) && conversationId && att.id,
  );
  const isPrivateDocument = isPrivateFile && kind === 'file';

  const delivery = useChatAttachmentDelivery({
    conversationId,
    attachmentId: att.id,
    legacyUrl: att.url,
    // A document asks for its link when the user opens it.
    enabled: canUseProtectedDelivery && !isPrivateDocument,
    lazy: true,
    keepFresh: kind !== 'image',
  });
  const steady = delivery.useProtectedUrl;
  const video = useSteadyMediaSrc({
    url: delivery.url,
    expiresAtMs: delivery.expiresAtMs,
    steady: steady && kind === 'video',
    onMediaError: delivery.onMediaError,
  });
  const image = useSteadyImageSrc({
    url: delivery.url,
    steady: steady && kind === 'image',
    onMediaError: delivery.onMediaError,
  });

  useEffect(() => {
    if (!rootRef.current) return undefined;
    return delivery.observe(rootRef.current);
  }, [delivery.observe, canUseProtectedDelivery]);

  const protectedUrl =
    (kind === 'image' && image.src) || (kind === 'video' && video.src) || delivery.url;
  const showUrl = delivery.useProtectedUrl
    ? protectedUrl
    : resolveDisplayUrl(att.url, kind, false);

  if (isPrivateDocument || (isPrivateFile && delivery.mediaFailed)) {
    if (!canUseProtectedDelivery) return null;
    return (
      <ProtectedFileAttachment att={att} conversationId={conversationId} isMine={isMine} />
    );
  }

  if (delivery.useProtectedUrl && delivery.loading && !showUrl) {
    return (
      <div
        ref={rootRef}
        className={`msgAttachments__placeholder${isMine ? ' is-mine' : ''}`}
        aria-hidden="true"
      />
    );
  }

  // A failed refresh does not hide what is already shown, unless the access itself is gone.
  if (
    delivery.useProtectedUrl &&
    delivery.error &&
    (!showUrl || delivery.error.nonRetryable || delivery.mediaBroken)
  ) {
    return (
      <div
        ref={rootRef}
        className={`msgAttachments__deliveryError${isMine ? ' is-mine' : ''}`}
      >
        <span className="msgAttachments__deliveryErrorText">
          {delivery.error.nonRetryable
            ? t('messenger.attachmentDeliveryDenied')
            : t('messenger.attachmentDeliveryUnavailable')}
        </span>
        {!delivery.error.nonRetryable && delivery.retry ? (
          <button
            type="button"
            className="msgAttachments__deliveryRetry"
            onClick={(e) => {
              e.stopPropagation();
              delivery.retry();
            }}
          >
            {t('messenger.attachmentDeliveryRetry')}
          </button>
        ) : null}
      </div>
    );
  }

  if (kind === 'image' && showUrl) {
    return (
      <div ref={rootRef}>
        <button
          type="button"
          className="msgAttachments__imageBtn"
          onClick={(e) =>
            onOpenViewer(e, {
              type: 'image',
              url: showUrl,
              fileName: att.fileName,
              onMediaError: delivery.onMediaError,
              ...(isPrivateFile ? { conversationId, attachmentId: att.id } : {}),
            })
          }
          aria-label={t('messenger.mediaViewer.openImage')}
        >
          <img
            className="msgAttachments__image"
            src={resolveDisplayUrl(showUrl, 'image', delivery.useProtectedUrl)}
            alt={att.fileName || t('messenger.attachmentPreview')}
            loading="lazy"
            draggable={false}
            {...image.imageProps}
          />
        </button>
      </div>
    );
  }

  if (kind === 'video' && showUrl) {
    return (
      <div ref={rootRef} className="msgAttachments__videoWrap">
        <video
          ref={video.elementRef}
          className="msgAttachments__video"
          src={showUrl}
          controls
          preload="metadata"
          onClick={(e) => e.stopPropagation()}
          {...video.mediaProps}
        />
        <button
          type="button"
          className="msgAttachments__expandBtn"
          onClick={(e) =>
            onOpenViewer(e, {
              type: 'video',
              url: showUrl,
              fileName: att.fileName,
              onMediaError: delivery.onMediaError,
              ...(isPrivateFile ? { conversationId, attachmentId: att.id } : {}),
            })
          }
          aria-label={t('messenger.mediaViewer.openVideo')}
        >
          ⛶
        </button>
      </div>
    );
  }

  if (kind === 'audio' && showUrl) {
    return (
      <div ref={rootRef}>
        <VoiceMessagePlayer
          src={showUrl}
          srcExpiresAtMs={delivery.expiresAtMs}
          isMine={isMine}
          attachment={att}
          mediaKey={isPrivateFile ? att.id : undefined}
          onMediaError={delivery.onMediaError}
        />
      </div>
    );
  }

  if (!showUrl) return null;

  return (
    <a
      ref={rootRef}
      className={`msgAttachments__file${isMine ? ' is-mine' : ''}`}
      href={showUrl}
      target="_blank"
      rel="noopener noreferrer"
      download={att.fileName || undefined}
      onClick={(e) => e.stopPropagation()}
    >
      <span className="msgAttachments__fileIcon" aria-hidden="true">
        📎
      </span>
      <span className="msgAttachments__fileName">
        {att.fileName || t('messenger.attachmentFile')}
      </span>
    </a>
  );
}