import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { LuChevronLeft, LuChevronRight, LuX } from "react-icons/lu";
import { isRtlLocale } from "../../../../i18n/config";
import { cloudinaryDisplayUrlForWidth } from "../../../../utils/cloudinaryDisplayUrl";
import { PhotoActionIcon } from "./PhotoActionsMenu";
import { useDialogKeys } from "./useDialogKeys";

const MAX_ZOOM = 5;
const DOUBLE_TAP_ZOOM = 2.5;
const DOUBLE_TAP_MS = 280;
const TAP_SLOP = 8;
const SWIPE = 60;
const NORMAL = { scale: 1, x: 0, y: 0 };
const FULL_WIDTHS = [1080, 1600, 2400, 3000];

/** Sharp when zoomed: twice the pixel width of the screen, capped. */
const fullWidth = () => {
  const wanted = window.innerWidth * (window.devicePixelRatio || 1) * 2;
  return FULL_WIDTHS.find((width) => width >= wanted) ?? FULL_WIDTHS.at(-1);
};
const clamp = (value, limit) => Math.min(limit, Math.max(-limit, value));
const distance = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y) || 1;
const middle = ([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function ViewerPhoto({ url, errorText, onSize }) {
  const [sources] = useState(() => [...new Set([cloudinaryDisplayUrlForWidth(url, fullWidth()), url])]);
  const [failures, setFailures] = useState(0);
  const [loaded, setLoaded] = useState(false);
  if (failures >= sources.length) {
    return (
      <p className="photoViewer__error" role="alert">
        {errorText}
      </p>
    );
  }
  return (
    <>
      {loaded ? null : <span className="photoViewer__spinner" aria-hidden="true" />}
      <img
        src={sources[failures]}
        alt=""
        className={`photoViewer__image${loaded ? " is-loaded" : ""}`}
        draggable={false}
        onLoad={(event) => {
          setLoaded(true);
          onSize(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight);
        }}
        onError={() => setFailures((n) => n + 1)}
      />
    </>
  );
}

/**
 * Black full-screen viewer: swipe, arrows or keys turn the photos; pinch, wheel, double tap or double click zoom; a
 * tap hides the bars. `covered`: a dialog of one of the actions is open above it.
 */
export default function PhotoViewer({ photos, index, onIndex, onClose, actionsFor, busy, covered }) {
  const { t, i18n } = useTranslation();
  const rtl = isRtlLocale(i18n.language);
  const forward = rtl ? -1 : 1;
  const rootRef = useRef(null);
  const stageRef = useRef(null);
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const lastTap = useRef({ at: 0, timer: null });
  const ratios = useRef(new Map());
  const [zoom, setZoom] = useState(NORMAL);
  const [drag, setDrag] = useState(0);
  const [moving, setMoving] = useState(false);
  const [bars, setBars] = useState(true);
  const photo = photos[index];

  const go = (step) => {
    const next = index + step;
    setZoom(NORMAL);
    if (next >= 0 && next < photos.length) onIndex(next);
  };

  useDialogKeys(rootRef, {
    active: !covered,
    onClose,
    onKey: (event) => {
      if (event.key === "ArrowRight") go(forward);
      if (event.key === "ArrowLeft") go(-forward);
    },
  });
  useEffect(() => {
    const tap = lastTap.current;
    return () => clearTimeout(tap.timer);
  }, []);

  /** Point of the screen from the centre of the stage. */
  const fromCentre = (point) => {
    const box = stageRef.current.getBoundingClientRect();
    return { x: point.x - box.left - box.width / 2, y: point.y - box.top - box.height / 2 };
  };
  /** Size of the photo itself inside the stage (without the empty bars around it). */
  const photoSize = () => {
    const { clientWidth: width, clientHeight: height } = stageRef.current;
    const ratio = ratios.current.get(photo.id) ?? width / height;
    return width / height > ratio ? { width: height * ratio, height } : { width, height: width / ratio };
  };
  /** A zoomed photo is never dragged outside its own edges. */
  const bounded = ({ scale, x, y }) => {
    if (scale <= 1.02) return NORMAL;
    const { clientWidth, clientHeight } = stageRef.current;
    const size = photoSize();
    return {
      scale,
      x: clamp(x, Math.max(0, (size.width * scale - clientWidth) / 2)),
      y: clamp(y, Math.max(0, (size.height * scale - clientHeight) / 2)),
    };
  };
  /** Zoom that keeps the point under the fingers (or the cursor) in place. */
  const zoomAt = (from, wanted, point, to = point) => {
    const scale = Math.min(MAX_ZOOM, Math.max(1, wanted));
    const k = scale / from.scale;
    return bounded({ scale, x: to.x - (point.x - from.x) * k, y: to.y - (point.y - from.y) * k });
  };

  const zoomByWheel = useRef(null);
  useEffect(() => {
    zoomByWheel.current = (event) => {
      event.preventDefault();
      const point = fromCentre({ x: event.clientX, y: event.clientY });
      setZoom((z) => zoomAt(z, z.scale * Math.exp(-event.deltaY * 0.002), point));
    };
  });
  useEffect(() => {
    // React listens to the wheel passively, and the page itself must not be zoomed here.
    const stage = stageRef.current;
    const onWheel = (event) => zoomByWheel.current(event);
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, []);

  const startGesture = () => {
    const points = [...pointers.current.values()];
    gesture.current =
      points.length > 1
        ? { pinch: true, distance: distance(points), point: fromCentre(middle(points)), zoom }
        : { start: points[0], zoom, moved: gesture.current?.pinch === true };
  };

  const onPointerDown = (event) => {
    if (event.button > 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    setDrag(0);
    setMoving(true);
    startGesture();
  };
  const onPointerMove = (event) => {
    if (!pointers.current.has(event.pointerId) || !gesture.current) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointers.current.values()];
    const g = gesture.current;
    if (g.pinch) {
      const to = fromCentre(middle(points));
      setZoom(zoomAt(g.zoom, (g.zoom.scale * distance(points)) / g.distance, g.point, to));
      return;
    }
    const x = points[0].x - g.start.x;
    const y = points[0].y - g.start.y;
    if (!g.moved && Math.hypot(x, y) < TAP_SLOP) return;
    g.moved = true;
    if (g.zoom.scale > 1) {
      setZoom(bounded({ scale: g.zoom.scale, x: g.zoom.x + x, y: g.zoom.y + y }));
      return;
    }
    const step = x * forward < 0 ? 1 : -1;
    // Nothing further that way: the photo gives way only a little.
    setDrag(photos[index + step] ? x : x / 4);
  };
  const onTap = (event) => {
    const tap = lastTap.current;
    clearTimeout(tap.timer);
    const point = fromCentre({ x: event.clientX, y: event.clientY });
    if (event.timeStamp - tap.at < DOUBLE_TAP_MS) {
      tap.at = 0;
      setZoom(zoom.scale > 1 ? NORMAL : zoomAt(zoom, DOUBLE_TAP_ZOOM, point));
      return;
    }
    tap.at = event.timeStamp;
    if (event.pointerType !== "mouse") {
      tap.timer = setTimeout(() => setBars((shown) => !shown), DOUBLE_TAP_MS);
      return;
    }
    const size = photoSize();
    const outside = Math.abs(point.x) > size.width / 2 || Math.abs(point.y) > size.height / 2;
    if (outside && zoom.scale === 1) onClose();
  };
  const onPointerEnd = (event) => {
    if (!pointers.current.delete(event.pointerId)) return;
    const g = gesture.current;
    if (pointers.current.size) {
      startGesture();
      return;
    }
    gesture.current = null;
    setMoving(false);
    setDrag(0);
    if (!g || g.pinch || event.type === "pointercancel") return;
    if (!g.moved) {
      onTap(event);
      return;
    }
    const x = event.clientX - g.start.x;
    const y = event.clientY - g.start.y;
    if (g.start && g.zoom.scale === 1 && Math.abs(x) > SWIPE && Math.abs(x) > Math.abs(y)) {
      go(x * forward < 0 ? 1 : -1);
    }
  };

  const Previous = rtl ? LuChevronRight : LuChevronLeft;
  const Next = rtl ? LuChevronLeft : LuChevronRight;

  return createPortal(
    <div
      ref={rootRef}
      className={`photoViewer${bars ? "" : " photoViewer--bare"}${moving ? " is-moving" : ""}`}
      dir={rtl ? "rtl" : "ltr"}
      role="dialog"
      aria-modal="true"
      aria-label={t("posts.lightbox.title")}
      tabIndex={-1}
    >
      <div
        ref={stageRef}
        className="photoViewer__stage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        {photos.slice(Math.max(0, index - 1), index + 2).map((item) => {
          const offset = (photos.indexOf(item) - index) * forward;
          return (
            <div
              key={item.id}
              className="photoViewer__slide"
              style={{ transform: `translateX(calc(${offset * 100}% + ${drag}px))` }}
              aria-hidden={offset !== 0}
            >
              <div
                className="photoViewer__zoom"
                style={
                  offset === 0
                    ? { transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` }
                    : undefined
                }
              >
                <ViewerPhoto
                  url={item.url}
                  errorText={t("profile.photos.loadError")}
                  onSize={(ratio) => ratios.current.set(item.id, ratio)}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="photoViewer__top">
        {photos.length > 1 ? (
          <span
            className="photoViewer__counter"
            role="status"
            aria-label={t("profile.photos.counter", { current: index + 1, total: photos.length })}
          >
            <bdi dir="ltr">{`${index + 1} / ${photos.length}`}</bdi>
          </span>
        ) : null}
        <button
          type="button"
          className="photoViewer__round photoViewer__close"
          onClick={onClose}
          aria-label={t("posts.lightbox.close")}
        >
          <LuX aria-hidden="true" />
        </button>
      </div>

      {photos.length > 1 ? (
        <>
          <button
            type="button"
            className="photoViewer__round photoViewer__nav photoViewer__nav--prev"
            onClick={() => go(-1)}
            disabled={index === 0}
            aria-label={t("posts.lightbox.prev")}
          >
            <Previous aria-hidden="true" />
          </button>
          <button
            type="button"
            className="photoViewer__round photoViewer__nav photoViewer__nav--next"
            onClick={() => go(1)}
            disabled={index === photos.length - 1}
            aria-label={t("posts.lightbox.next")}
          >
            <Next aria-hidden="true" />
          </button>
        </>
      ) : null}

      <div className="photoViewer__actions">
        {actionsFor(photo).map((action) => (
          <button
            key={action.id}
            type="button"
            className={action.id === "delete" ? "is-danger" : undefined}
            onClick={action.run}
            disabled={busy}
            title={action.hint}
          >
            <PhotoActionIcon src={action.icon} />
            <span>{action.label}</span>
          </button>
        ))}
      </div>
    </div>,
    document.body,
  );
}
