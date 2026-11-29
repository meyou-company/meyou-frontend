/** Друг / підписаний користувач */
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import profileIcons from '../../../../constants/profileIcons';
import { DEFAULT_AVATAR } from '../../../../constants/brand';
import ProfileVipFriendAvatar from '../ProfileVipFriendAvatar';
import { getFriendsCountNumber } from '../../../../utils/profileFriends';
import {
  normalizeFriendListItem,
  getFriendRouteHandle,
  getFriendDisplayLabel,
} from '../../../../utils/profileFriendNav';
import { getVipButtonUi, isProfileChatLocked } from '../../../../utils/profileVipUi';
import { dedupeAsync } from '../../../../utils/dedupeAsync';
import { useProfileAuthorFeed } from '../../../../hooks/useProfileAuthorFeed';
import { useUserProfileNav } from '../../../../context/UserProfileNavContext';
import ProfilePostsFeed from '../ProfilePostsFeed/ProfilePostsFeed';
import ProfileInfoPanel from '../ProfileInfoPanel/ProfileInfoPanel';
import ProfileVipMediaPanel from '../ProfileVipMediaPanel/ProfileVipMediaPanel';
import VipAccessInfoModal from '../VipAccessInfoModal/VipAccessInfoModal';
import { storiesApi } from '../../../../services/storiesApi';
import StoryViewerModalGate from '../../../Stories/StoryViewerModalGate';
import OnlineStatus from '../../../Presence/OnlineStatus';
import UserAvatar from '../../../UserAvatar/UserAvatar';
import MobileVipPhotoLightbox from '../../../UserAvatar/MobileVipPhotoLightbox';
import { shouldShowProfileVipVisual } from '../../../../utils/shouldShowOwnProfileVipVisual';
import { useTouchAvatarUx } from '../../../../utils/isTouchAvatarUx';
import { useProfileTabs } from '../../../../hooks/useProfileTabs';
import { useAuthStore } from '../../../../zustand/useAuthStore';
import '../ProfileHome/ProfileHome.scss';
import './ProfileVisitorSubscribed.scss';

export default function ProfileVisitorSubscribed({
  user,
  postsAuthorId,
  loadSecondary = true,
  /** Загальна кількість друзів у цієї людини (з API GET /users/:username); показується, коли ти на неї підписана */
  friendsCount: friendsCountProp,
  onAddToVip,
  onUnsubscribe,
  onVipChat,
  onWriteMessage,
  onGifts,
  onReport,
  onBlock,
  onShowMoreFriends,
  onOpenUser,
  onViewPhoto: onViewPhotoExternal,
  activeLiveStream,
  onOpenLive,
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const currentUserId = useAuthStore((state) => state.user?.id || state.user?._id || null);
  const tabs = useProfileTabs({ includeUnsubscribe: true, withLocks: true, user });
  const [activeTab, setActiveTab] = useState('delete');
  const [viewImageUrl, setViewImageUrl] = useState(null);
  const touchAvatarUx = useTouchAvatarUx();
  const profileVipVisual = shouldShowProfileVipVisual(user);
  const mobileVipPhotoViewer = profileVipVisual && touchAvatarUx;
  const [profileStories, setProfileStories] = useState([]);
  const [profileStoriesLoading, setProfileStoriesLoading] = useState(false);
  const [isStoryViewerOpen, setIsStoryViewerOpen] = useState(false);
  const [storyViewerStoryIndex, setStoryViewerStoryIndex] = useState(0);
  const [vipPurchaseModalOpen, setVipPurchaseModalOpen] = useState(false);

  const onViewPhoto = (url) => {
    if (onViewPhotoExternal) onViewPhotoExternal(url);
    else setViewImageUrl(url);
  };

  useEffect(() => {
    if (!viewImageUrl) return;
    const onEscape = (e) => e.key === 'Escape' && setViewImageUrl(null);
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [viewImageUrl]);

  const nickname = user?.username || user?.nick || user?.nickname || '';
  const profileUserId = user?.id || user?._id || postsAuthorId;
  useEffect(() => {
    if (!loadSecondary) return;

    let cancelled = false;

    const loadProfileStories = async () => {
      if (!profileUserId) {
        setProfileStories([]);
        return;
      }

      try {
        setProfileStoriesLoading(true);

        const list = await dedupeAsync(`stories:user:${profileUserId}`, () =>
          storiesApi.getUserStories(profileUserId)
        );

        if (cancelled) return;

        const normalized = Array.isArray(list?.[0]?.stories)
          ? list[0].stories
          : Array.isArray(list)
            ? list
            : [];

        setProfileStories(normalized);
      } catch (e) {
        if (!cancelled) {
          console.error('[profile stories] failed', e);
          setProfileStories([]);
        }
      } finally {
        if (!cancelled) setProfileStoriesLoading(false);
      }
    };

    loadProfileStories();

    return () => {
      cancelled = true;
    };
  }, [profileUserId, loadSecondary]);
  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || '';
  const location = [user?.city, user?.country].filter(Boolean).join(', ').trim() || '';
  const displayName = fullName || nickname || t('common.user');

  const displayAvatar = user?.avatarUrl || user?.avatar || DEFAULT_AVATAR;
  const hasProfileStories = profileStories.length > 0;

  const profileStoryGroups = hasProfileStories
    ? [
        {
          author: {
            id: profileUserId,
            firstName: user?.firstName,
            lastName: user?.lastName,
            username: nickname,
            avatarUrl: displayAvatar,
            amIFollowing: true,
          },
          isFollowingAuthor: true,
          stories: profileStories,
        },
      ]
    : [];

  const findFirstUnviewedStoryIndex = (stories = []) => {
    const index = stories.findIndex((story) => story?.viewedByMe !== true);
    return index >= 0 ? index : 0;
  };

  const openProfileStories = () => {
    setStoryViewerStoryIndex(findFirstUnviewedStoryIndex(profileStories));
    setIsStoryViewerOpen(true);
  };

  const friends = useMemo(() => {
    if (!Array.isArray(user?.friends)) return [];
    return user.friends.map(normalizeFriendListItem).filter(Boolean);
  }, [user?.friends]);
  /** Загальна кількість друзів з бекенду (friendsCount: { followers, following } або число); інакше — довжина списку */
  const apiCount = getFriendsCountNumber(
    friendsCountProp ?? user?.friendsCount ?? user?.friends_count
  );
  const displayFriendsCount =
    typeof apiCount === 'number' && apiCount >= 0
      ? apiCount
      : Array.isArray(user?.friends)
        ? user.friends.length
        : 0;

  const authorId = postsAuthorId ?? user?.id ?? user?._id;
  const feedTitleName = nickname || displayName;
  const {
    feedPosts,
    feedLoading,
    feedError,
    feedActions,
    postsCount: profilePostsCount,
  } = useProfileAuthorFeed(authorId, {
    enabled: loadSecondary,
    username: user?.username || user?.nick || user?.nickname || '',
  });
  const userProfileNav = useUserProfileNav();

  // Subscribed visitor: hide VIP until owner enables it; show purchase CTA when enabled.
  const vipUi = useMemo(() => getVipButtonUi({ isSubscribed: true, user }), [user]);
  const ownerVipDisabled = !vipUi.showAddButton && !vipUi.showStatus;
  const chatLocked = useMemo(() => isProfileChatLocked({ user, isOwnProfile: false }), [user]);

  const handleVipClick = () => {
    if (typeof onAddToVip === 'function') {
      onAddToVip();
      return;
    }
    setVipPurchaseModalOpen(true);
  };

  const handleWriteMessageClick = () => {
    (onWriteMessage || onVipChat)?.();
  };

  const onTabClick = (tabId) => {
    if (tabId === 'delete') {
      onUnsubscribe?.();
      setActiveTab('info');
      return;
    }
    if (tabId === 'photo') {
      const handle = user?.username || user?.nick || user?.nickname;
      if (handle) {
        navigate(`/profile/${encodeURIComponent(String(handle).replace(/^@/, ''))}/photos`);
      }
      return;
    }
    if (tabId === 'video' && profileUserId) {
      navigate(`/video?authorId=${encodeURIComponent(profileUserId)}`);
      return;
    }
    setActiveTab(tabId);
  };

  const openFriendProfile = (f) => {
    const h = getFriendRouteHandle(f);
    if (!h) return;
    if (typeof onOpenUser === 'function') {
      onOpenUser(h);
      return;
    }
    userProfileNav?.openProfile?.(h);
  };

  return (
    <div className="profile-visitor-subscribed">
      {/* LEFT — AVATAR */}
      <section className="profile-visitor-subscribed__top">
        <div className="profile-visitor-subscribed__left">
          <div className="profile-visitor-subscribed__avatarContainer">
            <div
              className={`profile-visitor-subscribed__avatarWrap ${hasProfileStories ? 'profile-visitor-subscribed__avatarWrap--hasStories' : ''} ${activeLiveStream ? 'liveAvatar--active' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => {
                if (activeLiveStream) {
                  onOpenLive?.(activeLiveStream);
                  return;
                }
                if (profileStoriesLoading) return;

                if (hasProfileStories) {
                  openProfileStories();
                  return;
                }

                onViewPhoto?.(displayAvatar);
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                if (activeLiveStream) {
                  e.preventDefault();
                  onOpenLive?.(activeLiveStream);
                  return;
                }
                if (profileStoriesLoading) return;

                if (hasProfileStories) {
                  openProfileStories();
                  return;
                }

                onViewPhoto?.(displayAvatar);
              }}
              aria-label={activeLiveStream ? 'Открыть прямой эфир' : t('profile.viewPhoto')}
            >
              <UserAvatar
                user={user}
                src={displayAvatar}
                alt=""
                className="profile-visitor-subscribed__avatar"
                flip
                introFlip
                vipVisual={profileVipVisual}
              />
              {activeLiveStream && <span className="liveAvatar__badge">LIVE</span>}
            </div>
            <OnlineStatus
              userId={user?.id}
              user={user}
              variant="dot"
              className="profile-visitor-subscribed__onlineStatus"
            />
          </div>
          <OnlineStatus
            userId={user?.id}
            user={user}
            variant="label"
            className="profile-visitor-subscribed__onlineLabel"
          />
        </div>
        {/* CENTER — NAME */}
        <div className="profile-visitor-subscribed__center">
          <div className="profile-visitor-subscribed__nameRow">
            <h1 className="profile-visitor-subscribed__nickname">{nickname || displayName}</h1>
            <img
              src={profileIcons.vip}
              alt=""
              className="profile-visitor-subscribed__vipIcon"
              aria-hidden="true"
            />
          </div>
          {fullName && nickname !== fullName && (
            <p className="profile-visitor-subscribed__fullName">{fullName}</p>
          )}

          {location && <p className="profile-visitor-subscribed__location">{location}</p>}
        </div>
        {/* RIGHT — CHAT / GIFTS / REPORT / VIP */}
        <div className="profile-visitor-subscribed__right">
          <div className="pvs-top-right">
            <div className={`pvs-tools__row${onBlock ? ' pvs-tools__row--moderation' : ''}`}>
              {/* MESSAGE */}
              <button
                type="button"
                className={`pvs-tools__vip${chatLocked ? ' pvs-tools__vip--locked' : ''}`}
                onClick={handleWriteMessageClick}
                aria-label={
                  chatLocked
                    ? t('profile.visitor.writeMessageLocked')
                    : t('profile.visitor.writeMessage')
                }
              >
                <div className="pvs-tools__vipIconWrap">
                  <img
                    src={profileIcons.chat}
                    alt=""
                    className="pvs-tools__vipIcon"
                    aria-hidden="true"
                  />
                </div>
                <span className="pvs-tools__smallLabel">
                  {chatLocked
                    ? t('profile.visitor.writeMessageLocked')
                    : t('profile.visitor.writeMessage')}
                </span>
              </button>
              {/* GIFTS */}
              <button
                type="button"
                className="pvs-tools__small"
                onClick={onGifts}
                aria-label={t('profile.gifts')}
              >
                <div className="pvs-tools__smallIconWrap">
                  <img
                    src={profileIcons.giftIcon}
                    alt=""
                    className="pvs-tools__smallIcon"
                    aria-hidden="true"
                  />
                </div>

                <span className="pvs-tools__smallLabel">{t('profile.gifts')}</span>
              </button>
              {/* REPORT */}
              <button
                type="button"
                className="pvs-tools__small"
                onClick={onReport}
                aria-label={t('profile.visitor.report')}
              >
                <div className="pvs-tools__smallIconWrap">
                  <img
                    src={profileIcons.complaints}
                    alt=""
                    className="pvs-tools__smallIcon"
                    aria-hidden="true"
                  />
                </div>

                <span className="pvs-tools__smallLabel">{t('profile.visitor.report')}</span>
              </button>
              {onBlock && (
                <button type="button" className="pvs-tools__small" onClick={onBlock}>
                  <div className="pvs-tools__smallIconWrap">
                    <img
                      src={profileIcons.storyBlock}
                      alt=""
                      className="pvs-tools__smallIcon pvs-tools__smallIcon--block"
                    />
                  </div>
                  <span className="pvs-tools__smallLabel">{t('profile.visitor.block')}</span>
                </button>
              )}
            </div>

            {/* VIP — DESKTOP ONLY */}

            {vipUi.showAddButton && (
              <button
                type="button"
                className="pvs-actions__vipBtn"
                onClick={handleVipClick}
                aria-label={t('profile.visitor.addToVip')}
              >
                <span className="pvs-actions__vipBtnText">{t('profile.visitor.addToVip')}</span>
                <img
                  src="/icon-black/vip-button.svg"
                  alt=""
                  className="pvs-actions__vipBtnIcon"
                  width={15}
                  height={15}
                />
              </button>
            )}
            {vipUi.showStatus && (
              <span className="pvs-actions__vipStatus" role="status">
                {t('profile.vipAccess.activeStatus')}
              </span>
            )}

            {/* VIP + UNSUBSCRIBE — MOBILE ONLY */}
            <div
              className={`pvs-mobile-actions ${
                ownerVipDisabled ? 'pvs-mobile-actions--single' : ''
              }`}
              aria-label={t('profile.visitor.profileActions')}
            >
              <button
                type="button"
                className="pvs-actions__btnDelete"
                onClick={() => onTabClick('delete')}
              >
                {t('profile.visitor.unsubscribe')}
              </button>

              {vipUi.showAddButton && (
                <button
                  type="button"
                  className="pvs-actions__vipBtn"
                  onClick={handleVipClick}
                  aria-label={t('profile.visitor.addToVip')}
                >
                  <span className="pvs-actions__vipBtnText">{t('profile.visitor.addToVip')}</span>
                  <img
                    src="/icon-black/vip-button.svg"
                    alt=""
                    className="pvs-actions__vipBtnIcon"
                    width={15}
                    height={15}
                  />
                </button>
              )}

              {vipUi.showStatus && (
                <span className="pvs-actions__vipStatus" role="status">
                  {t('profile.vipAccess.activeStatus')}
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* DESKTOP TABS */}
      <div
        className="pvs-actions__tabs pvs-actions__tabs--standalone"
        role="tablist"
        aria-label={t('profile.visitor.profileTabs')}
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-disabled={tab.locked}
            className={[
              'pvs-actions__tab',
              activeTab === tab.id ? 'is-active' : '',
              tab.id === 'delete' ? 'pvs-actions__tab--delete' : '',
              tab.locked ? 'is-locked' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            onClick={() =>
              tab.id === 'delete' ? onTabClick('delete') : !tab.locked && onTabClick(tab.id)
            }
          >
            <span className="pvs-actions__tabText">{tab.label}</span>

            {tab.locked && (
              <img
                src={profileIcons.lockBlack}
                alt=""
                className="pvs-actions__tabLock"
                aria-hidden="true"
              />
            )}
          </button>
        ))}
      </div>
      {/* MOBILE TABS */}
      <div className="pvs-tabs-mobile" role="tablist" aria-label={t('profile.visitor.profileTabs')}>
        {tabs
          .filter((tab) => tab.id !== 'delete')
          .map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-disabled={tab.locked}
              className={[
                'pvs-actions__tab',
                activeTab === tab.id ? 'is-active' : '',
                tab.locked ? 'is-locked' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onClick={() => !tab.locked && onTabClick(tab.id)}
            >
              <span className="pvs-actions__tabText">{tab.label}</span>
              {tab.locked && (
                <img
                  src={profileIcons.lockBlack}
                  alt=""
                  className="pvs-actions__tabLock"
                  aria-hidden="true"
                />
              )}
            </button>
          ))}
      </div>

      {/* ===== TAB CONTENT: для табів «Удалить» / «Информация» нічого не показуємо ===== */}
      {(activeTab === 'info' || activeTab === 'delete') && null}
      <ProfileInfoPanel
        user={user}
        isOpen={activeTab === 'info'}
        friendsCount={displayFriendsCount}
        postsCount={profilePostsCount}
      />

      <ProfileVipMediaPanel
        user={user}
        kind="video"
        isOpen={activeTab === 'video'}
        onGetVip={handleVipClick}
      />

      {/* ===== FRIENDS: такий самий блок як у моєму профілі (vipCard, friendsTitle, vipRow, showMoreBtn) — тільки з його друзями ===== */}
      <section
        className="vipCard profile-visitor-subscribed__friends"
        aria-label={t('profile.friends.titleWithCount', { count: displayFriendsCount })}
      >
        <div className="friendsTitle">
          <span className="friendsTitle__label">{t('profile.friends.title')}</span>{' '}
          <span className="friendsTitle__count">{displayFriendsCount}</span>
        </div>

        {friends.length > 0 || displayFriendsCount > 0 ? (
          <>
            <div className="vipRow">
              {(friends.length > 0
                ? friends.slice(0, 7)
                : Array.from({ length: Math.min(displayFriendsCount, 7) }, (_, i) => ({
                    id: `placeholder-${i}`,
                    avatar: null,
                    username: null,
                  }))
              ).map((f) => {
                const handle = getFriendRouteHandle(f);
                const canOpen = Boolean(handle);
                const label = friends.length > 0 ? getFriendDisplayLabel(f) : '';
                return (
                  <div key={f.id} className="vipItem">
                    <div className="vipFriendCell">
                      <button
                        type="button"
                        className="vipAvatarWrap vipAvatarWrap--clickable"
                        onClick={() => openFriendProfile(f)}
                        disabled={!canOpen}
                        aria-label={
                          canOpen
                            ? t('profile.friends.profileOf', { name: handle })
                            : t('profile.friends.profileUnavailable')
                        }
                      >
                        <ProfileVipFriendAvatar src={f.avatar} />
                        <OnlineStatus
                          userId={f.id}
                          user={f}
                          className="onlineStatus--onAvatar onlineDot"
                        />
                      </button>
                      {friends.length > 0 && (label || canOpen) && (
                        <button
                          type="button"
                          className="vipFriendNameBtn"
                          onClick={() => openFriendProfile(f)}
                          disabled={!canOpen}
                          aria-label={
                            canOpen ? t('profile.friends.openProfile', { name: handle }) : undefined
                          }
                        >
                          <span className="vipFriendNameText">{label || handle || '—'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <button type="button" className="showMoreBtn" onClick={onShowMoreFriends}>
              {t('profile.friends.showMore')}
            </button>
          </>
        ) : (
          <p className="profile-visitor-subscribed__friendsEmpty">{t('profile.friends.empty')}</p>
        )}
      </section>

      <ProfilePostsFeed
        sectionClassName="profile-visitor-subscribed__feed feed"
        feedPosts={feedPosts}
        feedLoading={feedLoading}
        feedError={feedError}
        feedActions={feedActions}
        displayAvatar={displayAvatar}
        titleName={feedTitleName}
        onViewProfileAvatar={() => onViewPhoto?.(displayAvatar)}
      />

      {/* ===== IMAGE VIEWER ===== */}
      {viewImageUrl && !mobileVipPhotoViewer && (
        <div
          className="profile-visitor-subscribed__imageViewer"
          role="dialog"
          aria-modal="true"
          aria-label={t('profile.viewPhotoFull')}
          onClick={() => setViewImageUrl(null)}
        >
          <button
            type="button"
            className="profile-visitor-subscribed__imageViewerClose"
            onClick={() => setViewImageUrl(null)}
            aria-label={t('common.close')}
          >
            ×
          </button>

          <img
            src={viewImageUrl}
            alt=""
            className="profile-visitor-subscribed__imageViewerImg"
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
      <StoryViewerModalGate
        isOpen={isStoryViewerOpen}
        groups={profileStoryGroups}
        initialGroupIndex={0}
        initialStoryIndex={storyViewerStoryIndex}
        currentUserId={currentUserId}
        onClose={() => setIsStoryViewerOpen(false)}
        onViewed={() => {
          setProfileStories((prev) =>
            prev.map((story) => ({
              ...story,
              viewedByMe: true,
            }))
          );
        }}
      />

      <VipAccessInfoModal
        isOpen={vipPurchaseModalOpen}
        onClose={() => setVipPurchaseModalOpen(false)}
        variant="purchase"
      />
    </div>
  );
}
