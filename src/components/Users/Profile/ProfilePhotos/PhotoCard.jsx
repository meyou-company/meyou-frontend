import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuEllipsisVertical, LuImageOff } from "react-icons/lu";
import { cloudinarySquareUrl } from "../../../../utils/cloudinaryDisplayUrl";

const LONG_PRESS_MS = 450;
/** Few fixed sizes: the same photo is not cut again for every window width. */
const THUMB_SIZES = [240, 360, 480, 720, 960];

const thumbSize = (side) => {
  const pixels = side * Math.min(window.devicePixelRatio || 1, 3);
  return THUMB_SIZES.find((size) => size >= pixels) ?? THUMB_SIZES.at(-1);
};

function PhotoThumb({ url, side }) {
  const sources = [cloudinarySquareUrl(url, thumbSize(side)), url];
  const [failures, setFailures] = useState(0);
  const [loaded, setLoaded] = useState(false);
  if (failures >= sources.length) return <LuImageOff className="photoCard__broken" aria-hidden="true" />;
  return (
    <img
      src={sources[failures]}
      alt=""
      className={`photoCard__image${loaded ? " is-loaded" : ""}`}
      loading="lazy"
      decoding="async"
      draggable={false}
      onLoad={() => setLoaded(true)}
      onError={() => setFailures((n) => n + 1)}
    />
  );
}

/** Square photo: tap opens it; «⋮», or a long press on a touch screen, opens what may be done with it. */
export default function PhotoCard({ photo, index, side, vip, big, menuOpen, onOpen, onMenu }) {
  const { t } = useTranslation();
  const menuRef = useRef(null);
  const press = useRef(null);
  const longPressed = useRef(false);
  const cancelPress = () => clearTimeout(press.current);
  useEffect(() => () => clearTimeout(press.current), []);

  return (
    <article className={`photoCard${big ? " photoCard--big" : ""}`}>
      <button
        type="button"
        className="photoCard__open"
        onPointerDown={(event) => {
          longPressed.current = false;
          if (event.pointerType !== "touch" || !onMenu) return;
          press.current = setTimeout(() => {
            longPressed.current = true;
            onMenu(photo, menuRef.current);
          }, LONG_PRESS_MS);
        }}
        onPointerUp={cancelPress}
        onPointerCancel={cancelPress}
        onPointerLeave={cancelPress}
        onContextMenu={(event) => {
          if (longPressed.current) event.preventDefault();
        }}
        onClick={() => {
          if (!longPressed.current) onOpen(index);
          longPressed.current = false;
        }}
        aria-label={t("profile.viewPhotoFull")}
      >
        <PhotoThumb key={photo.url} url={photo.url} side={side} />
      </button>
      {vip ? <span className="photoCard__vip">{t("uiText.vip")}</span> : null}
      {onMenu ? (
        <button
          ref={menuRef}
          type="button"
          className="photoCard__menu"
          onClick={() => onMenu(photo, menuRef.current)}
          aria-label={t("profile.photos.actions")}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
        >
          <LuEllipsisVertical aria-hidden="true" />
        </button>
      ) : null}
    </article>
  );
}
