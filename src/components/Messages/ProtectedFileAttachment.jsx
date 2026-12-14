import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { openChatAttachmentFile } from '../../utils/chatAttachmentFile';

/** Private document (or media this browser cannot play): the link is requested only when it is opened. */
export default function ProtectedFileAttachment({ att, conversationId, isMine }) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);

  const handleClick = async (e) => {
    e.stopPropagation();
    if (loading) return;
    setLoading(true);
    try {
      await openChatAttachmentFile({ conversationId, attachment: att });
    } catch (err) {
      toast.error(
        t(
          err?.accessDenied
            ? 'messenger.attachmentDeliveryDenied'
            : 'messenger.attachmentDownloadFailed',
        ),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      className={`msgAttachments__file msgAttachments__file--button${isMine ? ' is-mine' : ''}`}
      onClick={handleClick}
      // The bubble takes Enter and Space for its own menu.
      onKeyDown={(e) => e.stopPropagation()}
      aria-busy={loading}
    >
      <span className="msgAttachments__fileIcon" aria-hidden="true">
        📎
      </span>
      <span className="msgAttachments__fileName">
        {att.fileName || t('messenger.attachmentFile')}
      </span>
    </button>
  );
}
