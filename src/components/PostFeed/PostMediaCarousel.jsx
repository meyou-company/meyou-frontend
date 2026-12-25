import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCloudinaryImageSrc } from "../../hooks/useCloudinaryImageSrc";
import { CLOUDINARY_DISPLAY_PROFILE } from "../../utils/cloudinaryDisplayProfiles";
import {
  CLOUDINARY_FEED_MAIN_SIZES,
  CLOUDINARY_FEED_TILE_SIZES,
} from "../../utils/cloudinaryDisplayUrl";
import {
  resolveFeedLcpPrimarySrcWidth,
  resolveFeedLcpSrcWidths,
  resolveFeedMainImageSizes,
} from "../../utils/feedLcpImage";
import PostFeedVideo from "./PostFeedVideo";
import "./PostMediaCarousel.scss";

function CarouselImage({
  url,
  prioritize,
  imageCount,
  narrowMainTile,
}) {
  const lcpWidths = resolveFeedLcpSrcWidths({ isLcpTile: prioritize, imageCount });
  const srcSetWidths = lcpWidths ?? [360, 480, 640, 840];
  const customMainSizes = resolveFeedMainImageSizes({ imageCount, narrowMainTile });
  const sizes = customMainSizes || CLOUDINARY_FEED_MAIN_SIZES;
  const primarySrcWidth = resolveFeedLcpPrimarySrcWidth({
    isLcpTile: prioritize,
    imageCount,
    narrowMainTile,
  });
  const { src, srcSet, onError } = useCloudinaryImageSrc(
    url,
    CLOUDINARY_DISPLAY_PROFILE.FEED_MAIN,
    { srcSetWidths, sizes, ...(primarySrcWidth ? { primarySrcWidth } : {}) },
  );

  return (
    <img
      src={src}
      srcSet={srcSet}
      sizes={srcSet ? sizes : undefined}
      alt=""
      className="postMediaCarousel__img"
      loading={prioritize ? undefined : "lazy"}
      fetchPriority={prioritize ? "high" : undefined}
      decoding={prioritize ? undefined : "async"}
      onError={onError}
    />
  );
}

/**
 * Mobile-only horizontal carousel for multi-media posts (images + video).
 */
export default function PostMediaCarousel({
  items = [],
  postId = "post",
  onOpenLightbox,
  prioritizeMainImage = false,
  narrowMainTile = false,
}) {
  const { t } = useTranslation();
  const trackRef = useRef(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const imageUrls = items
    .filter((m) => m.type !== "VIDEO")
    .map((m) => m.url);

  const openImageAt = useCallback(
    (url) => {
      const idx = imageUrls.indexOf(url);
      if (idx >= 0) onOpenLightbox?.(imageUrls, idx);
    },
    [imageUrls, onOpenLightbox],
  );

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return undefined;
    const onScroll = () => {
      const w = el.clientWidth;
      if (w <= 0) return;
      const index = Math.round(el.scrollLeft / w);
      setActiveIndex(Math.max(0, Math.min(items.length - 1, index)));
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [items.length]);

  const total = items.length;

  return (
    <div className="postMediaCarousel" style={{ "--pmc-aspect": "1" }}>
      <div className="postMediaCarousel__counter" aria-live="polite">
        {activeIndex + 1}/{total}
      </div>
      <div className="postMediaCarousel__track" ref={trackRef}>
        {items.map((item, index) => {
          const isVideo = item.type === "VIDEO";
          const key = `${postId}-${item.order ?? index}-${item.url}`;
          const isActive = index === activeIndex;
          if (isVideo) {
            return (
              <div key={key} className="postMediaCarousel__slide" data-index={index}>
                <PostFeedVideo
                  url={item.url}
                  thumbnailUrl={item.thumbnailUrl}
                  prioritize={prioritizeMainImage && index === 0}
                  wrapperClassName="postMediaCarousel__video"
                  videoClassName="postMediaCarousel__videoEl"
                  paused={!isActive}
                />
              </div>
            );
          }
          return (
            <button
              key={key}
              type="button"
              className="postMediaCarousel__slide postMediaCarousel__slide--image"
              onClick={() => openImageAt(item.url)}
              aria-label={`${t("messenger.mediaViewer.openImage")} ${index + 1}/${total}`}
            >
              <CarouselImage
                url={item.url}
                prioritize={prioritizeMainImage && index === 0}
                imageCount={imageUrls.length}
                narrowMainTile={narrowMainTile}
              />
            </button>
          );
        })}
      </div>
      <div className="postMediaCarousel__dots" aria-hidden="true">
        {items.map((_, index) => (
          <span
            key={`dot-${index}`}
            className={`postMediaCarousel__dot${index === activeIndex ? " is-active" : ""}`}
            aria-hidden="true"
          />
        ))}
      </div>
    </div>
  );
}