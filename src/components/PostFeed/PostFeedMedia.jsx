import { hasPostMedia, splitPostMedia } from "../../utils/postMedia";
import PostMediaGallery from "./PostMediaGallery";
import PostFeedVideo from "./PostFeedVideo";
import "./PostFeedMedia.scss";

/**
 * Медіа поста в стрічці — рендериться лише якщо є валідний URL.
 */
export default function PostFeedMedia({
  post,
  postId,
  onOpenLightbox,
  prioritizeMainImage = false,
  narrowMainTile = false,
  videoWrapperClassName = "postMedia",
  videoClassName = "postMediaImg",
}) {
  if (!hasPostMedia(post)) return null;

  const { images, videos } = splitPostMedia(post);
  if (images.length === 0 && videos.length === 0) return null;

  const id = postId ?? post?.id ?? "post";
  const prioritizeFirstVideo =
    prioritizeMainImage && images.length === 0 && videos.length > 0;

  return (
    <>
      {images.length > 0 && (
        <PostMediaGallery
          mediaItems={images}
          onOpenLightbox={onOpenLightbox}
          prioritizeMainImage={prioritizeMainImage}
          narrowMainTile={narrowMainTile}
        />
      )}
      {videos.map((mediaItem, videoIndex) => (
        <PostFeedVideo
          key={`${id}-${mediaItem.order}-${mediaItem.url}`}
          url={mediaItem.url}
          thumbnailUrl={mediaItem.thumbnailUrl}
          prioritize={prioritizeFirstVideo && videoIndex === 0}
          wrapperClassName={videoWrapperClassName}
          videoClassName={videoClassName}
        />
      ))}
    </>
  );
}