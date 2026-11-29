import { useMemo } from 'react';
import { useCloudinaryImageSrc } from '../../hooks/useCloudinaryImageSrc';
import { CLOUDINARY_DISPLAY_PROFILE } from '../../utils/cloudinaryDisplayProfiles';
import { resolveFeedVideoPosterUrl } from '../../utils/videoThumbnail';

/**
 * In-feed post video: poster still for LCP, deferred video bytes until playback.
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

  const { src: posterSrc } = useCloudinaryImageSrc(
    posterCanonical,
    profile,
  );

  const preload = prioritize ? 'none' : 'metadata';

  return (
    <div className={wrapperClassName}>
      <video
        src={url}
        className={videoClassName}
        controls
        playsInline
        preload={preload}
        poster={posterSrc || undefined}
      />
    </div>
  );
}