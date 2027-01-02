import { useEffect, useMemo, useRef, useState } from 'react';
import { useCloudinaryImageSrc } from '../../hooks/useCloudinaryImageSrc';
import { CLOUDINARY_DISPLAY_PROFILE } from '../../utils/cloudinaryDisplayProfiles';
import { resolveFeedVideoPosterUrl } from '../../utils/videoThumbnail';
import { freshMediaUrl } from '../../utils/vipMediaLink';
import { useMediaSoundElement } from '../../music/useMediaSoundElement';

/**
 * In-feed post video: poster still for LCP when available; otherwise prior preload behavior.
 */
export default function PostFeedVideo({
  url,
  thumbnailUrl,
  prioritize = false,
  wrapperClassName = 'postMedia',
  videoClassName = 'postMediaImg',
  paused = false,
}) {
  const videoRef = useRef(null);
  const mediaSoundRef = useMediaSoundElement({ kind: 'video', active: Boolean(url) && !paused });
  const posterCanonical = useMemo(
    () => resolveFeedVideoPosterUrl(url, thumbnailUrl, { prioritized: prioritize }),
    [url, thumbnailUrl, prioritize],
  );

  const profile = prioritize
    ? CLOUDINARY_DISPLAY_PROFILE.FEED_MAIN
    : CLOUDINARY_DISPLAY_PROFILE.FEED;

  const { src: posterSrc } = useCloudinaryImageSrc(posterCanonical, profile);

  const [poster, setPoster] = useState(null);
  const [posterReady, setPosterReady] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);

  useEffect(() => {
    setPosterReady(false);
    setPosterFailed(false);
    if (!posterSrc) return undefined;

    let alive = true;
    const img = new Image();
    img.onload = () => {
      if (!alive) return;
      setPoster(img.src);
      setPosterReady(true);
    };
    img.onerror = () => {
      if (alive) setPosterFailed(true);
    };
    void freshMediaUrl(posterSrc).then((url) => {
      if (alive) img.src = url;
    });

    return () => {
      alive = false;
    };
  }, [posterSrc]);

  const effectivePoster =
    posterFailed || !posterSrc || !posterReady ? undefined : poster;

  const canDeferVideo = prioritize && Boolean(effectivePoster);
  const preload = canDeferVideo ? 'none' : 'metadata';

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (paused) {
      try {
        el.pause();
      } catch {
        /* ignore */
      }
    }
  }, [paused]);

  return (
    <div className={wrapperClassName}>
      <video
        ref={(node) => {
          videoRef.current = node;
          mediaSoundRef(node);
        }}
        src={url}
        className={videoClassName}
        controls
        playsInline
        preload={preload}
        poster={effectivePoster}
      />
    </div>
  );
}