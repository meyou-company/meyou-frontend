import { LUNA_APPEARANCE, lunaBlinkSrc, normalizeLunaAppearance } from "../../utils/lunaAssets";

/** A still picture of the character. The Robot blinks and floats a little; `className` goes to the outer element. */
export default function LunaFigure({ appearance, src, className = "", ...rest }) {
  const blink = lunaBlinkSrc(appearance);
  if (normalizeLunaAppearance(appearance) !== LUNA_APPEARANCE.ROBOT || !blink) {
    return <img className={className || undefined} src={src} alt="" {...rest} />;
  }
  return (
    <span className={`lunaFigure ${className}`.trim()}>
      <span className="lunaFigure__float">
        <img src={src} alt="" {...rest} />
        <img className="lunaFigure__blink" src={blink} alt="" decoding="async" />
      </span>
    </span>
  );
}
