import { useEffect, useState } from "react";
import { getPostMediaItems, hasPostMedia } from "../../utils/postMedia";
import PostMediaCarousel from "./PostMediaCarousel";
import PostMediaGallery from "./PostMediaGallery";
import PostFeedVideo from "./PostFeedVideo";
import "./PostFeedMedia.scss";

const MOBILE_CAROUSEL_MQ = 768;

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
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.innerWidth < MOBILE_CAROUSEL_MQ;
  });

  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${MOBILE_CAROUSEL_MQ - 0.02}px)`);
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  if (!hasPostMedia(post)) return null;

  const allItems = getPostMediaItems(post);
  if (!allItems.length) return null;

  const id = postId ?? post?.id ?? "post";
  const images = allItems.filter((m) => m.type !== "VIDEO");
  const videos = allItems.filter((m) => m.type === "VIDEO");

  if (isMobile && allItems.length >= 2) {
    return (
      <PostMediaCarousel
        items={allItems}
        postId={id}
        onOpenLightbox={onOpenLightbox}
        prioritizeMainImage={prioritizeMainImage}
        narrowMainTile={narrowMainTile}
      />
    );
  }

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