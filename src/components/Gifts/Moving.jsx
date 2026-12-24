import { useLayoutEffect, useRef } from 'react';

/** Where the motion ends: the last value of every animated property. */
function endStyle(frames) {
  const { offset: _offset, ...style } = Object.assign({}, ...frames);
  return style;
}

/**
 * An element that plays `motion` (`giftBoxMotion.js`) once `play` is on and stays where it ended.
 * `still` (reduced motion) puts it at the end at once. When the motion changes on the way (the window was resized)
 * the new one goes on from the same moment.
 */
export default function Moving({ as: Tag = 'div', motion, play, still = false, ...props }) {
  const ref = useRef(null);
  const timeRef = useRef(0);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!play || !element) return undefined;
    if (still || typeof element.animate !== 'function') {
      Object.assign(element.style, endStyle(motion.frames));
      return undefined;
    }
    const { frames, ...timing } = motion;
    const animation = element.animate(frames, { ...timing, fill: 'both' });
    animation.currentTime = timeRef.current;
    return () => {
      timeRef.current = animation.currentTime ?? 0;
      animation.cancel();
    };
  }, [motion, play, still]);

  return <Tag ref={ref} {...props} />;
}
