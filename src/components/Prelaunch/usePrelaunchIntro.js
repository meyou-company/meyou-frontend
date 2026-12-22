import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import symbolUrl from '../../assets/prelaunch/lunmeyo-symbol.webp';
import { markIntroSeen, shouldPlayIntro } from './intro/introSupport';

/** Loading the scene and drawing the first frame must not take longer; then the page appears without it. */
const START_LIMIT_MS = 4000;
/** Whatever happens inside the scene, the form is there after this time. */
const TOTAL_LIMIT_MS = 15000;

/** Moves the logo from its place on the page to the middle of the screen, where the intro ends. */
function centerLogo(logo) {
  logo.style.transform = 'none';
  const box = logo.getBoundingClientRect();
  const { innerWidth: w, innerHeight: h } = window;
  const scale = Math.min((w * 0.86) / box.width, (h * 0.66) / box.height, 1.7);
  const x = w / 2 - (box.left + box.width / 2);
  const y = h * 0.49 - (box.top + box.height / 2);
  logo.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
}

/**
 * Runs the intro once per visit. `stage` goes `scene` → `logo` → `name` → `slogan` → `ready`; without the intro
 * (reduced motion, weak device, no WebGL, any error) it is `ready` from the start or right after the failure.
 */
export function usePrelaunchIntro({ canvasRef, logoRef, symbolRef }) {
  const [stage, setStage] = useState(() => (shouldPlayIntro() ? 'scene' : 'ready'));
  const [played] = useState(stage === 'scene');
  const stopRef = useRef(null);
  const playing = stage !== 'ready';

  const finish = useCallback(() => {
    stopRef.current?.();
    stopRef.current = null;
    markIntroSeen();
    setStage('ready');
  }, []);

  useLayoutEffect(() => {
    const logo = logoRef.current;
    if (!logo) return undefined;
    if (!playing) {
      logo.style.transform = '';
      return undefined;
    }
    const place = () => centerLogo(logo);
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [playing, logoRef]);

  useEffect(() => {
    if (!playing) return undefined;
    let active = true;
    const onStage = (next) => {
      if (!active) return;
      if (next === 'ready') finish();
      else setStage(next);
    };
    const startTimer = window.setTimeout(() => active && finish(), START_LIMIT_MS);
    const totalTimer = window.setTimeout(() => active && finish(), TOTAL_LIMIT_MS);
    const onKey = (e) => e.key === 'Escape' && finish();
    window.addEventListener('keydown', onKey);
    import('./intro/introScene')
      .then(({ playIntro }) => {
        if (!active) return null;
        return playIntro(canvasRef.current, {
          logoSrc: symbolUrl,
          getLogoRect: () => symbolRef.current.getBoundingClientRect(),
          onStage,
        });
      })
      .then((stop) => {
        window.clearTimeout(startTimer);
        if (!stop) return;
        if (active) stopRef.current = stop;
        else stop();
      })
      .catch(() => active && finish());
    return () => {
      active = false;
      window.clearTimeout(startTimer);
      window.clearTimeout(totalTimer);
      window.removeEventListener('keydown', onKey);
      stopRef.current?.();
      stopRef.current = null;
    };
  }, [playing, canvasRef, symbolRef, finish]);

  return { stage, playing, played, skip: finish };
}
