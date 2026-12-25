import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import profileIcons from "../../../../constants/profileIcons";
import { DEFAULT_AVATAR } from "../../../../constants/brand";
import ProfileVipFriendAvatar from "../ProfileVipFriendAvatar";
import {
  normalizeFriendListItem,
  getFriendRouteHandle,
} from "../../../../utils/profileFriendNav";
import { useVipProfileTabs } from "../../../../hooks/useProfileTabs";
import OnlineStatus from "../../../Presence/OnlineStatus";
import UserAvatar from "../../../UserAvatar/UserAvatar";
import MobileVipPhotoLightbox from "../../../UserAvatar/MobileVipPhotoLightbox";
import { shouldShowProfileVipVisual } from "../../../../utils/shouldShowOwnProfileVipVisual";
import { useTouchAvatarUx } from "../../../../utils/isTouchAvatarUx";
import ProfileVipMediaPanel from "../ProfileVipMediaPanel/ProfileVipMediaPanel";
import "./ProfileVisitorVip.scss";
import { FeedCard } from "../../../FirstPage/FirstPageView";

export default function ProfileVisitorVip({
  user,
  onUnsubscribe,
  onVipChat,
  onWriteMessage,
  onGifts,
  onReport,
  onBlock,
  onShowMoreFriends,
  onOpenUser,
  followingList,
  activeLiveStream,
  onOpenLive,
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const TABS = useVipProfileTabs();
  const [activeTab, setActiveTab] = useState("");
  const [viewImageUrl, setViewImageUrl] = useState(null);
  const touchAvatarUx = useTouchAvatarUx();
  const profileVipVisual = shouldShowProfileVipVisual(user);
  const mobileVipPhotoViewer = profileVipVisual && touchAvatarUx;
  // eslint-disable-next-line no-unused-vars
  const [isFriendImage, setIsFriendImage] = useState(false);

  const [, setIsTablet] = useState(window.innerWidth >= 768);

  useEffect(() => {
  if (!viewImageUrl) return;

  const onEscape = (e) => {
    if (e.key === "Escape") setViewImageUrl(null);
  };

  window.addEventListener("keydown", onEscape);
  return () => window.removeEventListener("keydown", onEscape);
}, [viewImageUrl]);

  useEffect(() => {
  const handleResize = () => {
    setIsTablet(window.innerWidth >= 768);
  };
  

  window.addEventListener("resize", handleResize);
  return () => window.removeEventListener("resize", handleResize);
}, []);
  
  const formatName = (str) =>
  str
    ?.toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());

  const displayName = formatName(
  [user?.firstName, user?.lastName].filter(Boolean).join(" ") ||
      user?.username ||
      t('common.user')
    );

  const titleName = user?.username || user?.fullNameReal || t('common.user');

  const displayAvatar =
    user?.avatarUrl || user?.avatar || DEFAULT_AVATAR;
  const profileUserId = user?.id || user?._id;

  const openTab = (tabId) => {
    if (tabId === "photo") {
      const handle = user?.username || user?.nick || user?.nickname;
      if (handle) {
        navigate(`/profile/${encodeURIComponent(String(handle).replace(/^@/, ""))}/photos`);
      }
      return;
    }
    if (tabId === "video" && profileUserId) {
      navigate(`/video?authorId=${encodeURIComponent(profileUserId)}`);
      return;
    }
    setActiveTab(tabId);
  };

  const locationParts = [user.city, user.country].filter(Boolean);
  const locationStr = locationParts.length > 0 ? locationParts.join(", ") : (user.location || user.subtitle || "");

  const friends = useMemo(() => {
      if (Array.isArray(followingList) && followingList.length > 0) {
        return followingList.map(normalizeFriendListItem).filter(Boolean);
      }
      return Array.isArray(user?.friends)
        ? user.friends.map(normalizeFriendListItem).filter(Boolean)
        : [];
    }, [followingList, user?.friends]);

  const openFriendOrPhoto = (friend) => {
    const h = getFriendRouteHandle(friend);
    if (h) {
      onOpenUser?.(h);
      return;
    }
    if (friend?.avatar) {
      setIsFriendImage(true);
      setViewImageUrl(friend.avatar);
    }
  };
    

    const friendsToRender = friends;

  const actions = useMemo(
    () =>
      [
        {
          id: "message",
          icon: profileIcons.chat,
          label: t('profile.visitor.writeMessage'),
          onClick: onWriteMessage || onVipChat,
        },
        {
          id: "gifts",
          icon: profileIcons.present,
          label: t('profile.gifts'),
          onClick: onGifts,
        },
        {
          id: "report",
          icon: profileIcons.complaint,
          label: t('profile.visitor.report'),
          onClick: onReport,
        },
        {
          id: "block",
          icon: profileIcons.storyBlock,
          label: t('profile.visitor.block'),
          onClick: onBlock,
        },
      ].filter((a) => a.onClick),
    [t, onWriteMessage, onVipChat, onGifts, onReport, onBlock],
  );

  return (
    <div className="profile-visitor-vip">
      <section className="profile-visitor-vip__top">

        {/* ===== LEFT BLOCK ===== */}
        <div className="profile-visitor-vip__avatarBlock">

          <div
            className={`profile-visitor-vip__avatarWrap ${activeLiveStream ? "liveAvatar--active" : ""}`}
            onClick={() => {
              if (activeLiveStream) {
                onOpenLive?.(activeLiveStream);
                return;
              }
              setIsFriendImage(false);
              setViewImageUrl(displayAvatar);
            }}
            role="button"
            tabIndex={0}
            aria-label={activeLiveStream ? "Открыть прямой эфир" : t('profile.viewPhoto')}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              if (activeLiveStream) {
                onOpenLive?.(activeLiveStream);
                return;
              }
              setIsFriendImage(false);
              setViewImageUrl(displayAvatar);
            }}
          >
            <UserAvatar
              user={user}
              src={displayAvatar}
              alt=""
              className="profile-visitor-vip__avatar"
              flip
              introFlip
              vipVisual={profileVipVisual}
            />
            {activeLiveStream && <span className="liveAvatar__badge">LIVE</span>}
            <OnlineStatus
              userId={user?.id}
              user={user}
              className="onlineStatus--onAvatar profile-visitor-vip__onlineDot"
            />
          </div>


          {onUnsubscribe && (
            <button
              className="profile-visitor-vip__btnDelete"
              onClick={onUnsubscribe}
            >
              {t('profile.visitor.unsubscribe')}
            </button>
          )}
        </div>

        {/* ===== RIGHT BLOCK ===== */}
        <div className="profile-visitor-vip__infoBlock">

          <div className="profile-visitor-vip__nameBlock">
            <div className="profile-visitor-vip__nameWrap">
             <h1 className="profile-visitor-vip__name">
            {titleName}
          </h1>
          <p className="profile-visitor-vip__info">{displayName}</p>
          <p className="profile-visitor-vip__info">{locationStr || t('profile.notSpecified')}</p>
          </div>
         
         {/* ACTIONS */}
          {actions.length > 0 && (
            <div className="profile-visitor-vip__actions">
            {actions.map(({ id, icon, label, onClick }) => (
            <button
              key={id}
              className={`profile-visitor-vip__iconItem ${
                id === "vip" ? "profile-visitor-vip__iconItem--vip" : ""
              }`}
              onClick={onClick}
            >
              {id === "vip" ? (
                <img
                src={icon}
                alt=""
                className="profile-visitor-vip__icon"
              />
              ) : (
                <img src={icon} alt="" className="profile-visitor-vip__icon" />
              )}
              <span className="profile-visitor-vip__iconLabel">
                {label}
              </span>
            </button>
          ))}
            </div>
          )}
          </div> 

          {/* TABS */}
          <div className="profile-visitor-vip__tabs">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                className={`profile-visitor-vip__tab ${
                  activeTab === tab.id
                    ? "profile-visitor-vip__tab--active"
                    : ""
                }`}
                onClick={() => openTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

        </div>
      </section>

      <ProfileVipMediaPanel
        user={user}
        kind="video"
        isOpen={activeTab === "video"}
      />

      {/* ===== FRIENDS ===== */}
      <section className="profile-visitor-vip__friends">

        {/* ===== VIP FRIENDS ===== */}
           <h2 className="profile-visitor-vip__friendsTitle">
            <p className="profile-visitor-vip__friendsSubtitle">{t('profile.vip.vipFriends')}</p>
           <img src={profileIcons.vip} alt="" className="profile-visitor-vip__vipIcon"/>
          <p className="profile-visitor-vip__friendsSubtitle">{friends.length}</p>
        </h2>
        <div className="profile-visitor-vip__friendsGrid">
  {friendsToRender.length > 0 && (
    <>
      {friendsToRender.map((friend) => (
        <div
          key={`vip-${friend.id}`}
          className="profile-visitor-vip__friendCard profile-visitor-vip__friendCard--vip"
          role="button"
          tabIndex={0}
          onClick={() => openFriendOrPhoto(friend)}
          onKeyDown={(e) => e.key === "Enter" && openFriendOrPhoto(friend)}
        >
          <div className="profile-visitor-vip__friendAvatar profile-visitor-vip__friendAvatar--vip">
            <ProfileVipFriendAvatar src={friend.avatar} className="" />
            <OnlineStatus
              userId={friend.id}
              user={friend}
              className="onlineStatus--onAvatar profile-visitor-vip__onlineDot--friend"
            />
          </div>
        </div>
      ))}
    </>
  )} 
  </div>

  {/* ===== REGULAR FRIENDS ===== */}
 <h2 className="profile-visitor-vip__friendsTitle">
          {t('profile.vip.friendsTitle', { count: friends.length })}
        </h2>
  <div className="profile-visitor-vip__friendsGrid">
  {friendsToRender.slice(0, 6).map((friend) => (
    <div
      key={friend.id}
      className="profile-visitor-vip__friendCard"
      role="button"
      tabIndex={0}
      onClick={() => openFriendOrPhoto(friend)}
      onKeyDown={(e) => e.key === "Enter" && openFriendOrPhoto(friend)}
    >
      <div className="profile-visitor-vip__friendAvatar">
         <ProfileVipFriendAvatar src={friend.avatar} className="" />
        <OnlineStatus
          userId={friend.id}
          user={friend}
          className="onlineStatus--onAvatar profile-visitor-vip__onlineDot--friend"
        />
      </div>
    </div>
    ))}
   </div>

        {onShowMoreFriends && (
          <button
            className="profile-visitor-vip__showMore"
            onClick={onShowMoreFriends}
          >
            {t('profile.friends.showMore')}
          </button>
        )}
        
      </section>

      <section className="profile-visitor-vip__feed">
      <FeedCard name={displayName} time="2 дня назад" location={user?.location || t('profile.notSpecified')} status="online" text="Lorem ipsum dolor sit amet, consectetur adipiscing elit. Nullam auctor, nisl eget ultricies ultricies, nunc nisl ultricies nunc, eget ultricies nunc nisl eget ultricies." />
      </section>

      {viewImageUrl && !mobileVipPhotoViewer && (
  <div
    className="profile-visitor-vip__imageViewer"
    role="dialog"
    aria-modal="true"
    aria-label={t('messenger.mediaViewer.openImage')}
    onClick={() => setViewImageUrl(null)}
  >
    <button
      type="button"
      className="profile-visitor-vip__imageViewerClose"
      aria-label={t('common.close')}
      onClick={() => setViewImageUrl(null)}
    >
      ×
    </button>

    <img
      src={viewImageUrl}
      alt=""
      className="profile-visitor-vip__imageViewerImg"
      onClick={(e) => e.stopPropagation()}
      draggable={false}
    />
  </div>
)}
      <MobileVipPhotoLightbox
        user={user}
        photoUrl={viewImageUrl}
        isOpen={Boolean(viewImageUrl) && mobileVipPhotoViewer}
        vipVisual={profileVipVisual}
        onClose={() => setViewImageUrl(null)}
      />
    </div>
  );
}
