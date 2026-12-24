import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { buildConfetti, buildShells, NIGHT, SHELL_PATHS } from './giftBoxMotion';
import Moving from './Moving';

/** The mouth of the box: part of the height of the scene. */
const MOUTH = 0.52;

/**
 * The sky behind the opened box, as in the mobile app: rockets, seven salvos and confetti that falls over the whole
 * window. Mounted at the tap; only `transform` and `opacity` move, clicks go through.
 */
export default function GiftFireworks({ sceneRef }) {
  const rootRef = useRef(null);
  const [size, setSize] = useState(null);

  useLayoutEffect(() => {
    const measure = () => {
      const root = rootRef.current;
      const scene = sceneRef.current;
      if (!root || !scene) return;
      const box = scene.getBoundingClientRect();
      setSize({
        width: root.clientWidth,
        height: root.clientHeight,
        originY: box.top + box.height * MOUTH,
      });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [sceneRef]);

  const shells = useMemo(() => (size ? buildShells(size) : []), [size]);
  const confetti = useMemo(() => (size ? buildConfetti(size) : []), [size]);

  return (
    <div ref={rootRef} className="gift-box-overlay__sky" aria-hidden="true">
      <Moving className="gift-box-overlay__night" motion={NIGHT} play />
      {shells.map(({ x, y, r, main, second, rocket, bloom, glow }, index) => (
        <div key={index}>
          <Moving className="gift-box-overlay__rocket" motion={rocket} play />
          <Moving
            className="gift-box-overlay__shell"
            style={{ left: x - r, top: y - r, width: r * 2, height: r * 2 }}
            motion={bloom}
            play
          >
            <svg viewBox="0 0 200 200" fill="none" strokeLinecap="round">
              <path d={SHELL_PATHS.tails} stroke={main} strokeOpacity={0.8} strokeWidth={2.1} />
              <path d={SHELL_PATHS.inner} stroke={second} strokeOpacity={0.85} strokeWidth={1.8} />
              <path d={SHELL_PATHS.heads} stroke={main} strokeWidth={4.4} />
              <path d={SHELL_PATHS.innerHeads} stroke={second} strokeWidth={3.6} />
              <path d={SHELL_PATHS.heads} stroke="#ffffff" strokeOpacity={0.95} strokeWidth={2} />
            </svg>
          </Moving>
          <Moving
            className="gift-box-overlay__shell gift-box-overlay__shell--glow"
            style={{ left: x - r * 0.6, top: y - r * 0.6, width: r * 1.2, height: r * 1.2 }}
            motion={glow}
            play
          />
        </div>
      ))}
      {confetti.map(({ w, h, color, motion }, index) => (
        <Moving
          key={index}
          className="gift-box-overlay__confetti"
          style={{ top: size.originY, width: w, height: h, backgroundColor: color }}
          motion={motion}
          play
        />
      ))}
    </div>
  );
}
