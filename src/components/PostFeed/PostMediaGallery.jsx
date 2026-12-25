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
import "./PostMediaGallery.scss";
import { useTranslation } from "react-i18next";

function normalizeImages(mediaItems = []) {
  return (Array.isArray(mediaItems) ? mediaItems : [])
    .filter((m) => m?.type !== "VIDEO" && typeof m?.url === "string" && m.url)
    .map((m) => m.url);
}

function GalleryImage({
  url,
  className,
  profile,
  prioritizeTile,
  tileIndex,
  imageCount,
  narrowMainTile,
}) {
  const isMainTile = tileIndex === 0;
  const isLcpTile = isMainTile && prioritizeTile;
  const lcpWidths = resolveFeedLcpSrcWidths({ isLcpTile, imageCount });
  const srcSetWidths =
    lcpWidths ??
    (isMainTile ? [360, 480, 640, 840] : [280, 360, 480]);
  const customMainSizes = resolveFeedMainImageSizes({ imageCount, narrowMainTile });
  const sizes = isMainTile
    ? customMainSizes || CLOUDINARY_FEED_MAIN_SIZES
    : CLOUDINARY_FEED_TILE_SIZES;
  const primarySrcWidth = resolveFeedLcpPrimarySrcWidth({
    isLcpTile,
    imageCount,
    narrowMainTile,
  });
  const { src, srcSet, onError } = useCloudinaryImageSrc(url, profile, {
    srcSetWidths,
    sizes,
    ...(primarySrcWidth ? { primarySrcWidth } : {}),
  });
  const loading = isLcpTile ? undefined : "lazy";
  const fetchPriority = isLcpTile ? "high" : undefined;
  const decoding = isLcpTile ? undefined : "async";

  return (
    <img
      src={src}
      srcSet={srcSet}
      sizes={srcSet ? sizes : undefined}
      alt=""
      className={className}
      loading={loading}
      fetchPriority={fetchPriority}
      decoding={decoding}
      onError={onError}
    />
  );
}

export default function PostMediaGallery({
  mediaItems = [],
  onOpenLightbox,
  prioritizeMainImage = false,
  narrowMainTile = false,
}) {
  const { t } = useTranslation();
  const images = normalizeImages(mediaItems);
  if (!images.length) return null;

  const total = images.length;
  const photoLabel = (index) =>
    `${t("messenger.mediaViewer.openImage")}${total > 1 ? ` ${index + 1}/${total}` : ""}`;
  const openAt = (index) => {
    if (typeof onOpenLightbox === "function") onOpenLightbox(images, index);
  };

  const mainProfile = prioritizeMainImage
    ? CLOUDINARY_DISPLAY_PROFILE.FEED_MAIN
    : CLOUDINARY_DISPLAY_PROFILE.FEED;
  const sideProfile = CLOUDINARY_DISPLAY_PROFILE.FEED;

  const renderImg = (url, idx, tileIndex) => (
    <GalleryImage
      key={`${url}-${idx}`}
      url={url}
      className="pmg__img"
      profile={tileIndex === 0 ? mainProfile : sideProfile}
      prioritizeTile={prioritizeMainImage && tileIndex === 0}
      tileIndex={tileIndex}
      imageCount={total}
      narrowMainTile={narrowMainTile}
    />
  );

  if (total === 1) {
    return (
      <div className="pmg pmg--single">
        <button type="button" className="pmg__tile pmg__tile--single" aria-label={photoLabel(0)} onClick={() => openAt(0)}>
          {renderImg(images[0], 0, 0)}
        </button>
      </div>
    );
  }

  if (total === 2) {
    return (
      <div className="pmg pmg--two">
        {images.slice(0, 2).map((url, idx) => (
          <button key={`${url}-${idx}`} type="button" className="pmg__tile" aria-label={photoLabel(idx)} onClick={() => openAt(idx)}>
            {renderImg(url, idx, idx)}
          </button>
        ))}
      </div>
    );
  }

  if (total === 3) {
    return (
      <div className="pmg pmg--three">
        <button type="button" className="pmg__tile pmg__tile--main" aria-label={photoLabel(0)} onClick={() => openAt(0)}>
          {renderImg(images[0], 0, 0)}
        </button>
        <div className="pmg__side pmg__side--two">
          {images.slice(1, 3).map((url, idx) => (
            <button key={`${url}-${idx}`} type="button" className="pmg__tile" aria-label={photoLabel(idx + 1)} onClick={() => openAt(idx + 1)}>
              {renderImg(url, idx, idx + 1)}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (total === 4) {
    const mobileHidden = 1;
    return (
      <div className="pmg pmg--four">
        <button type="button" className="pmg__tile pmg__tile--main" aria-label={photoLabel(0)} onClick={() => openAt(0)}>
          {renderImg(images[0], 0, 0)}
        </button>
        <div className="pmg__side pmg__side--three">
          {images.slice(1, 4).map((url, idx) => (
            <button key={`${url}-${idx}`} type="button" className="pmg__tile" aria-label={photoLabel(idx + 1)} onClick={() => openAt(idx + 1)}>
              {renderImg(url, idx, idx + 1)}
              {idx === 1 && mobileHidden > 0 && (
                <span className="pmg__overlay pmg__overlay--mobile">+{mobileHidden}</span>
              )}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (total === 5) {
  return (
    <div className="pmg pmg--five">
      <button type="button" className="pmg__tile pmg__tile--main" aria-label={photoLabel(0)} onClick={() => openAt(0)}>
        {renderImg(images[0], 0, 0)}
      </button>
      <div className="pmg__side pmg__side--grid4">
        {images.slice(1, 5).map((url, idx) => (
          <button key={`${url}-${idx}`} type="button" className="pmg__tile" aria-label={photoLabel(idx + 1)} onClick={() => openAt(idx + 1)}>
            {renderImg(url, idx, idx + 1)}
          </button>
        ))}
      </div>
    </div>
  );
}

  const hiddenDesktop = Math.max(0, total - 5);
  const hiddenMobile = Math.max(0, total - 5);

  const visible = images.slice(1, 5);

  return (
    <div className="pmg pmg--fivePlus">
      <button type="button" className="pmg__tile pmg__tile--main" aria-label={photoLabel(0)} onClick={() => openAt(0)}>
        {renderImg(images[0], 0, 0)}
      </button>
      <div className="pmg__side pmg__side--grid4">
         {visible.map((url, idx) => (
          <button key={`${url}-${idx}`} type="button" className="pmg__tile" aria-label={photoLabel(idx + 1)} onClick={() => openAt(idx + 1)}>
            {renderImg(url, idx, idx + 1)}
            {idx === visible.length - 1 && hiddenDesktop > 0 && (
              <span className="pmg__overlay pmg__overlay--desktop">+{hiddenDesktop}</span>
            )}
            {idx === 1 && hiddenMobile > 0 && (
              <span className="pmg__overlay pmg__overlay--mobile">+{hiddenMobile}</span>
            )}
          </button>
     ))}
      </div>
    </div>
  );
}