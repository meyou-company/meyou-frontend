import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { LuRotateCw } from "react-icons/lu";
import Cropper from "react-easy-crop";
import { getLocaleDirection } from "../../../../i18n/config";
import { loadImage } from "../../../../utils/cropImageToFile";
import { useDialogKeys } from "./useDialogKeys";

const ASPECTS = { original: null, square: 1, portrait: 4 / 5, landscape: 16 / 9 };
const MAX_ZOOM = 6;
/** The rotated copy is only shown while cropping; the result is cut from the original. */
const PREVIEW_EDGE = 2048;
/** Canvas limit of iPhones; uploaded photos are not larger than this either. */
const RESULT_EDGE = 4096;

const sizeOf = (image, rotation) =>
  rotation % 180
    ? { width: image.naturalHeight, height: image.naturalWidth }
    : { width: image.naturalWidth, height: image.naturalHeight };

const toBlob = (canvas, quality) =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Failed to encode photo"))),
      "image/jpeg",
      quality,
    );
  });

/** Draws `area` (pixels of the rotated photo) into a canvas, scaled by `scale`. */
function drawRotated(image, rotation, area, scale = 1) {
  const full = sizeOf(image, rotation);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(area.width * scale));
  canvas.height = Math.max(1, Math.round(area.height * scale));
  const ctx = canvas.getContext("2d");
  // JPEG has no transparency: without this a transparent PNG would turn black.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.translate(full.width / 2 - area.x, full.height / 2 - area.y);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
  return canvas;
}

/** Photo of a post under a fixed frame: move, zoom, choose the proportions, rotate by 90°. */
export default function PhotoCropModal({ src, busy, onClose, onConfirm, onError }) {
  const { t, i18n } = useTranslation();
  const rootRef = useRef(null);
  const [image, setImage] = useState(null);
  const [rotation, setRotation] = useState(0);
  const [preview, setPreview] = useState(null);
  const [aspect, setAspect] = useState("original");
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState(null);
  const failed = useRef(onError);
  useEffect(() => {
    failed.current = onError;
  });

  useDialogKeys(rootRef, { onClose: () => !busy && onClose() });

  useEffect(() => {
    let live = true;
    loadImage(src).then(
      (loaded) => live && setImage(loaded),
      () => live && failed.current(),
    );
    return () => {
      live = false;
    };
  }, [src]);

  useEffect(() => {
    if (!image) return undefined;
    let live = true;
    let url = null;
    const full = sizeOf(image, rotation);
    const scale = Math.min(1, PREVIEW_EDGE / Math.max(full.width, full.height));
    toBlob(drawRotated(image, rotation, { x: 0, y: 0, ...full }, scale), 0.9).then(
      (blob) => {
        if (!live) return;
        url = URL.createObjectURL(blob);
        setPreview({ url, ratio: full.width / full.height });
      },
      () => live && failed.current(),
    );
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [image, rotation]);

  const restart = () => {
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setArea(null);
  };
  const ready = Boolean(preview && area) && !busy;

  const confirm = async () => {
    const full = sizeOf(image, rotation);
    const pixels = {
      x: (area.x / 100) * full.width,
      y: (area.y / 100) * full.height,
      width: (area.width / 100) * full.width,
      height: (area.height / 100) * full.height,
    };
    try {
      const scale = Math.min(1, RESULT_EDGE / Math.max(pixels.width, pixels.height));
      const blob = await toBlob(drawRotated(image, rotation, pixels, scale), 0.92);
      onConfirm(new File([blob], "photo.jpg", { type: "image/jpeg" }));
    } catch {
      onError();
    }
  };

  return createPortal(
    <div
      ref={rootRef}
      className="photoCrop"
      dir={getLocaleDirection(i18n.language)}
      role="dialog"
      aria-modal="true"
      aria-label={t("profile.avatarCrop.title")}
      tabIndex={-1}
    >
      <header className="photoCrop__top">
        <button type="button" className="photoCrop__cancel" onClick={onClose} disabled={busy}>
          {t("common.cancel")}
        </button>
        <h2 className="photoCrop__title">{t("profile.avatarCrop.title")}</h2>
        <button type="button" className="photosButton photoCrop__done" onClick={confirm} disabled={!ready}>
          {busy ? t("profile.photos.saving") : t("profile.avatarCrop.done")}
        </button>
      </header>

      <div className="photoCrop__area" dir="ltr">
        {preview ? (
          <Cropper
            key={`${preview.url}:${aspect}`}
            image={preview.url}
            crop={crop}
            zoom={zoom}
            maxZoom={MAX_ZOOM}
            aspect={ASPECTS[aspect] ?? preview.ratio}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={setArea}
          />
        ) : (
          <p className="photoCrop__preparing" role="status">
            <span className="photoViewer__spinner" aria-hidden="true" />
            {t("profile.photos.preparing")}
          </p>
        )}
      </div>

      <footer className="photoCrop__bottom">
        <p className="photoCrop__hint">{t("profile.photos.crop.hint")}</p>
        <input
          className="photoCrop__zoom"
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={zoom}
          onChange={(event) => setZoom(Number(event.target.value))}
          disabled={!preview || busy}
          aria-label={t("profile.avatarCrop.zoom")}
        />
        <div className="photoCrop__tools" role="group" aria-label={t("profile.photos.crop.aspect")}>
          {Object.keys(ASPECTS).map((name) => (
            <button
              key={name}
              type="button"
              className={`photoCrop__chip${name === aspect ? " is-active" : ""}`}
              aria-pressed={name === aspect}
              onClick={() => {
                if (name === aspect) return;
                restart();
                setAspect(name);
              }}
              disabled={!preview || busy}
            >
              {t(`profile.photos.crop.${name}`)}
            </button>
          ))}
          <button
            type="button"
            className="photoCrop__chip"
            onClick={() => {
              restart();
              setPreview(null);
              setRotation((value) => (value + 90) % 360);
            }}
            disabled={!preview || busy}
            aria-label={t("profile.photos.crop.rotate")}
            title={t("profile.photos.crop.rotate")}
          >
            <LuRotateCw aria-hidden="true" />
          </button>
        </div>
      </footer>
    </div>,
    document.body,
  );
}
