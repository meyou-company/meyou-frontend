import { useState } from 'react';
import { coverGradientForId } from './musicTrackModel';

export default function MusicTrackCover({ track, className = '', as: Tag = 'span', ...rest }) {
  const [artworkFailed, setArtworkFailed] = useState(false);
  const showImage = track?.artworkUrl && !artworkFailed;

  if (showImage) {
    return (
      <Tag className={className} {...rest}>
        <img
          src={track.artworkUrl}
          alt=""
          className="musicTrack__coverImg"
          loading="lazy"
          decoding="async"
          onError={() => setArtworkFailed(true)}
        />
      </Tag>
    );
  }

  return (
    <Tag
      className={className}
      style={{ background: track?.coverGradient || coverGradientForId(track?.id) }}
      {...rest}
    />
  );
}