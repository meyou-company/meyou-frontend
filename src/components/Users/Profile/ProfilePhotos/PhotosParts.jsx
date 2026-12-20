import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { LuEllipsisVertical, LuPlus } from "react-icons/lu";
import PhotoCard from "./PhotoCard";

/** Side of the profile photo. */
const AVATAR = 96;

/** Top card: the current profile photo and, on my own page, «Add photos». */
export function PhotosHero({ avatar, name, isOwner, menuOpen, onOpen, onMenu, onAdd }) {
  const { t } = useTranslation();
  const menuRef = useRef(null);
  if (!avatar && !isOwner) return null;
  return (
    <section className="photosHero">
      {avatar ? (
        <div className="photosHero__ring">
          <PhotoCard photo={avatar} index={0} side={AVATAR} onOpen={onOpen} />
        </div>
      ) : null}
      <div className="photosHero__texts">
        {avatar ? (
          <p className="photosHero__title">{isOwner ? t("profile.photos.profilePhoto") : name}</p>
        ) : null}
        <p className="photosHero__hint">
          {isOwner ? t("profile.photos.addHint") : t("profile.photos.profilePhoto")}
        </p>
      </div>
      {avatar ? (
        <button
          ref={menuRef}
          type="button"
          className="photosHero__menu"
          onClick={() => onMenu(avatar, menuRef.current)}
          aria-label={t("profile.photos.actions")}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
        >
          <LuEllipsisVertical aria-hidden="true" />
        </button>
      ) : null}
      {isOwner ? (
        <button type="button" className="photosButton photosHero__add" onClick={onAdd}>
          <LuPlus aria-hidden="true" />
          {t("profile.photos.add")}
        </button>
      ) : null}
    </section>
  );
}

/** First load: the gallery's own shape, softly pulsing. */
export function PhotosSkeleton({ columns }) {
  const { t } = useTranslation();
  const row = (big) => (
    <div className="photosRow" key={String(big)}>
      {Array.from({ length: big ? 1 + (columns - 2) * 2 : columns * 2 }, (_, i) => (
        <span key={i} className={`photosSkeleton__tile${big && !i ? " photoCard--big" : ""}`} />
      ))}
    </div>
  );
  return (
    <div className="photosSkeleton" role="status">
      <span className="photosSkeleton__text">{t("common.loading")}</span>
      <span className="photosSkeleton__line" />
      {row(true)}
      {row(false)}
    </div>
  );
}

/** Empty gallery or a failed load. */
export function PhotosState({ icon, text, alert = false, onRetry }) {
  const { t } = useTranslation();
  return (
    <div className="photosState" role={alert ? "alert" : "status"}>
      <span className="photosState__icon" aria-hidden="true">
        {icon}
      </span>
      <p className="photosState__text">{text}</p>
      {onRetry ? (
        <button type="button" className="photosButton photosButton--outline" onClick={onRetry}>
          {t("common.retry")}
        </button>
      ) : null}
    </div>
  );
}
