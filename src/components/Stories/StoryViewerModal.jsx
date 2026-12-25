import { i18n as translation } from "../../i18n";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  LuAtSign,
  LuBan,
  LuDownload,
  LuEye,
  LuEyeOff,
  LuFlag,
  LuRefreshCw,
  LuSend,
  LuThumbsDown,
  LuThumbsUp,
  LuTrash2,
  LuX,
} from "react-icons/lu";
import { storiesApi } from "../../services/storiesApi";
import { conversationsApi } from "../../services/conversationsApi";
import { usersApi } from "../../services/usersApi";
import { subscriptionsApi } from "../../services/subscriptionsApi";
import { getApiErrorMessage } from "../../utils/getApiErrorMessage";
import { storyReactions } from "../../constants/storyReactions";
import profileIcons from "../../constants/profileIcons";
import { useCloudinaryImageSrc } from "../../hooks/useCloudinaryImageSrc";
import { CLOUDINARY_DISPLAY_PROFILE } from "../../utils/cloudinaryDisplayProfiles";
import { isOptimizablePublicCloudinaryImageUrl } from "../../utils/cloudinaryDisplayUrl";
import BrandWordmark from "../BrandLogo/BrandWordmark";
import {
  extractFollowingFromResponse,
  extractUsersFromSearchResponse,
  recipientDisplayName,
} from "../../utils/shareRecipients";
import {
  buildFacebookShareUrl,
  buildTelegramShareUrl,
  buildTwitterShareUrl,
  buildWhatsAppShareUrl,
  openExternalShareUrl,
} from "../../utils/externalShareLinks";
import { encodeStoryShareMarker } from "../../utils/storyMessagePreview";
import { useStoriesOverlayLock } from "../../hooks/useStoriesOverlayLock";
import "./StoryViewerModal.scss";
import StoryUploadModal from "./StoryUploadModal";
import { useTranslation } from "react-i18next";
import { i18n } from "../../i18n";
import { useEscapeClose } from "../../hooks/useEscapeClose";

const DEFAULT_DURATION = 10000;
const IMAGE_DURATION = 10000;
const MAX_VIDEO_DURATION = 60000;
const HOLD_PAUSE_MS = 180;
const STORY_ACTION_ICON = {
  size: 24,
  strokeWidth: 2,
  fill: "none",
  "aria-hidden": true,
};
const STORY_MENU_ICON = {
  size: 20,
  strokeWidth: 2,
  fill: "none",
  "aria-hidden": true,
};

function stopStoryGesture(event) {
  event.stopPropagation();
}
const storyViewsCache = new Map();
const storyViewsRequests = new Map();
const STORY_SHARE_PROVIDERS = [
  { id: "telegram", label: "Telegram", icon: "/social_media/telegram.svg" },
  { id: "instagram", label: "Instagram", icon: "/social_media/instagram.svg" },
  { id: "whatsapp", label: "WhatsApp", icon: "/social_media/whatsapp-icon.svg" },
  { id: "facebook", label: "Facebook", icon: "/social_media/facebook.svg" },
  { id: "twitter", label: "Twitter", icon: "/social_media/twitter.svg" },
];

function getStoryId(story) {
  return story?.id || story?._id || story?.storyId || null;
}

function getStoryMediaUrl(story) {
  return story?.mediaUrl || story?.media_url || story?.url || story?.media?.url || "";
}

function StoryViewerPhoto({ mediaUrl, className, onLoad }) {
  const optimizable = isOptimizablePublicCloudinaryImageUrl(mediaUrl);
  const { src, onError } = useCloudinaryImageSrc(
    mediaUrl,
    optimizable ? CLOUDINARY_DISPLAY_PROFILE.STORY : undefined,
  );
  return (
    <img
      src={src}
      alt=""
      className={className}
      decoding="async"
      onError={onError}
      onLoad={onLoad}
    />
  );
}

function getStoryMediaType(story) {
  return String(story?.mediaType || story?.media_type || story?.type || "image").toLowerCase();
}

function getStoryCreatedTime(story) {
  const value =
    story?.createdAt ||
    story?.created_at ||
    story?.publishedAt ||
    story?.published_at ||
    story?.updatedAt ||
    story?.updated_at;
  const time = new Date(value || 0).getTime();
  return Number.isFinite(time) ? time : 0;
}

function sortStoriesOldToNew(stories = []) {
  return [...stories]
    .map((story, index) => ({ story, index }))
    .sort((a, b) => {
      const diff = getStoryCreatedTime(a.story) - getStoryCreatedTime(b.story);
      return diff || a.index - b.index;
    })
    .map((item) => item.story);
}

function getInitialFollowingState(author, story, group) {
  const value =
    author?.amIFollowing ??
    author?.isFollowing ??
    author?.isFollowedByMe ??
    author?.isSubscribed ??
    author?.subscriptionStatus?.isSubscribed ??
    story?.amIFollowingAuthor ??
    story?.amIFollowing ??
    story?.isFollowingAuthor ??
    story?.isAuthorFollowedByMe ??
    story?.isSubscribedToAuthor ??
    group?.amIFollowingAuthor ??
    group?.isFollowingAuthor ??
    group?.isAuthorFollowedByMe ??
    group?.isSubscribedToAuthor;

  return value === undefined || value === null ? undefined : Boolean(value);
}

function getAuthorName(author) {
  return (
    [author?.firstName, author?.lastName].filter(Boolean).join(" ").trim() ||
    author?.username ||
    "User"
  );
}

function getStoryTimeLabel(story) {
  const rawDate = story?.createdAt || story?.created_at;
  if (!rawDate) return "";

  const diffMs = Date.now() - new Date(rawDate).getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMin / 60);

  const relativeTime = new Intl.RelativeTimeFormat(i18n.language, { numeric: "auto", style: "short" });
  if (diffMin < 1) return relativeTime.format(0, "second");
  if (diffMin < 60) return relativeTime.format(-diffMin, "minute");
  if (diffHours < 24) return relativeTime.format(-diffHours, "hour");

  return relativeTime.format(-24, "hour");
}

function normalizeStoryViewUser(item) {
  const user = item?.user || item?.viewer || item;

  if (!user) return null;

  return {
    id: user.id || user._id || item?.userId || item?.viewerId,
    username:
      user.username ||
      user.nick ||
      user.nickname ||
      item?.username ||
      item?.viewerUsername ||
      "",

    firstName:
      user.firstName ||
      user.first_name ||
      user.profile?.firstName ||
      user.profile?.first_name ||
      item?.firstName ||
      item?.first_name ||
      item?.viewerFirstName ||
      item?.viewer?.firstName ||
      "",

    lastName:
      user.lastName ||
      user.last_name ||
      user.profile?.lastName ||
      user.profile?.last_name ||
      item?.lastName ||
      item?.last_name ||
      item?.viewerLastName ||
      item?.viewer?.lastName ||
      "",

    displayName:
      user.displayName ||
      user.fullName ||
      item?.displayName ||
      item?.fullName ||
      "",

    avatarUrl:
      user.avatarUrl ||
      user.avatar ||
      item?.avatarUrl ||
      item?.avatar ||
      null,
    isFollower:
      item?.isFollower ??
      item?.isSubscriber ??
      user?.isFollower ??
      user?.isSubscriber ??
      false,
    reactions:
      item?.reactions ||
      item?.reactionTypes ||
      item?.reactionType ||
      item?.reaction?.type ||
      item?.reaction?.reactionType ||
      item?.reaction ||
      item?.viewerReaction ||
      item?.viewerReaction?.type ||
      item?.viewerReaction?.reactionType ||
      item?.storyReaction ||
      item?.storyReaction?.type ||
      item?.storyReaction?.reactionType ||
      item?.type ||
      user?.reactions ||
      user?.reactionType ||
      user?.reaction?.type ||
      user?.reaction ||
      user?.viewerReaction ||
      user?.viewerReaction?.type ||
      [],
    reactionsCount:
      item?.reactionsCount ??
      item?.reactionCount ??
      user?.reactionsCount ??
      user?.reactionCount ??
      0,
  };
}

function getUserDisplayName(user) {
  const fullName = [user?.firstName, user?.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();

  const displayName =
    fullName ||
    user?.displayName ||
    user?.fullName ||
    user?.name;

  if (displayName && displayName !== user?.username) {
    return displayName;
  }

  return user?.username || user?.nick || user?.nickname || "User";
}

function getUserUsername(user) {
  const username = user?.username || user?.nick || user?.nickname || "";

  return username ? `@${String(username).replace(/^@/, "")}` : "";
}

function normalizeReactionList(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter(Boolean);
  return [value].filter(Boolean);
}

function getReactionIcon(type) {
  const normalized = String(type || "").toUpperCase();

  return storyReactions.find(
    (reaction) => String(reaction.id).toUpperCase() === normalized
  )?.icon;
}

function getReactionUserId(item) {
  return (
    item?.user?.id ||
    item?.user?._id ||
    item?.viewer?.id ||
    item?.viewer?._id ||
    item?.userId ||
    item?.viewerId ||
    item?.authorId ||
    item?.id ||
    item?._id ||
    null
  );
}

function getReactionType(item, fallbackType) {
  return (
    item?.type ||
    item?.reactionType ||
    item?.reaction?.type ||
    item?.reaction?.reactionType ||
    item?.reaction?.emoji ||
    item?.viewerReaction?.type ||
    item?.viewerReaction?.reactionType ||
    item?.storyReaction?.type ||
    item?.storyReaction?.reactionType ||
    item?.reaction ||
    item?.emoji ||
    item?.name ||
    fallbackType ||
    null
  );
}

function buildStoryReactionsByUser(analytics) {
  const result = new Map();
  const addReaction = (userId, reactionType) => {
    if (!userId || !reactionType) return;

    const key = String(userId);
    const previous = result.get(key) || [];
    result.set(key, [...previous, reactionType]);
  };

  [
    analytics?.reactions,
    analytics?.reactionsPreview,
    analytics?.reactionList,
    analytics?.reactionsList,
    analytics?.viewerReactions,
    analytics?.viewersReactions,
    analytics?.reactionsByViewer,
    analytics?.reactionsByUser,
  ].filter(Array.isArray).forEach((list) => {
    list.forEach((item) => addReaction(getReactionUserId(item), getReactionType(item)));
  });

  [
    analytics?.viewerReactions,
    analytics?.viewersReactions,
    analytics?.reactionsByViewer,
    analytics?.reactionsByUser,
  ].filter((value) => value && !Array.isArray(value) && typeof value === "object").forEach((map) => {
    Object.entries(map).forEach(([userId, value]) => {
      normalizeReactionList(value).forEach((reaction) => {
        addReaction(userId, getReactionType(reaction, reaction));
      });
    });
  });

  const grouped = analytics?.reactionsByType || analytics?.reactionsGrouped || {};
  Object.entries(grouped).forEach(([type, value]) => {
    const groupedItems = Array.isArray(value)
      ? value
      : [
        value?.users,
        value?.viewers,
        value?.items,
        value?.data,
        value?.reactions,
      ].find(Array.isArray) || [];

    groupedItems.forEach((item) => addReaction(getReactionUserId(item), getReactionType(item, type)));
  });

  return result;
}

function getStoryViewsCount(story, views = []) {
  const listedViewsCount = Array.isArray(views) ? views.length : 0;
  const rawCount =
    story?.viewsCount ??
    story?.viewCount ??
    story?.views_count ??
    story?.countViews ??
    story?.analytics?.viewsCount ??
    story?.stats?.viewsCount ??
    0;
  const numericCount = Number(rawCount);

  return Math.max(Number.isFinite(numericCount) ? numericCount : 0, listedViewsCount);
}

function extractStoryViewsList(response) {
  return Array.isArray(response)
    ? response
    : Array.isArray(response?.items)
      ? response.items
      : Array.isArray(response?.views)
        ? response.views
        : Array.isArray(response?.data)
          ? response.data
          : Array.isArray(response?.data?.items)
            ? response.data.items
            : Array.isArray(response?.data?.views)
              ? response.data.views
              : [];
}

function extractStoryReactionsList(response) {
  if (!response) return [];
  if (Array.isArray(response)) return response;
  if (Array.isArray(response.items)) return response.items;
  if (Array.isArray(response.reactions)) return response.reactions;
  if (Array.isArray(response.data)) return response.data;
  if (Array.isArray(response.data?.items)) return response.data.items;
  if (Array.isArray(response.data?.reactions)) return response.data.reactions;
  return [];
}

function extractStoryViewsCount(response, views = []) {
  const rawCount =
    response?.viewsCount ??
    response?.viewCount ??
    response?.count ??
    response?.total ??
    response?.meta?.total ??
    response?.data?.viewsCount ??
    response?.data?.viewCount ??
    response?.data?.count ??
    response?.data?.total;
  const numericCount = Number(rawCount);

  return Math.max(
    Number.isFinite(numericCount) ? numericCount : 0,
    Array.isArray(views) ? views.length : 0,
  );
}

function StoryAnalyticsModal({
  analytics,
  analyticsLoading,
  currentStory,
  stories,
  storyIndex,
  storyViewersOnly,
  activeTab,
  onTabChange,
  onRefresh,
  onAddStory,
  onSelectStory,
  onSelectViewer,
  onClose,
}) {
  const rawViewers = analytics?.viewersPreview || analytics?.viewers || storyViewersOnly || [];
  const reactionsByUser = useMemo(() => buildStoryReactionsByUser(analytics), [analytics]);
  const viewers = [...rawViewers, ...storyViewersOnly]
    .map(normalizeStoryViewUser)
    .filter(Boolean)
    .reduce((acc, viewer) => {
      const key = String(viewer.id || viewer.username || acc.length);
      const previous = acc.byKey.get(key);
      const previousReactions = normalizeReactionList(previous?.reactions);
      const ownReactions = normalizeReactionList(viewer.reactions);
      const merged = {
        ...previous,
        ...viewer,
        reactions: ownReactions.length > 0 ? ownReactions : previousReactions,
        reactionsCount: Math.max(
          Number(previous?.reactionsCount || 0),
          Number(viewer.reactionsCount || 0),
        ),
      };

      acc.byKey.set(key, merged);
      return acc;
    }, { byKey: new Map() });
  const viewersList = [...viewers.byKey.values()].map((viewer) => {
    const analyticsReactions = reactionsByUser.get(String(viewer.id)) || [];

    return {
      ...viewer,
      reactions: normalizeReactionList(viewer.reactions).length > 0
        ? normalizeReactionList(viewer.reactions)
        : analyticsReactions,
    };
  });
  const viewsCount = Math.max(
    Number(analytics?.viewsCount ?? 0),
    getStoryViewsCount(currentStory, storyViewersOnly),
  );
  const sharesCount = analytics?.sharesCount ?? analytics?.shareCount ?? currentStory?.sharesCount ?? 0;
  const reactionsCount = analytics?.reactionsCount ?? currentStory?.reactionsCount ?? 0;
  const activeStoryThumbRef = useRef(null);
  const safeStories = useMemo(() => (Array.isArray(stories) ? stories : []), [stories]);
  const activeStoryIndex = Math.min(Math.max(storyIndex, 0), Math.max(safeStories.length - 1, 0));

  useEffect(() => {
    activeStoryThumbRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
      inline: "center",
    });
  }, [activeStoryIndex, safeStories.length]);

  useEscapeClose(true, onClose);

  const renderStoryThumb = (index) => {
    const story = safeStories[index];
    if (!story) return null;

    const mediaUrl = getStoryMediaUrl(story);
    const mediaType = getStoryMediaType(story);
    const isActive = index === activeStoryIndex;

    return (
      <button
        type="button"
        key={getStoryId(story) || index}
        ref={isActive ? activeStoryThumbRef : null}
        className={`storyStatsModal__thumb ${isActive ? "is-active" : ""}`}
        onClick={() => {
          if (isActive) {
            onClose();
            return;
          }
          onSelectStory(index);
        }}
        aria-label={translation.t("storyViewerUi.storyNumber", { number: index + 1 })}
      >
        {mediaType === "video" ? (
          <video src={mediaUrl} muted playsInline preload="metadata" />
        ) : (
          <img src={mediaUrl} alt="" />
        )}
      </button>
    );
  };

  return (
    <div className="storyStatsModal" role="dialog" aria-modal="true" aria-label={translation.t("uiText.story_statistics")}>
      <div className="storyStatsModal__dots" aria-hidden="true" />
      <header className="storyStatsModal__header">
        <BrandWordmark className="storyStatsModal__brand" />
        <button type="button" className="storyStatsModal__close" onClick={onClose} aria-label={i18n.t("common.close")}>
          <LuX aria-hidden="true" />
        </button>
      </header>

      <div className="storyStatsModal__rail" aria-label={translation.t("uiText.stories")}>
        {safeStories.map((_, index) => renderStoryThumb(index))}
        <button type="button" className="storyStatsModal__add" onClick={onAddStory}>
          <img src={profileIcons.storyAdd} alt="" aria-hidden="true" />
          <span>{i18n.t("storyViewerUi.add")}</span>
        </button>
      </div>

      <div className="storyStatsModal__tabs" role="tablist" aria-label={translation.t("uiText.story_statistics_tabs")}>
        <button
          type="button"
          className={activeTab === "views" ? "is-active" : ""}
          onClick={() => onTabChange("views")}
          role="tab"
          aria-selected={activeTab === "views"}
        >
          <img src={profileIcons.storyViews} alt="" aria-hidden="true" />
          {i18n.t("storyViewerUi.views")}
        </button>
        <button
          type="button"
          className={activeTab === "stats" ? "is-active" : ""}
          onClick={() => onTabChange("stats")}
          role="tab"
          aria-selected={activeTab === "stats"}
        >
          <img src={profileIcons.storyAnalytics} alt="" aria-hidden="true" />
          {i18n.t("storyViewerUi.analytics")}
        </button>
      </div>

      {activeTab === "views" ? (
        <section className="storyStatsModal__views">
          <div className="storyStatsModal__viewsHead">
            <h3>{i18n.t("storyViewerUi.viewed")} <b>{viewsCount}</b></h3>
            <button type="button" onClick={onRefresh} disabled={analyticsLoading}>
              <LuRefreshCw aria-hidden="true" />
              {i18n.t("storyViewerUi.refresh")}
            </button>
          </div>

          {analyticsLoading ? (
            <p className="storyStatsModal__hint">{i18n.t("common.loading")}</p>
          ) : (
            <div className="storyStatsModal__viewerList">
              {viewersList.map((viewer, index) => {
                const reactionsList = normalizeReactionList(viewer.reactions);
                const visibleReactions = reactionsList.length > 0
                  ? reactionsList
                  : Number(viewer.reactionsCount || 0) > 0
                    ? ["heart"]
                    : [];

                console.log({
                  viewer: getUserDisplayName(viewer),
                  viewerReactions: viewer.reactions,
                  analyticsReactions: reactionsByUser.get(String(viewer.id)),
                  visibleReactions,
                });

                return (
                  <button
                    type="button"
                    key={viewer.id || index}
                    className="storyStatsModal__viewer"
                    onClick={() => onSelectViewer(viewer)}
                  >
                    <img src={viewer.avatarUrl || profileIcons.userStory} alt="" />
                    <span className="storyStatsModal__viewerName">{getUserDisplayName(viewer)}</span>
                    {viewer.isFollower ? <span className="storyStatsModal__online" aria-label={i18n.t("storyViewerUi.follower")} /> : null}
                    <div className="storyStatsModal__viewerReactions" aria-hidden="true">
                      {visibleReactions.slice(0, 3).map((type, reactionIndex) => {
                        const icon = getReactionIcon(type);

                        if (!icon) return null;

                        return (
                          <span
                            key={`${type}-${reactionIndex}`}
                            className="storyStatsModal__viewerReaction"
                          >
                            <img
                              src={icon}
                              alt=""
                              className="storyStatsModal__viewerReactionIcon"
                            />
                          </span>
                        );
                      })}
                    </div>         </button>
                );
              })}
              {viewersList.length === 0 ? <p className="storyStatsModal__hint">{i18n.t("storyViewerUi.noViews")}</p> : null}
            </div>
          )}
        </section>
      ) : (
        <section className="storyStatsModal__summary">
          <div className="storyStatsModal__summaryRow">
            <span>{i18n.t("storyViewerUi.viewed")}</span>
            <div className="storyStatsModal__summaryWrap">
              <strong>{viewsCount}</strong>
              {/* <small>Все пользователи</small> */}
            </div>
          </div>
          <div className="storyStatsModal__summaryRow">
            <span>{i18n.t("storyViewerUi.shared")}</span>
            <div className="storyStatsModal__summaryWrap">
              <strong>{sharesCount}</strong>
              {/* <small>Все пользователи</small> */}
            </div>
          </div>
          <div className="storyStatsModal__summaryRow">
            <span>{i18n.t("storyViewerUi.reactions")}</span>
            <div className="storyStatsModal__summaryWrap">
              <strong>{reactionsCount}</strong>
              {/* <small>Все пользователи</small> */}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function StoryStatsUserSheet({ user,
  onClose,
  onMessage,
  onProfile,
  onReport,
  onBlock,
  onUnblock,
  isBlocked, }) {
  useEscapeClose(Boolean(user), onClose);
  if (!user) return null;

  const name = getUserDisplayName(user);

  return (
    <>
      <button
        type="button"
        className="storyStatsUserSheet__backdrop"
        onClick={onClose}
        aria-label={i18n.t("storyViewerUi.closeActions")}
      />
      <div className="storyStatsUserSheet" role="dialog" aria-modal="true" aria-label={name}>
        <div className="storyStatsUserSheet__person">
          <img src={user.avatarUrl || profileIcons.userStory} alt="" />
          <div>
            <strong>{name}</strong>
            <span>{getUserUsername(user) || (user.isFollower ? i18n.t("storyViewerUi.yourFollower") : i18n.t("common.user"))}</span>
          </div>
        </div>

        <button type="button" onClick={onMessage}>
          <img src={profileIcons.storyChat} alt="" />
          {i18n.t("storyViewerUi.writeTo", { name })}
        </button>
        <button type="button" onClick={onProfile}>
          <img src={profileIcons.storyViewerProfile} alt="" />
          {i18n.t("storyViewerUi.viewProfile")}
        </button>
        <button type="button" onClick={onReport}>
          <img src={profileIcons.complainBlack} alt="" />
          {i18n.t("live.report")}
        </button>
        {isBlocked ? (
          <button type="button" onClick={onUnblock}>
            <img src={profileIcons.storyBlock} alt="" />
            {i18n.t("live.unblock")}
          </button>
        ) : (
          <button type="button" onClick={onBlock}>
            <img src={profileIcons.storyBlock} alt="" />
            {i18n.t("live.block")}
          </button>
        )}
      </div>
    </>
  );
}

function StoryShareModal({ isOpen, story, onClose }) {
  const storyId = getStoryId(story);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [results, setResults] = useState([]);
  const [selected, setSelected] = useState(() => new Map());
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setQuery("");
      setResults([]);
      setSelected(new Map());
      setMessage("");
      return;
    }

    let cancelled = false;
    setLoading(true);
    subscriptionsApi.getFollowing({ take: 50 })
      .then((res) => {
        if (!cancelled) setSuggestions(extractFollowingFromResponse(res));
      })
      .catch(() => {
        if (!cancelled) setSuggestions([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      return undefined;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setLoading(true);
      usersApi.search({ q: trimmed })
        .then((res) => {
          if (!cancelled) setResults(extractUsersFromSearchResponse(res));
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, query]);

  useEscapeClose(isOpen && Boolean(storyId), onClose);

  if (!isOpen || !storyId) return null;

  const visibleUsers = query.trim() ? results : suggestions;
  const selectedUsers = [...selected.values()];
  const mediaType = getStoryMediaType(story);
  const storyText = story?.text || "";
  const storyUrl = `${window.location.origin}/stories/${encodeURIComponent(storyId)}`;
  const shareText = storyText || "LunMeYo story";
  const storyAuthor = story?.author || story?.user || {};

  const toggleUser = (user) => {
    if (!user?.id) return;
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(user.id)) next.delete(user.id);
      else next.set(user.id, user);
      return next;
    });
  };

  const handleSend = async () => {
    if (selectedUsers.length === 0 || sending) return;

    try {
      setSending(true);
      await Promise.all(selectedUsers.map(async (user) => {
        const conversation = await conversationsApi.create(user.id);
        const conversationId = conversation?.id || conversation?._id;
        if (!conversationId) return;

        const storyMarker = encodeStoryShareMarker({
          storyId,
          mediaType,
          text: storyText,
          author: {
            id: storyAuthor?.id || storyAuthor?._id || story?.authorId || story?.userId,
            username: storyAuthor?.username || storyAuthor?.nick || storyAuthor?.nickname || "",
            name: getAuthorName(storyAuthor),
            firstName: storyAuthor?.firstName || storyAuthor?.first_name || "",
            lastName: storyAuthor?.lastName || storyAuthor?.last_name || "",
          },
        });
        const composedText = [
          storyMarker,
          message.trim(),
        ].filter(Boolean).join("\n");

        await conversationsApi.sendMessage(conversationId, {
          type: "TEXT",
          text: composedText || undefined,
        });
      }));
      toast.success(i18n.t("storyViewerUi.sent"));
      onClose?.();
    } catch (error) {
      console.error("[story-share] failed", error);
      toast.error(getApiErrorMessage(error) || i18n.t("storyViewerUi.sendError"));
    } finally {
      setSending(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(storyUrl);
      toast.success(i18n.t("storyViewerUi.linkCopied"));
    } catch {
      toast.error(i18n.t("storyViewerUi.copyError"));
    }
  };

  const handleExternalProvider = (provider) => {
    switch (provider) {
      case "telegram":
        openExternalShareUrl(buildTelegramShareUrl(storyUrl, shareText));
        break;
      case "whatsapp":
        openExternalShareUrl(buildWhatsAppShareUrl(storyUrl, shareText));
        break;
      case "facebook":
        openExternalShareUrl(buildFacebookShareUrl(storyUrl));
        break;
      case "twitter":
        openExternalShareUrl(buildTwitterShareUrl(storyUrl, shareText));
        break;
      case "instagram":
        handleCopyLink();
        break;
      default:
        break;
    }
  };

  return (
    <div className="storyShareModal" role="presentation" onClick={onClose}>
      <div className="storyShareModal__dialog" role="dialog" aria-modal="true" aria-label={i18n.t("stories.share")} onClick={(e) => e.stopPropagation()}>
        <input
          type="search"
          className="storyShareModal__search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={i18n.t("common.search")}
        />
        <div className="storyShareModal__list">
          {loading ? <p>{i18n.t("common.loading")}</p> : null}
          {!loading && visibleUsers.length === 0 ? <p className="storyShareModal_noUsers">{i18n.t("storyViewerUi.noUsers")}</p> : null}
          {visibleUsers.map((user) => {
            const isSelected = selected.has(user.id);
            return (
              <button
                type="button"
                key={user.id}
                className={`storyShareModal__user ${isSelected ? "is-selected" : ""}`}
                onClick={() => toggleUser(user)}
              >
                <span className="storyShareModal__avatarRing">
                  <img src={user.avatarUrl || user.avatar || profileIcons.userStory} alt="" />
                </span>
                <span>{recipientDisplayName(user)}</span>
                <b>{isSelected ? "✓" : ""}</b>
              </button>
            );
          })}
        </div>
        <textarea
          className="storyShareModal__message"
          rows={2}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={i18n.t("storyViewerUi.message")}
        />
        <button
          type="button"
          className="storyShareModal__send"
          disabled={selectedUsers.length === 0 || sending}
          onClick={handleSend}
        >
          {sending ? i18n.t("live.sending") : i18n.t("common.send")}
        </button>
        <div className="storyShareModal__social" aria-label={translation.t("uiText.share_story")}>
          {STORY_SHARE_PROVIDERS.map((provider) => (
            <button
              type="button"
              key={provider.id}
              className="storyShareModal__socialBtn"
              onClick={() => handleExternalProvider(provider.id)}
              title={provider.label}
              aria-label={provider.label}
            >
              <span className="storyShareModal__socialIcon">
                <img src={provider.icon} alt="" />
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function StoryViewerModal({
  isOpen,
  groups = [],
  initialGroupIndex = 0,
  initialStoryIndex = 0,
  currentUserId,
  readOnly = false,
  onClose,
  onViewed,
  onDeleteStory,
  onOpenProfile,
  onReactionChange,
  onFollowingChange,
  onBlockedAuthor,
}) {
  const [groupIndex, setGroupIndex] = useState(initialGroupIndex);
  const [storyIndex, setStoryIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(DEFAULT_DURATION);
  const [mediaOrientation, setMediaOrientation] = useState("unknown");
  const [storyViews, setStoryViews] = useState([]);
  const [storyViewsCount, setStoryViewsCount] = useState(null);
  const [storyViewsLoading, setStoryViewsLoading] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [selectedReaction, setSelectedReaction] = useState(null);
  const [isReactionSaving, setIsReactionSaving] = useState(false);
  const [isReplySending, setIsReplySending] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [analytics, setAnalytics] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [analyticsTab, setAnalyticsTab] = useState("views");
  const [selectedStatsUser, setSelectedStatsUser] = useState(null);
  const [isStoryUploadOpen, setIsStoryUploadOpen] = useState(false);
  const [isStoryShareOpen, setIsStoryShareOpen] = useState(false);
  const [blockConfirmUser, setBlockConfirmUser] = useState(null);
  const [blockedUserIds, setBlockedUserIds] = useState(() => new Set());
  const [followingByAuthorId, setFollowingByAuthorId] = useState(() => new Map());
  const [followLoading, setFollowLoading] = useState(false);
  const [isHoldPaused, setIsHoldPaused] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0, ready: false });
  const menuButtonRef = useRef(null);
  const popupRef = useRef(null);
  const { t } = useTranslation();
  useStoriesOverlayLock(isOpen);

  const isUserBlocked = (userId) =>
    blockedUserIds.has(String(userId ?? ""));

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;

    usersApi.getBlockedUsers()
      .then((response) => {
        if (cancelled) return;

        const ids = extractBlockedUsers(response)
          .map(getBlockedUserId)
          .filter(Boolean)
          .map(String);

        setBlockedUserIds(new Set(ids));
      })
      .catch((error) => {
        console.error("[blocked-users] failed", error?.response?.data || error);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const navigate = useNavigate();
  const location = useLocation();

  const videoRef = useRef(null);
  const viewedRef = useRef(new Set());
  const onCloseRef = useRef(onClose);
  const onViewedRef = useRef(onViewed);
  const onReactionChangeRef = useRef(onReactionChange);
  const groupIndexRef = useRef(groupIndex);
  const storyIndexRef = useRef(storyIndex);
  const progressStartedRef = useRef(false);
  const wasOpenRef = useRef(false);
  const pendingCloseRef = useRef(false);
  const locationPathRef = useRef(null);
  const followingMutationVersionRef = useRef(new Map());
  const holdRef = useRef({
    timer: null,
    holding: false,
    suppressTap: false,
    pointerId: null,
  });

  onCloseRef.current = onClose;
  onViewedRef.current = onViewed;
  onReactionChangeRef.current = onReactionChange;
  groupIndexRef.current = groupIndex;
  storyIndexRef.current = storyIndex;

  const scheduleAfterRender = useCallback((callback) => {
    window.queueMicrotask(() => {
      callback?.();
    });
  }, []);

  const requestClose = useCallback(() => {
    if (pendingCloseRef.current) return;
    pendingCloseRef.current = true;
    scheduleAfterRender(() => {
      pendingCloseRef.current = false;
      onCloseRef.current?.();
    });
  }, [scheduleAfterRender]);

  const closeStoryOverlays = useCallback(() => {
    setAnalyticsOpen(false);
    setSelectedStatsUser(null);
    setIsStoryUploadOpen(false);
    setIsStoryShareOpen(false);
    setIsMenuOpen(false);
    requestClose();
  }, [requestClose]);

  const safeGroups = useMemo(() => {
    const list = Array.isArray(groups) ? groups : [];
    return list.map((group) => ({
      ...group,
      stories: sortStoriesOldToNew(Array.isArray(group?.stories) ? group.stories : []),
    }));
  }, [groups]);

  const currentGroup = safeGroups[groupIndex];
  const stories = Array.isArray(currentGroup?.stories) ? currentGroup.stories : [];
  const currentStory = stories[storyIndex];

  const storyId = getStoryId(currentStory);
  const currentStoryReactionValue =
    currentStory?.myReaction ??
    currentStory?.reactionByMe ??
    currentStory?.viewerReaction ??
    null;
  const currentStoryReaction = currentStoryReactionValue
    ? String(
        getReactionType(currentStoryReactionValue, currentStoryReactionValue) || "",
      ).toUpperCase() || null
    : null;
  const mediaUrl = getStoryMediaUrl(currentStory);
  const mediaType = getStoryMediaType(currentStory);
  const author = currentGroup?.author || currentStory?.author;
  const authorAvatar = author?.avatarUrl || author?.avatar || profileIcons.userStory;
  const isOwnStory =
    String(author?.id ?? currentStory?.authorId ?? "") === String(currentUserId ?? "");
  const authorId = author?.id ?? currentStory?.authorId ?? currentStory?.userId;
  const initialFollowingAuthor = getInitialFollowingState(author, currentStory, currentGroup);
  const isFollowingAuthor = authorId && followingByAuthorId.has(String(authorId))
    ? followingByAuthorId.get(String(authorId))
    : initialFollowingAuthor;
  const isStoryPaused =
    analyticsOpen ||
    Boolean(selectedStatsUser) ||
    isStoryShareOpen ||
    isStoryUploadOpen ||
    isHoldPaused ||
    isMenuOpen ||
    isDeleteConfirmOpen;

  useLayoutEffect(() => {
    if (!isMenuOpen) {
      setMenuPosition({ top: 0, left: 0, ready: false });
      return undefined;
    }

    const placeMenu = () => {
      const button = menuButtonRef.current?.getBoundingClientRect();
      const menu = popupRef.current;
      if (!button || !menu) return;

      const pad = 8;
      const width = menu.offsetWidth;
      const height = menu.offsetHeight;
      const viewportW = window.innerWidth;
      const viewportH = window.innerHeight;

      let top = button.bottom + 8;
      let left = button.right - width;

      if (top + height > viewportH - pad) {
        top = button.top - height - 8;
      }
      if (left + width > viewportW - pad) {
        left = viewportW - width - pad;
      }
      if (left < pad) left = pad;
      if (top < pad) top = pad;
      if (top + height > viewportH - pad) {
        top = Math.max(pad, viewportH - height - pad);
      }

      setMenuPosition({ top, left, ready: true });
    };

    placeMenu();
    window.addEventListener("resize", placeMenu);
    window.addEventListener("orientationchange", placeMenu);
    return () => {
      window.removeEventListener("resize", placeMenu);
      window.removeEventListener("orientationchange", placeMenu);
    };
  }, [isMenuOpen, isOwnStory]);

  useEffect(() => {
    if (!isOpen || isOwnStory || !authorId) return undefined;

    let cancelled = false;
    const key = String(authorId);
    const requestVersion = followingMutationVersionRef.current.get(key) || 0;
    subscriptionsApi.getFollowing({ take: 200 })
      .then((response) => {
        if (
          cancelled ||
          (followingMutationVersionRef.current.get(key) || 0) !== requestVersion
        ) return;

        const items = extractFollowingFromResponse(response);
        const isFollowing = items.some((item) =>
          String(item?.id ?? item?._id ?? item?.userId ?? "") === String(authorId)
        );

        setFollowingByAuthorId((prev) => {
          const updated = new Map(prev);
          updated.set(key, isFollowing);
          return updated;
        });
      })
      .catch((error) => {
        console.error("[story-following-state] failed", error?.response?.data || error);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, isOwnStory, authorId]);

  const handleOpenAuthorProfile = () => {
    const username = author?.username || author?.nick || author?.nickname;
    const profilePath = isOwnStory
      ? "/profile"
      : username
        ? `/profile/${encodeURIComponent(String(username).replace(/^@/, ""))}`
        : null;

    if (!profilePath && !onOpenProfile) return;

    requestClose();
    scheduleAfterRender(() => {
      if (!isOwnStory && username && onOpenProfile) {
        onOpenProfile(username);
        return;
      }
      if (profilePath) navigate(profilePath);
    });
  };

  const handleToggleFollowAuthor = async () => {
    if (readOnly) return;
    if (!authorId || followLoading) return;

    const key = String(authorId);
    const previous = Boolean(isFollowingAuthor);
    const next = !previous;
    followingMutationVersionRef.current.set(
      key,
      (followingMutationVersionRef.current.get(key) || 0) + 1,
    );

    setFollowLoading(true);
    setFollowingByAuthorId((prev) => {
      const updated = new Map(prev);
      updated.set(key, next);
      return updated;
    });
    onFollowingChange?.(authorId, next);

    try {
      if (next) await subscriptionsApi.subscribe(authorId);
      else await subscriptionsApi.unsubscribe(authorId);
    } catch (error) {
      setFollowingByAuthorId((prev) => {
        const updated = new Map(prev);
        updated.set(key, previous);
        return updated;
      });
      onFollowingChange?.(authorId, previous);
      console.error("[story-follow] failed", error?.response?.data || error);
      toast.error(i18n.t("storyViewerUi.followError"));
    } finally {
      setFollowLoading(false);
    }
  };

  const handleSaveStoryMedia = async () => {
    if (!mediaUrl) return;

    try {
      const response = await fetch(mediaUrl);
      const blob = await response.blob();

      const extension =
        mediaType === "video"
          ? "mp4"
          : blob.type?.split("/")?.[1] || "jpg";

      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = blobUrl;
      link.download = `lunmeyo-story-${storyId || Date.now()}.${extension}`;
      document.body.appendChild(link);
      link.click();
      link.remove();

      URL.revokeObjectURL(blobUrl);
    } catch (error) {
      console.error("Save story media failed", error);

      window.open(mediaUrl, "_blank", "noopener,noreferrer");
    }
  };

  const hasStories = safeGroups.length > 0 && stories.length > 0 && currentStory;
  const setMediaSize = (width, height) => {
    if (!width || !height) {
      setMediaOrientation("unknown");
      return;
    }

    setMediaOrientation(width > height ? "landscape" : "portrait");
  };

  const goNext = useCallback(() => {
    setProgress(0);
    setDuration(DEFAULT_DURATION);
    progressStartedRef.current = false;

    const currentGroupIndex = groupIndexRef.current;
    const currentStoryIndex = storyIndexRef.current;
    const currentStories = Array.isArray(safeGroups[currentGroupIndex]?.stories)
      ? safeGroups[currentGroupIndex].stories
      : [];

    if (currentStoryIndex < currentStories.length - 1) {
      setStoryIndex(currentStoryIndex + 1);
      return;
    }

    if (currentGroupIndex < safeGroups.length - 1) {
      setGroupIndex(currentGroupIndex + 1);
      setStoryIndex(0);
      return;
    }

    requestClose();
  }, [safeGroups, requestClose]);

  const clearHoldTimer = useCallback(() => {
    if (holdRef.current.timer) {
      window.clearTimeout(holdRef.current.timer);
      holdRef.current.timer = null;
    }
  }, []);

  const stopHoldPause = useCallback(() => {
    clearHoldTimer();
    const wasHolding = holdRef.current.holding;
    holdRef.current.holding = false;
    holdRef.current.pointerId = null;
    if (wasHolding) {
      holdRef.current.suppressTap = true;
      setIsHoldPaused(false);
    }
    return wasHolding;
  }, [clearHoldTimer]);

  const isHoldIgnoreTarget = (target) =>
    Boolean(
      target?.closest?.(
        "button, a, input, textarea, select, .storyViewer__actions, .storyViewer__popup, .storyViewer__menuOverlay, .storyBlockConfirm",
      ),
    );

  const handleStagePointerDown = (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (isHoldIgnoreTarget(event.target)) return;

    holdRef.current.pointerId = event.pointerId;
    holdRef.current.holding = false;
    holdRef.current.suppressTap = false;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    event.preventDefault();
    clearHoldTimer();
    holdRef.current.timer = window.setTimeout(() => {
      holdRef.current.holding = true;
      holdRef.current.suppressTap = true;
      setIsHoldPaused(true);
    }, HOLD_PAUSE_MS);
  };

  const handleStagePointerUp = (event) => {
    if (
      holdRef.current.pointerId != null &&
      event.pointerId !== holdRef.current.pointerId
    ) {
      return;
    }

    const suppressTap = holdRef.current.suppressTap;
    const wasHolding = stopHoldPause();
    event.currentTarget.releasePointerCapture?.(event.pointerId);

    if (wasHolding || suppressTap) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    if (isHoldIgnoreTarget(event.target)) return;

    const rect = event.currentTarget.getBoundingClientRect();
    if (event.clientX - rect.left < rect.width / 2) goPrev();
    else goNext();
  };

  const handleStagePointerCancel = () => {
    stopHoldPause();
  };

  const handleStageClick = (event) => {
    if (!holdRef.current.suppressTap) return;
    event.preventDefault();
    event.stopPropagation();
    holdRef.current.suppressTap = false;
  };

  useEffect(() => {
    const endHold = (event) => {
      if (holdRef.current.pointerId == null) return;
      if (event.pointerId !== holdRef.current.pointerId) return;
      if (!holdRef.current.holding && !holdRef.current.timer) return;
      stopHoldPause();
    };

    window.addEventListener("pointerup", endHold);
    window.addEventListener("pointercancel", endHold);
    return () => {
      window.removeEventListener("pointerup", endHold);
      window.removeEventListener("pointercancel", endHold);
    };
  }, [stopHoldPause]);

  const goPrev = useCallback(() => {
    setProgress(0);
    setDuration(DEFAULT_DURATION);
    progressStartedRef.current = false;

    const currentGroupIndex = groupIndexRef.current;
    const currentStoryIndex = storyIndexRef.current;

    if (currentStoryIndex > 0) {
      setStoryIndex(currentStoryIndex - 1);
      return;
    }

    if (currentGroupIndex > 0) {
      const prevGroup = safeGroups[currentGroupIndex - 1];
      const prevStories = Array.isArray(prevGroup?.stories) ? prevGroup.stories : [];
      setGroupIndex(currentGroupIndex - 1);
      setStoryIndex(Math.max(prevStories.length - 1, 0));
    }
  }, [safeGroups]);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      const nextGroupIndex = initialGroupIndex || 0;
      const originalStories = Array.isArray(groups?.[nextGroupIndex]?.stories)
        ? groups[nextGroupIndex].stories
        : [];
      const initialStory = originalStories[initialStoryIndex || 0];
      const initialStoryId = getStoryId(initialStory);
      const sortedStories = safeGroups[nextGroupIndex]?.stories || [];
      const nextStoryIndex = initialStoryId
        ? sortedStories.findIndex((story) => String(getStoryId(story)) === String(initialStoryId))
        : -1;

      setGroupIndex(nextGroupIndex);
      setStoryIndex(nextStoryIndex >= 0 ? nextStoryIndex : initialStoryIndex || 0);
      setProgress(0);
      setDuration(DEFAULT_DURATION);
      progressStartedRef.current = false;
      pendingCloseRef.current = false;
    }

    if (!isOpen && wasOpenRef.current) {
      setProgress(0);
      setDuration(DEFAULT_DURATION);
      progressStartedRef.current = false;
      pendingCloseRef.current = false;
    }

    wasOpenRef.current = isOpen;
  }, [isOpen, initialGroupIndex, initialStoryIndex, groups, safeGroups]);

  useEffect(() => {
    if (!isOpen) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      locationPathRef.current = location.pathname;
      return;
    }

    if (locationPathRef.current === null) {
      locationPathRef.current = location.pathname;
      return;
    }

    if (locationPathRef.current !== location.pathname) {
      locationPathRef.current = location.pathname;
      closeStoryOverlays();
    }
  }, [isOpen, location.pathname, closeStoryOverlays]);

  useEffect(() => {
    if (!isOpen) return;

    const handleCloseStoryOverlays = () => {
      closeStoryOverlays();
    };

    window.addEventListener(
      "closeStoryOverlays",
      handleCloseStoryOverlays
    );

    return () => {
      window.removeEventListener(
        "closeStoryOverlays",
        handleCloseStoryOverlays
      );
    };
  }, [isOpen, closeStoryOverlays]);

  useEffect(() => {
    if (!isOpen || !storyId || viewedRef.current.has(storyId)) return;
    if (readOnly) return;

    // Свои stories не отмечаем как просмотренные
    if (isOwnStory) return;

    viewedRef.current.add(storyId);

    storiesApi.markViewed(storyId)
      .then(() => {
        scheduleAfterRender(() => onViewedRef.current?.(storyId));
      })
      .catch((e) => {
        console.error("[story-view] failed", e);
      });
  }, [isOpen, storyId, isOwnStory, readOnly, scheduleAfterRender]);

  useEffect(() => {
    if (!isOpen || !storyId) return;

    let cancelled = false;

    const loadViews = async () => {
      // чужим stories просмотры не нужны
      if (!isOwnStory) {
        setStoryViews([]);
        setStoryViewsCount(null);
        return;
      }

      const cached = storyViewsCache.get(storyId);

      if (cached) {
        const cachedViews = Array.isArray(cached) ? cached : cached.views;
        setStoryViews(Array.isArray(cachedViews) ? cachedViews : []);
        setStoryViewsCount(Array.isArray(cached) ? cached.length : cached.count);
        return;
      }

      if (storyViewsRequests.has(storyId)) {
        const cachedFromPending = await storyViewsRequests.get(storyId);

        if (!cancelled) {
          const pendingViews = Array.isArray(cachedFromPending)
            ? cachedFromPending
            : cachedFromPending?.views;
          setStoryViews(Array.isArray(pendingViews) ? pendingViews : []);
          setStoryViewsCount(Array.isArray(cachedFromPending) ? cachedFromPending.length : cachedFromPending?.count);
        }

        return;
      }

      try {
        setStoryViewsLoading(true);

        const request = storiesApi.getViews(storyId).then((response) => {
          const rawList = extractStoryViewsList(response);
          const views = rawList.map(normalizeStoryViewUser).filter(Boolean);
          return {
            views,
            count: extractStoryViewsCount(response, views),
          };
        });

        storyViewsRequests.set(storyId, request);

        const viewsPayload = await request;

        if (cancelled) return;

        storyViewsCache.set(storyId, viewsPayload);
        storyViewsRequests.delete(storyId);

        setStoryViews(viewsPayload.views);
        setStoryViewsCount(viewsPayload.count);
      } catch (e) {
        storyViewsRequests.delete(storyId);
        if (!cancelled) {
          const fallbackViews = Array.isArray(currentStory?.views)
            ? currentStory.views
            : Array.isArray(currentStory?.viewers)
              ? currentStory.viewers
              : Array.isArray(currentStory?.viewedBy)
                ? currentStory.viewedBy
                : [];

          const normalizedFallbackViews = fallbackViews.map(normalizeStoryViewUser).filter(Boolean);
          setStoryViews(normalizedFallbackViews);
          setStoryViewsCount(getStoryViewsCount(currentStory, normalizedFallbackViews));
        }
      } finally {
        if (!cancelled) setStoryViewsLoading(false);
      }
    };

    loadViews();

    return () => {
      cancelled = true;
    };
  }, [isOpen, storyId, isOwnStory, currentStory]);

  useEffect(() => {
    if (!isOpen || !hasStories || isStoryPaused) return undefined;

    const stepMs = 50;
    const interval = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + (stepMs / duration) * 100;
        if (next > 0 && next < 100) {
          progressStartedRef.current = true;
        }
        return Math.min(next, 100);
      });
    }, stepMs);

    return () => window.clearInterval(interval);
  }, [isOpen, hasStories, duration, storyId, isStoryPaused]);

  useEffect(() => {
    const video = videoRef.current;
    const audioNodes = document.querySelectorAll(".storyViewer audio");

    if (isStoryPaused) {
      video?.pause?.();
      audioNodes.forEach((node) => node.pause?.());
      return;
    }

    if (mediaType === "video") {
      video?.play?.().catch(() => {});
    }
    audioNodes.forEach((node) => node.play?.().catch(() => {}));
  }, [isStoryPaused, mediaType, storyId]);

  // The keyboard counterpart of a tap on the left or right half of the story.
  useEffect(() => {
    if (!isOpen || !hasStories || isStoryPaused) return undefined;
    const onKeyDown = (event) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target.closest?.('input, textarea, select, video, [contenteditable="true"]')) return;
      if (event.key === "ArrowRight") goNext();
      if (event.key === "ArrowLeft") goPrev();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, hasStories, isStoryPaused, goNext, goPrev]);

  useEffect(() => {
    if (!isOpen || !hasStories || progress < 100) return undefined;
    if (!progressStartedRef.current) return undefined;

    const timer = window.setTimeout(() => {
      progressStartedRef.current = false;
      goNext();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [progress, isOpen, hasStories, goNext]);

  useEffect(() => {
    if (!isOpen || !storyId) return;
    progressStartedRef.current = false;
    setProgress(0);
    setDuration(DEFAULT_DURATION);
    setIsHoldPaused(false);
    clearHoldTimer();
    holdRef.current.holding = false;
    holdRef.current.suppressTap = false;
    holdRef.current.pointerId = null;
    setIsDeleteConfirmOpen(false);
  }, [isOpen, storyId, clearHoldTimer]);

  useEffect(() => {
    if (!isOpen || !storyId) return;

    setSelectedReaction(currentStoryReaction);
    setAnalytics(null);
    setAnalyticsTab("views");
    setSelectedStatsUser(null);
  }, [isOpen, storyId, currentStoryReaction]);

  const loadAnalytics = useCallback(async () => {
    if (!storyId || !isOwnStory) return;

    try {
      setAnalyticsLoading(true);
      const [analyticsResponse, reactionsResponse] = await Promise.all([
        storiesApi.getAnalytics(storyId),
        storiesApi.getReactions(storyId).catch(() => null),
      ]);

      const analyticsData = analyticsResponse?.data || analyticsResponse || {};
      const reactionsList = extractStoryReactionsList(reactionsResponse);

      setAnalytics({
        ...analyticsData,
        reactions: reactionsList,
      });
    } catch (error) {
      console.error("[story-analytics] failed", error);
      toast.error(i18n.t("storyViewerUi.analyticsError"));
    } finally {
      setAnalyticsLoading(false);
    }
  }, [isOwnStory, storyId]);

  useEffect(() => {
    if (!analyticsOpen || !storyId || !isOwnStory) return;
    loadAnalytics();
  }, [analyticsOpen, storyId, isOwnStory, loadAnalytics]);

  useEffect(() => {
    if (!isOpen || !storyId || !isOwnStory || analyticsOpen) return;

    let cancelled = false;

    storiesApi.getAnalytics(storyId)
      .then((response) => {
        if (!cancelled) setAnalytics(response?.data || response || {});
      })
      .catch((error) => {
        console.error("[story-analytics-preview] failed", error);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, storyId, isOwnStory, analyticsOpen]);

  const handleOpenAnalytics = async () => {
    if (readOnly) return;
    if (!storyId || !isOwnStory) return;

    setAnalyticsOpen(true);
    setAnalyticsTab("views");
    setSelectedStatsUser(null);
    loadAnalytics();
  };

  const handleSelectStatsStory = (nextStoryIndex) => {
    if (nextStoryIndex === storyIndex) {
      setSelectedStatsUser(null);
      setAnalyticsOpen(false);
      return;
    }

    setStoryIndex(nextStoryIndex);
    setProgress(0);
    setDuration(DEFAULT_DURATION);
    setAnalytics(null);
    setAnalyticsTab("views");
    setSelectedStatsUser(null);
    progressStartedRef.current = false;
  };

  const handleOpenStoryUpload = () => {
    if (readOnly) return;
    setSelectedStatsUser(null);
    setIsStoryUploadOpen(true);
  };

  const handleStoryCreatedFromAnalytics = (createdStory) => {
    const story = createdStory?.data || createdStory?.story || createdStory;

    setIsStoryUploadOpen(false);

    if (!story) return;

    const nextStories = [...stories, story];
    const nextIndex = nextStories.length - 1;

    if (safeGroups[groupIndex]) {
      safeGroups[groupIndex].stories = nextStories;
    }

    setStoryIndex(nextIndex);
    setAnalytics(null);
    setAnalyticsTab("views");
    setSelectedStatsUser(null);
    setProgress(0);
    setDuration(DEFAULT_DURATION);
    progressStartedRef.current = false;
  };

  const handleStatsUserMessage = async () => {
    const participantId = selectedStatsUser?.id;
    if (!participantId) return;

    try {
      const conversation = await conversationsApi.create(participantId);
      setSelectedStatsUser(null);
      setAnalyticsOpen(false);
      requestClose();

      if (conversation?.id) {
        scheduleAfterRender(() => navigate(`/messages/${conversation.id}`));
      }
    } catch (error) {
      console.error("[story-stats-message] failed", error);
      toast.error(getApiErrorMessage(error) || i18n.t("storyViewerUi.chatError"));
    }
  };

  const handleStatsUserProfile = () => {
    const userId = selectedStatsUser?.id;

    if (isUserBlocked(userId)) {
      toast.info(i18n.t("storyViewerUi.unblockFirst"));
      return;
    }

    const handle = selectedStatsUser?.username || selectedStatsUser?.id;
    setSelectedStatsUser(null);
    setAnalyticsOpen(false);

    if (handle) {
      requestClose();
      scheduleAfterRender(() => {
        if (onOpenProfile) onOpenProfile(handle);
        else navigate(`/profile/${handle}`);
      });
    }
  };

  const handleStatsUserReport = () => {
    toast.info(i18n.t("storyViewerUi.reportUnavailable"));
  };

  // const handleStatsUserReport = async () => {
  //   if (!storyId) return;

  //   const reason = window.prompt("Причина жалобы");

  //   if (!reason?.trim()) return;

  //   try {
  //     await storiesApi.reportStory(storyId, reason.trim());

  //     setSelectedStatsUser(null);
  //     toast.success("Жалобу отправлено");
  //   } catch (error) {
  //     console.error("[story-stats-report-story] failed", error?.response?.data || error);
  //     toast.error(error?.response?.data?.message || "Не удалось отправить жалобу");
  //   }
  // };



  const handleStatsUserBlock = async () => {
    const userId = selectedStatsUser?.id;
    if (!userId) return;

    setBlockConfirmUser({
      id: userId,
      name: getUserDisplayName(selectedStatsUser),
      source: "analytics",
    });
  };

  const handleStatsUserUnblock = async () => {
    const userId = selectedStatsUser?.id;
    if (!userId) return;

    try {
      await usersApi.unblockUser(userId);

      setBlockedUserIds((prev) => {
        const next = new Set(prev);
        next.delete(String(userId));
        return next;
      });

      toast.success(i18n.t("storyViewerUi.unblocked"));
    } catch (error) {
      console.error("[story-unblock-user] failed", error?.response?.data || error);
      toast.error(error?.response?.data?.message || i18n.t("storyViewerUi.unblockError"));
    }
  };

  const handleReactionClick = async (reactionType) => {
    if (readOnly) return;
    if (!storyId || isOwnStory || isReactionSaving) return;

    const previousReaction = selectedReaction;
    const nextReaction = previousReaction === reactionType ? null : reactionType;

    try {
      setIsReactionSaving(true);

      setSelectedReaction(nextReaction);
      scheduleAfterRender(() =>
        onReactionChangeRef.current?.(storyId, nextReaction),
      );

      if (!nextReaction) {
        await storiesApi.deleteReaction(storyId);
        return;
      }

      await storiesApi.setReaction(storyId, nextReaction);
    } catch (error) {
      console.error("[story-reaction] failed", error);

      setSelectedReaction(previousReaction);
      scheduleAfterRender(() =>
        onReactionChangeRef.current?.(storyId, previousReaction),
      );
      toast.error(getApiErrorMessage(error) || i18n.t("storyViewerUi.reactionError"));
    } finally {
      setIsReactionSaving(false);
    }
  };

  const handleSendStoryReply = async () => {
    const message = replyText.trim();

    if (readOnly) return;
    if (!storyId || isOwnStory || !message || isReplySending) return;

    try {
      setIsReplySending(true);

      await storiesApi.reply(storyId, message);

      setReplyText("");

      toast.success(i18n.t("storyViewerUi.replySent"));
    } catch (error) {
      toast.error(getApiErrorMessage(error) || i18n.t("storyViewerUi.replyError"));
      console.error("[story-reply] failed", error);
    } finally {
      setIsReplySending(false);
    }
  };

  const handleConfirmBlockUser = async () => {
    if (readOnly) return;
    const userId = blockConfirmUser?.id;

    if (!userId) return;

    try {
      await usersApi.blockUser(userId);

      setBlockedUserIds((prev) => {
        const next = new Set(prev);
        next.add(String(userId));
        return next;
      });

      if (blockConfirmUser?.source === "analytics") {
        setBlockConfirmUser(null);
        toast.success(i18n.t("storyViewerUi.blocked"));
        return;
      }

      toast.success(i18n.t("storyViewerUi.blocked"));

      setBlockConfirmUser(null);
      setIsMenuOpen(false);
      setSelectedStatsUser(null);
      setAnalyticsOpen(false);

      onBlockedAuthor?.(userId);

      requestClose();
    } catch (error) {
      console.error("[story-block-user] failed", error);
      toast.error(i18n.t("storyViewerUi.blockError"));
    }
  };

  const handleVisitorMenuAction = async (action) => {
    if (readOnly) return;
    if (!storyId || isOwnStory) return;

    try {
      if (action === "mute") {
        if (!authorId) return;
        await storiesApi.muteAuthor(authorId);
        toast.success(i18n.t("storyViewerUi.hidden"));
        setIsMenuOpen(false);
        requestClose();
        return;
      }

      if (action === "interesting") {
        await storiesApi.markInteresting(storyId);
        toast.success(i18n.t("storyViewerUi.feedback"));
      }

      if (action === "not-interesting") {
        await storiesApi.markNotInteresting(storyId);
        toast.success(i18n.t("storyViewerUi.lessLikeThis"));
      }

      if (action === "report") {
        const reason = window.prompt(i18n.t("storyViewerUi.reportReason"));

        if (!reason?.trim()) return;

        if (reason.trim().length < 3) {
          toast.error(i18n.t("storyViewerUi.reasonTooShort"));
          return;
        }

        await storiesApi.reportStory(storyId, reason.trim());
        toast.success(i18n.t("live.reportSent"));
      }

      setIsMenuOpen(false);
    } catch (error) {
      console.error("[story-menu-action] failed", error?.response?.data || error);
      toast.error(error?.response?.data?.message || i18n.t("storyViewerUi.actionError"));
    }
  };

  function extractBlockedUsers(response) {
    if (!response) return [];
    if (Array.isArray(response)) return response;
    if (Array.isArray(response.items)) return response.items;
    if (Array.isArray(response.users)) return response.users;
    if (Array.isArray(response.blockedUsers)) return response.blockedUsers;
    if (Array.isArray(response.data)) return response.data;
    if (Array.isArray(response.data?.items)) return response.data.items;
    if (Array.isArray(response.data?.users)) return response.data.users;
    if (Array.isArray(response.data?.blockedUsers)) return response.data.blockedUsers;
    return [];
  }

  function getBlockedUserId(item) {
    return (
      item?.blockedUser?.id ||
      item?.blockedUser?._id ||
      item?.user?.id ||
      item?.user?._id ||
      item?.blockedUserId ||
      item?.userId ||
      item?.id ||
      item?._id ||
      null
    );
  }

  const progressBars = useMemo(() => {
    return stories.map((story, index) => {
      if (index < storyIndex) return 100;
      if (index > storyIndex) return 0;
      return progress;
    });
  }, [stories, storyIndex, progress]);

  const currentStoryViewers = useMemo(() => {
    const candidates = [
      storyViews,
      analytics?.viewersPreview,
      analytics?.viewers,
      currentStory?.viewersPreview,
      currentStory?.viewers,
      currentStory?.views,
      currentStory?.viewedBy,
    ];

    return candidates
      .find((value) => Array.isArray(value) && value.length > 0)
      ?.map(normalizeStoryViewUser)
      .filter(Boolean) || [];
  }, [analytics, currentStory, storyViews]);

  const storyViewersOnly = currentStoryViewers.filter(
    (viewer) => String(viewer?.id ?? "") !== String(author?.id ?? "")
  );

  const viewsCount = Math.max(
    getStoryViewsCount(currentStory, storyViewersOnly),
    Number(storyViewsCount ?? 0),
    Number(analytics?.viewsCount ?? 0),
  );
  useEscapeClose(isOpen && hasStories, closeStoryOverlays);
  useEscapeClose(isOpen && isMenuOpen, () => setIsMenuOpen(false));
  useEscapeClose(isOpen && isDeleteConfirmOpen, () => setIsDeleteConfirmOpen(false));
  useEscapeClose(isOpen && Boolean(blockConfirmUser), () => setBlockConfirmUser(null));

  if (!isOpen || !hasStories) return null;

  return (
    <div className="storyViewer" role="dialog" aria-modal="true" aria-label={t("stories.viewerLabel")}>
      <div className="storyViewer__page">
        <div className="storyViewer__bgDots" aria-hidden="true" />

        <div
          className={`storyViewer__card ${isOwnStory ? "storyViewer__card--own" : "storyViewer__card--visitor"
            }${isHoldPaused ? " is-holding" : ""}`}
          onPointerDown={handleStagePointerDown}
          onPointerUp={handleStagePointerUp}
          onPointerCancel={handleStagePointerCancel}
          onLostPointerCapture={handleStagePointerCancel}
          onClick={handleStageClick}
          onContextMenu={(event) => event.preventDefault()}
        >
          <div className="storyViewer__progress">
            {progressBars.map((value, index) => (
              <div className="storyViewer__progressTrack" key={stories[index]?.id || index}>
                <span style={{ width: `${value}%` }} />
              </div>
            ))}
          </div>

          <div className="storyViewer__header">
          <button type="button" className="storyViewer__author" onClick={handleOpenAuthorProfile}>
            <img src={authorAvatar} alt="" />
            <div className="storyViewer__authorText">
              <div>
                <span className="storyViewer__authorName" title={getAuthorName(author)}>{getAuthorName(author)}</span>
                <span className="storyViewer__time">{getStoryTimeLabel(currentStory)}</span>
              </div>
              {/* <span className="storyViewer__music">♫ random music</span> */}
            </div>
          </button>

          {!readOnly && !isOwnStory && isFollowingAuthor === false && (
            <button
              type="button"
              className="storyViewer__followBtn"
              onClick={handleToggleFollowAuthor}
              disabled={!authorId || followLoading}
            >
              {i18n.t("storyViewerUi.follow")}
            </button>
          )}

          <div className="storyViewer__topRight">
            <button
              type="button"
              className="storyViewer__close"
              aria-label={t("common.close")}
              title={t("common.close")}
              onClick={closeStoryOverlays}
            >
              <LuX />
            </button>
            {!readOnly ? (
              <button
                ref={menuButtonRef}
                type="button"
                className="storyViewer__menu"
                aria-label={t("stories.more")}
                title={t("stories.more")}
                aria-haspopup="menu"
                aria-expanded={isMenuOpen}
                onClick={() => setIsMenuOpen((prev) => !prev)}
              >
                ⋮
              </button>
            ) : null}
          </div>

          </div>

          {isMenuOpen && !readOnly && !isOwnStory && (
            <>
              <div
                className="storyViewer__menuOverlay"
                onPointerDown={stopStoryGesture}
                onPointerUp={stopStoryGesture}
                onClick={() => setIsMenuOpen(false)}
              />

              <div
                ref={popupRef}
                className={`storyViewer__popup${menuPosition.ready ? " is-ready" : ""}`}
                style={{ top: menuPosition.top, left: menuPosition.left }}
                role="menu"
                onPointerDown={stopStoryGesture}
                onPointerUp={stopStoryGesture}
                onClick={stopStoryGesture}
              >
                <button
                  type="button"
                  className="storyViewer__popupItem"
                  role="menuitem"
                  onClick={() => handleVisitorMenuAction("mute")}
                >
                  <LuEyeOff {...STORY_MENU_ICON} />
                  <span>{i18n.t("storyViewerUi.hide")}</span>
                </button>
                <button
                  type="button"
                  className="storyViewer__popupItem"
                  role="menuitem"
                  onClick={() => handleVisitorMenuAction("interesting")}
                >
                  <LuThumbsUp {...STORY_MENU_ICON} />
                  <span>{i18n.t("storyViewerUi.interested")}</span>
                </button>
                <button
                  type="button"
                  className="storyViewer__popupItem"
                  role="menuitem"
                  onClick={() => handleVisitorMenuAction("not-interesting")}
                >
                  <LuThumbsDown {...STORY_MENU_ICON} />
                  <span>{i18n.t("storyViewerUi.notInterested")}</span>
                </button>
                <button
                  type="button"
                  className="storyViewer__popupItem"
                  role="menuitem"
                  onClick={() => handleVisitorMenuAction("report")}
                >
                  <LuFlag {...STORY_MENU_ICON} />
                  <span>{i18n.t("live.report")}</span>
                </button>
                <button
                  type="button"
                  className="storyViewer__popupItem"
                  role="menuitem"
                  onClick={() => {
                    setIsMenuOpen(false);
                    setBlockConfirmUser({
                      id: authorId,
                      name: getAuthorName(author),
                    });
                  }}
                >
                  <LuBan {...STORY_MENU_ICON} />
                  <span>{i18n.t("live.block")}</span>
                </button>
              </div>
            </>
          )}

          {isMenuOpen && !readOnly && isOwnStory && (
            <>
              <div
                className="storyViewer__menuOverlay"
                onPointerDown={stopStoryGesture}
                onPointerUp={stopStoryGesture}
                onClick={() => setIsMenuOpen(false)}
              />

              <div
                ref={popupRef}
                className={`storyViewer__popup storyViewer__popup--own${menuPosition.ready ? " is-ready" : ""}`}
                style={{ top: menuPosition.top, left: menuPosition.left }}
                role="menu"
                onPointerDown={stopStoryGesture}
                onPointerUp={stopStoryGesture}
                onClick={stopStoryGesture}
              >
                <button
                  type="button"
                  className="storyViewer__popupItem"
                  role="menuitem"
                  onClick={(event) => {
                    stopStoryGesture(event);
                    handleSaveStoryMedia();
                    setIsMenuOpen(false);
                  }}
                >
                  <LuDownload {...STORY_MENU_ICON} />
                  <span>{t("stories.saveMedia")}</span>
                </button>

                <button
                  type="button"
                  className="storyViewer__popupItem"
                  role="menuitem"
                  onClick={(event) => {
                    stopStoryGesture(event);
                    setIsMenuOpen(false);
                  }}
                >
                  <LuAtSign {...STORY_MENU_ICON} />
                  <span>{t("stories.mention")}</span>
                </button>

                <div className="storyViewer__popupDivider" role="separator" />

                <button
                  type="button"
                  className="storyViewer__popupItem storyViewer__popupItem--danger"
                  role="menuitem"
                  onClick={(event) => {
                    stopStoryGesture(event);
                    setIsMenuOpen(false);
                    setIsDeleteConfirmOpen(true);
                  }}
                >
                  <LuTrash2 {...STORY_MENU_ICON} />
                  <span>{t("stories.delete")}</span>
                </button>
              </div>
            </>
          )}

          <div className="storyViewer__tap storyViewer__tap--left" aria-hidden="true" />
          <div className="storyViewer__tap storyViewer__tap--right" aria-hidden="true" />

          <div className="storySafeMask storySafeMask--top" aria-hidden="true" />
          <div className="storySafeMask storySafeMask--bottom" aria-hidden="true" />

          <div className={`storyViewer__mediaWrap storyViewer__mediaWrap--${mediaOrientation}`}>
            {mediaType === "video" ? (
              <video
                ref={videoRef}
                src={mediaUrl}
                className="storyViewer__media"
                autoPlay
                muted
                playsInline
                onLoadedMetadata={(e) => {
                  const video = e.currentTarget;

                  setMediaSize(video.videoWidth, video.videoHeight);

                  const seconds = video.duration;
                  if (Number.isFinite(seconds) && seconds > 0) {
                    setDuration(Math.min(Math.max(seconds * 1000, 3000), 60000));
                  }
                }}
                onEnded={() => {
                  if (!isStoryPaused) goNext();
                }}
              />
            ) : (
              <StoryViewerPhoto
                mediaUrl={mediaUrl}
                className="storyViewer__media"
                onLoad={(e) => {
                  const img = e.currentTarget;
                  setMediaSize(img.naturalWidth, img.naturalHeight);
                }}
              />
            )}
          </div>

          {currentStory?.text && (
            <div className="storyViewer__caption">{currentStory.text}</div>
          )}
        </div>

        {isOwnStory && !readOnly ? (
          <>
            <div
              className="storyViewer__actions"
              onPointerDown={(event) => event.stopPropagation()}
              onPointerUp={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                className="storyViewer__action"
                onClick={handleOpenAnalytics}
                aria-label={t("stories.views")}
                title={t("stories.views")}
              >
                <LuEye {...STORY_ACTION_ICON} />
                <span className="storyViewer__viewsCount">
                  {storyViewsLoading ? "…" : viewsCount}
                </span>
              </button>

              <button
                type="button"
                className="storyViewer__action"
                onClick={() => setIsStoryShareOpen(true)}
                aria-label={t("stories.share")}
                title={t("stories.share")}
              >
                <LuSend {...STORY_ACTION_ICON} />
              </button>
            </div>
            {analyticsOpen ? (
              <StoryAnalyticsModal
                analytics={analytics}
                analyticsLoading={analyticsLoading}
                currentStory={currentStory}
                stories={stories}
                storyIndex={storyIndex}
                storyViewersOnly={storyViewersOnly}
                activeTab={analyticsTab}
                onTabChange={setAnalyticsTab}
                onRefresh={loadAnalytics}
                onAddStory={handleOpenStoryUpload}
                onSelectStory={handleSelectStatsStory}
                onSelectViewer={setSelectedStatsUser}
                onClose={() => {
                  setSelectedStatsUser(null);
                  setAnalyticsOpen(false);
                }}
              />
            ) : null}
            <StoryStatsUserSheet
              user={selectedStatsUser}
              onClose={() => setSelectedStatsUser(null)}
              onMessage={handleStatsUserMessage}
              onProfile={handleStatsUserProfile}
              onReport={handleStatsUserReport}
              onBlock={handleStatsUserBlock}
              onUnblock={handleStatsUserUnblock}
              isBlocked={isUserBlocked(selectedStatsUser?.id)}
            />
          </>
        ) : !readOnly ? (
          <div className="storyViewer__viewerReplyBar">
            <div className="storyViewer__messageWrap">
              <input
                type="text"
                className="storyViewer__messageInput"
                placeholder={i18n.t("storyViewerUi.reply")}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleSendStoryReply();
                  }
                }}
              />

              <button
                type="button"
                className="storyViewer__sendBtn storyViewer__shareBtn"
                onClick={() => setIsStoryShareOpen(true)}
                aria-label={t("stories.share")}
                title={t("stories.share")}
              >
                <LuSend {...STORY_ACTION_ICON} />
              </button>
            </div>

            <div className="storyViewer__reactions">
              {storyReactions.map((reaction) => (
                <button
                  key={reaction.id}
                  type="button"
                  className={`storyViewer__reactionBtn ${selectedReaction === reaction.id ? "storyViewer__reactionBtn--active" : ""
                    }`}
                  onClick={() => handleReactionClick(reaction.id)} disabled={isReactionSaving}
                  aria-label={reaction.emoji}
                  aria-pressed={selectedReaction === reaction.id}
                >
                  <span className="storyViewer__reactionEmoji" aria-hidden="true">{reaction.emoji}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {!readOnly ? (
      <>
      <StoryUploadModal
        isOpen={isStoryUploadOpen}
        onClose={() => setIsStoryUploadOpen(false)}
        onCreated={handleStoryCreatedFromAnalytics}
      />
      <StoryShareModal
        isOpen={isStoryShareOpen}
        story={currentStory ? { ...currentStory, author } : currentStory}
        onClose={() => setIsStoryShareOpen(false)}
      />
      </>
      ) : null}

      {!readOnly && isDeleteConfirmOpen && (
        <div className="storyBlockConfirm" role="dialog" aria-modal="true" aria-label={t("stories.delete")}>
          <div
            className="storyBlockConfirm__backdrop"
            onClick={() => setIsDeleteConfirmOpen(false)}
          />

          <div className="storyBlockConfirm__card">
            <p>{t("stories.deleteConfirm")}</p>

            <div className="storyBlockConfirm__actions">
              <button type="button" onClick={() => setIsDeleteConfirmOpen(false)}>
                {t("common.cancel")}
              </button>

              <button
                type="button"
                className="storyBlockConfirm__danger"
                onClick={() => {
                  setIsDeleteConfirmOpen(false);
                  onDeleteStory?.(storyId);
                }}
              >
                {t("stories.delete")}
              </button>
            </div>
          </div>
        </div>
      )}

      {!readOnly && blockConfirmUser && (
        <div className="storyBlockConfirm" role="dialog" aria-modal="true" aria-label={i18n.t("live.block")}>
          <div
            className="storyBlockConfirm__backdrop"
            onClick={() => setBlockConfirmUser(null)}
          />

          <div className="storyBlockConfirm__card">
            <p>{i18n.t("storyViewerUi.confirmBlock")}</p>

            <div className="storyBlockConfirm__actions">
              <button type="button" onClick={() => setBlockConfirmUser(null)}>
                {i18n.t("common.cancel")}
              </button>

              <button
                type="button"
                className="storyBlockConfirm__danger"
                onClick={handleConfirmBlockUser}
              >
                {i18n.t("live.block")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
