import { useCloudinaryImageSrc } from '../../../hooks/useCloudinaryImageSrc';
import { CLOUDINARY_DISPLAY_PROFILE } from '../../../utils/cloudinaryDisplayProfiles';
import { isOptimizablePublicCloudinaryImageUrl } from '../../../utils/cloudinaryDisplayUrl';
import { STATIC_AVATAR_SM } from '../../../constants/staticImages';

export default function ProfileVipFriendAvatar({ src, className = 'vipAvatar', alt = '' }) {
  const canonical = (src && String(src).trim()) || STATIC_AVATAR_SM;
  const profile = isOptimizablePublicCloudinaryImageUrl(canonical)
    ? CLOUDINARY_DISPLAY_PROFILE.AVATAR_MD
    : undefined;

  const { src: displaySrc, onError } = useCloudinaryImageSrc(canonical, profile);

  return (
    <img
      src={displaySrc}
      className={className}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={onError}
    />
  );
}