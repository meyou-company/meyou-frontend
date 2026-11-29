import { useTranslation } from "react-i18next";
import profileIcons from "../../constants/profileIcons";
import { useCloudinaryImageSrc } from "../../hooks/useCloudinaryImageSrc";
import { CLOUDINARY_DISPLAY_PROFILE } from "../../utils/cloudinaryDisplayProfiles";
import '../FirstPage/FirstPageView.scss';

function StoryCircleAvatar({ src, className }) {
  const { src: displaySrc, onError } = useCloudinaryImageSrc(
    src,
    CLOUDINARY_DISPLAY_PROFILE.AVATAR_MD,
  );
  return (
    <img
      src={displaySrc}
      alt=""
      className={className}
      loading="lazy"
      decoding="async"
      onError={onError}
    />
  );
}

export default function StoryCircle({
  type,
  avatar,
  username,
  viewed,
  storiesCount: _storiesCount,
  isLive = false,
  onClick,
}) {
  const { t } = useTranslation();
  const isAdd = type === "add";

  if (isAdd) {
    return (
      <button className="flex flex-col items-center gap-1" onClick={onClick}>
        <div className="storyAddCircle">
          <StoryCircleAvatar
            src={avatar || profileIcons.userStory}
            className="storyAddCircle__avatar"
          />

          <span className="storyAddCircle__plus">
            <img src={profileIcons.plus} alt="" />
          </span>
        </div>

        <span className="story-text">
          {t("uiText.add_story")}
        </span>
      </button>
    );
  }

  return (
    <button className="storyCircle flex flex-col items-center gap-1" onClick={onClick}>
      <div
        className={`storyCircleBorder ${isLive
          ? "storyCircleBorder--live"
          : viewed
            ? "storyCircleBorder--viewed"
            : "storyCircleBorder--active"
          }`}
      >
        <div className="storyCircleBorder__inner">
          <StoryCircleAvatar
            src={avatar || profileIcons.userStory}
            className="storyCircle__avatar"
          />
        </div>
      </div>

      {isLive && <span className="storyCircle__liveBadge">LIVE</span>}

      <span className="storyCircle__text">
        {username || "user"}
      </span>
    </button>
  );
}
