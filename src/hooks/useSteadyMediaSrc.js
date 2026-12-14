import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/** The local expiry time is counted from the answer, so the server may refuse the link slightly earlier. */
const EXPIRY_MARGIN_MS = 5_000;

function isPlaying(el) {
  return Boolean(el && !el.paused && !el.ended && !el.error);
}

/**
 * Signed links change while the media stays on screen. A new `src` restarts the player, so:
 * - a playing element keeps its link until it pauses or fails;
 * - after a change the position, speed and playback are restored.
 * - an expired link is renewed when playback has to wait: Safari gives no `error` then, it only stops.
 * Off (`steady: false`) it returns `url` as it is and no handlers.
 *
 * @param {{ url: string | null, expiresAtMs?: number | null, steady: boolean, onMediaError?: () => void }} props
 */
export function useSteadyMediaSrc({ url, expiresAtMs = null, steady, onMediaError }) {
  const [src, setSrc] = useState(url);
  const srcRef = useRef(url);
  const elementRef = useRef(null);
  const waitingUrl = useRef(null);
  const position = useRef(0);
  const resume = useRef(null);
  const failed = useRef(null);
  const urlExpiresAt = useRef(null);
  const srcExpiresAt = useRef(null);

  const apply = useCallback((next, play) => {
    const el = elementRef.current;
    waitingUrl.current = null;
    if (position.current > 0 || play) {
      resume.current = { time: position.current, play, rate: el?.playbackRate || 1 };
    }
    srcRef.current = next;
    srcExpiresAt.current = urlExpiresAt.current;
    setSrc(next);
  }, []);

  useEffect(() => {
    if (!steady || !url) return;
    urlExpiresAt.current = expiresAtMs;
    if (url === srcRef.current) {
      srcExpiresAt.current = expiresAtMs;
      return;
    }
    if (failed.current) {
      const { play } = failed.current;
      failed.current = null;
      apply(url, play);
    } else if (isPlaying(elementRef.current)) {
      waitingUrl.current = url;
    } else {
      apply(url, false);
    }
  }, [steady, url, expiresAtMs, apply]);

  const mediaProps = useMemo(() => {
    if (!steady) return { onError: onMediaError };
    const track = (event) => {
      // While a new link loads the element reports 0; the saved position must survive that.
      if (!resume.current && !event.currentTarget.error) {
        position.current = event.currentTarget.currentTime;
      }
    };
    const renewExpired = (event) => {
      const expiresAt = srcExpiresAt.current;
      const expired = expiresAt != null && expiresAt - EXPIRY_MARGIN_MS <= Date.now();
      if (!expired || resume.current || !isPlaying(event.currentTarget)) return;
      if (waitingUrl.current) {
        apply(waitingUrl.current, true);
        return;
      }
      failed.current = { play: true };
      onMediaError?.();
    };
    return {
      onWaiting: renewExpired,
      onStalled: renewExpired,
      onTimeUpdate: track,
      onSeeking: track,
      onLoadedMetadata: (event) => {
        const el = event.currentTarget;
        const back = resume.current;
        resume.current = null;
        if (!back) return;
        if (back.time > 0) el.currentTime = back.time;
        el.playbackRate = back.rate;
        if (back.play) void el.play()?.catch?.(() => {});
      },
      onPause: (event) => {
        if (waitingUrl.current && !event.currentTarget.ended) apply(waitingUrl.current, false);
      },
      onEnded: () => {
        position.current = 0;
        if (waitingUrl.current) apply(waitingUrl.current, false);
      },
      onError: (event) => {
        const play = !event.currentTarget.paused || Boolean(resume.current?.play);
        if (waitingUrl.current) {
          apply(waitingUrl.current, play);
          return;
        }
        failed.current = { play };
        onMediaError?.();
      },
    };
  }, [steady, onMediaError, apply]);

  return { src: steady ? src : url, mediaProps, elementRef };
}

/** A picture that is already shown keeps its link; a new one is used only if it could not be loaded. */
export function useSteadyImageSrc({ url, steady, onMediaError }) {
  const [src, setSrc] = useState(url);
  const loaded = useRef(false);

  useEffect(() => {
    if (steady && url && !loaded.current) setSrc(url);
  }, [steady, url]);

  if (!steady) return { src: url, imageProps: { onError: onMediaError } };
  return {
    src,
    imageProps: {
      onLoad: () => {
        loaded.current = true;
      },
      onError: () => {
        loaded.current = false;
        if (url && url !== src) setSrc(url);
        else onMediaError?.();
      },
    },
  };
}
