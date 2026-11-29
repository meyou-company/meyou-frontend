import { useEffect, useMemo, useState } from 'react';
import { useCloudinaryImageSrc } from '../../hooks/useCloudinaryImageSrc';
import { CLOUDINARY_DISPLAY_PROFILE } from '../../utils/cloudinaryDisplayProfiles';
import { resolveFeedVideoPosterUrl } from '../../utils/videoThumbnail';

/**
 * In-feed post video: poster still for LCP when available; otherwise prior preload behavior.
 */
export default function PostFeedVideo({
  url,
  thumbnailUrl,
  prioritize = false,
  wrapperClassName = 'postMedia',
  videoClassName = 'postMediaImg',
}) {
  const posterCanonical = useMemo(
    () => resolveFeedVideoPosterUrl(url, thumbnailUrl, { prioritized: prioritize }),
    [url, thumbnailUrl, prioritize],
  );

  const profile = prioritize
    ? CLOUDINARY_DISPLAY_PROFILE.FEED_MAIN
    : CLOUDINARY_DISPLAY_PROFILE.FEED;

  const { src: posterSrc } = useCloudinaryImageSrc(posterCanonical, profile);

  const [posterReady, setPosterReady] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);

  useEffect(() => {
    setPosterReady(false);
    setPosterFailed(false);
    if (!posterSrc) return undefined;

    let alive = true;
    const img = new Image();
    img.onload = () => {
      if (alive) setPosterReady(true);
    };
    img.onerror = () => {
      if (alive) setPosterFailed(true);
    };
    img.src = posterSrc;

    return () => {
      alive = false;
    };
  }, [posterSrc]);

  const effectivePoster =
    posterFailed || !posterSrc || !posterReady ? undefined : posterSrc;

  const canDeferVideo = prioritize && Boolean(effectivePoster);
  const preload = canDeferVideo ? 'none' : 'metadata';

  return (
    <div className={wrapperClassName}>
      <video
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