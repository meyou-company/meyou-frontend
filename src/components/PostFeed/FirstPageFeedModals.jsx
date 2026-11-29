import ImageLightbox from './ImageLightbox';
import SharePostModal from './SharePostModal';
import EditPostModal from './EditPostModal';

/**
 * Post interaction modals for the first-page feed (single lazy chunk).
 */
export default function FirstPageFeedModals({
  lightboxProps,
  shareProps,
  editProps,
}) {
  return (
    <>
      {lightboxProps ? <ImageLightbox {...lightboxProps} /> : null}
      {shareProps ? <SharePostModal {...shareProps} /> : null}
      {editProps ? <EditPostModal {...editProps} /> : null}
    </>
  );
}