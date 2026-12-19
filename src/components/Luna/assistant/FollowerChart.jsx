import { useState } from "react";
import { useTranslation } from "react-i18next";
import { followerPoints, formatCount, formatDay } from "../../../utils/lunaAssistant";

const W = 320;
const H = 88;

/** Followers per day, only from the days the server has collected. Time runs left to right in every language. */
export default function FollowerChart({ days }) {
  const { t, i18n } = useTranslation();
  const [at, setAt] = useState(null);
  const language = i18n.language;
  const points = followerPoints(days, W, H);
  const current = points[at ?? points.length - 1];
  const left = `${(current.x / W) * 100}%`;
  const top = `${(current.y / H) * 100}%`;

  const move = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / (rect.width || 1)) * W;
    setAt(points.reduce((best, p, i) => (Math.abs(p.x - x) < Math.abs(points[best].x - x) ? i : best), 0));
  };
  const onKeyDown = (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    setAt(Math.min(points.length - 1, Math.max(0, (at ?? points.length - 1) + step)));
  };
  const label = ({ day, followers }) => `${formatDay(language, day)}: ${formatCount(language, followers)}`;
  const value = label(current);

  return (
    <figure className="lunaAs__chart">
      <figcaption>
        <span>{t("lunaAssistant.home.followerHistory")}</span>
        <strong dir="auto">{value}</strong>
      </figcaption>
      <div
        className="lunaAs__plot"
        dir="ltr"
        role="slider"
        tabIndex={0}
        aria-label={t("lunaAssistant.home.followerHistory")}
        aria-valuemin={0}
        aria-valuemax={points.length - 1}
        aria-valuenow={at ?? points.length - 1}
        aria-valuetext={value}
        onPointerMove={move}
        onPointerDown={move}
        onPointerLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        onKeyDown={onKeyDown}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <polyline points={points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")} />
        </svg>
        {at === null ? null : <i className="lunaAs__crosshair" style={{ left }} />}
        <i className="lunaAs__dot" style={{ left, top }} />
      </div>
      <div className="lunaAs__axis" dir="ltr">
        {/* With the numbers: the line does not start at zero. */}
        <span dir="auto">{label(points[0])}</span>
        <span dir="auto">{label(points.at(-1))}</span>
      </div>
    </figure>
  );
}
