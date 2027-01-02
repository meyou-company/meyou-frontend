import { lazy, Suspense, useCallback, useEffect, useRef, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import profileIcons from '../../constants/profileIcons';
import { useStoriesFeed } from "../../hooks/useStoriesFeed";
import {
  findActiveLiveStreamForUser,
  getLiveStreamUsername,
  useActiveLiveStreams,
} from "../../hooks/useActiveLiveStreams";
import { postsApi } from '../../services/postsApi';
import { authApi } from '../../services/auth';
import { storiesApi } from "../../services/storiesApi";
import { useAuthStore } from "../../zustand/useAuthStore";
import { usePostFeedActions } from '../../hooks/usePostFeedActions';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import { mapApiPostToFeedItem } from '../../utils/mapApiPostToFeedItem';
import { applyPersistedLikes } from '../../utils/postLikePersistence';
import {
  clearFirstPageFeedCache,
  filterValidFeedPosts,
  hasValidPostAuthor,
  readFirstPageFeedCache,
  writeFirstPageFeedCache,
} from '../../utils/feedCache';
import { useFeedLcpImagePreload } from '../../hooks/useFeedLcpImagePreload';
import { getProfileRouteHandle } from '../../utils/profileFriendNav';
import { resolvePostMenuPermissions } from '../../utils/postMenuPermissions';
import { downloadPhoto, photoUrlToFile } from '../../utils/photoViewerActions';
import { splitPostMedia } from '../../utils/postMedia';
import AppHeader from "../../components/Layout/AppHeader";
import StoryCircle from "../../components/Stories/StoryCircle";
import NotificationBell from '../../components/Notifications/NotificationBell';
import PostFeedBody from '../../components/PostFeed/PostFeedBody';
import PostCommentsSection from '../PostFeed/PostCommentsSection';
import { isRepostCard, postAuthorDisplayName } from '../../utils/postShareContext';
import PostCardHeader from '../../components/PostFeed/PostCardHeader';
import '../../components/PostFeed/PostCardHeader.scss';
import DeletePostConfirmDialog from '../../components/PostFeed/DeletePostConfirmDialog';
import StoryUploadModalGate from "../../components/Stories/StoryUploadModalGate";
import StoryViewerModalGate from "../../components/Stories/StoryViewerModalGate";
const FirstPageFeedModals = lazy(() => import("../../components/PostFeed/FirstPageFeedModals"));
import '../../components/PostFeed/PostFeedBody.scss';
import '../../components/PostFeed/RepostUi.scss';
import './FirstPageView.scss';

const getReadableFeedError = (error, t) => {
  const text = getApiErrorMessage(error);
  if (!text) return t('feed.error.load');
  if (text === 'Request failed with status code 500') {
    return t('feed.error.server');
  }
  return text;
};

/** Banner лише для 5xx, мережі та timeout — не для 400/401 та порожньої стрічки. */
function isFeedBannerError(error) {
  if (!error) return false;
  const status = error?.response?.status;
  if (status != null) {
    return status >= 500;
  }
  const code = String(error?.code ?? '');
  if (code === 'ECONNABORTED' || code === 'ERR_NETWORK' || code === 'ETIMEDOUT') {
    return true;
  }
  const msg = String(error?.message ?? '').toLowerCase();
  if (msg.includes('network error') || msg.includes('timeout')) {
    return true;
  }
  // Немає response — зазвичай мережева помилка.
  return true;
}
const PAGE_SIZE = 10;
const byNewestPost = (a, b) =>
  new Date(b?.createdAt || 0).getTime() - new Date(a?.createdAt || 0).getTime();

export default function FirstPageView({
  onGoProfile,
  onGoExplore,
  onGoWallet,
  onGoVipChat,
  onGoFriends: _onGoFriends,
  onGoNotifications,
  onGoHome,
  onOpenProfile: _onOpenProfile,
}) {
  const { t } = useTranslation();
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [lightboxImages, setLightboxImages] = useState([]);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [lightboxPost, setLightboxPost] = useState(null);
  const [lightboxCanManage, setLightboxCanManage] = useState(false);
  const [isStoryUploadOpen, setIsStoryUploadOpen] = useState(false);
  const [isStoryViewerOpen, setIsStoryViewerOpen] = useState(false);
  const [storyViewerGroupIndex, setStoryViewerGroupIndex] = useState(0);
  const [storyViewerStoryIndex, setStoryViewerStoryIndex] = useState(0);
  const [storyViewerSessionKey, setStoryViewerSessionKey] = useState(0);
  const [loadFeedModalsChunk, setLoadFeedModalsChunk] = useState(false);

  const findFirstUnviewedStoryIndex = (stories = []) => {
    const index = stories.findIndex(
      (story) => story?.viewedByMe !== true
    );

    return index >= 0 ? index : 0;
  };

  const currentUser = useAuthStore((s) => s.user);
  const refreshMe = useAuthStore((s) => s.refreshMe);
  const currentUserId = currentUser?.id;
  const cachedUserAvatar =
    typeof window !== "undefined"
      ? window.localStorage.getItem("current-user-avatar")
      : null;

  const currentUserAvatar =
    currentUser?.avatarUrl || currentUser?.avatar || cachedUserAvatar || null;

  useEffect(() => {
    const avatar = currentUser?.avatarUrl || currentUser?.avatar;

    if (avatar) {
      window.localStorage.setItem("current-user-avatar", avatar);
    }
  }, [currentUser]);

  const openLightbox = (images, startIndex = 0, post = null, canManage = false) => {
    if (!images?.length) return;
    setLightboxImages(images);
    setLightboxIndex(startIndex);
    setLightboxPost(post);
    setLightboxCanManage(canManage);
    setIsLightboxOpen(true);
  };

  const closeLightbox = () => {
    setIsLightboxOpen(false);
    setLightboxImages([]);
    setLightboxIndex(0);
    setLightboxPost(null);
    setLightboxCanManage(false);
  };

  const moveLightbox = (delta) => {
    setLightboxIndex((prev) => (prev + delta + lightboxImages.length) % lightboxImages.length);
  };

  const currentLightboxUrl = lightboxImages[lightboxIndex] || '';

  const saveLightboxPhoto = async () => {
    if (!currentLightboxUrl) return;
    try {
      await downloadPhoto(currentLightboxUrl);
    } catch (error) {
      console.error('[photo viewer save] failed', error);
      window.open(currentLightboxUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const makeLightboxPhotoProfile = async () => {
    if (!currentLightboxUrl || !lightboxCanManage) return;
    try {
      const file = await photoUrlToFile(currentLightboxUrl, 'avatar.jpg');
      await authApi.uploadAvatar(file);
      await refreshMe?.();
      toast.success(t('profile.photos.profileUpdated'));
    } catch (error) {
      toast.error(getApiErrorMessage(error) || t('profile.photos.profileUpdateError'));
    }
  };

  const navigate = useNavigate();

  const goProfileByUsername = (username) => {
    const value = (username || '').trim();
    if (!value) return;
    navigate(`/profile/${value}`);
  };

  const {
    storiesGroups,
    storiesLoading,
    reloadStories,
    setStoriesGroups,
  } = useStoriesFeed();

  const { activeStreams } = useActiveLiveStreams();

  const isCurrentUserAuthor = useCallback((author) => {
    const authorId = author?.id || author?._id;
    if (authorId && currentUserId && String(authorId) === String(currentUserId)) return true;

    const authorUsername = String(author?.username || author?.nick || author?.nickname || "").toLowerCase();
    const currentUsername = String(currentUser?.username || currentUser?.nick || currentUser?.nickname || "").toLowerCase();
    return Boolean(authorUsername && currentUsername && authorUsername === currentUsername);
  }, [currentUser, currentUserId]);

  const orderedStoriesGroups = useMemo(() => {
    const list = (Array.isArray(storiesGroups) ? storiesGroups : []).map((group, index) => ({
      ...group,
      activeLiveStream: findActiveLiveStreamForUser(activeStreams, group?.author),
      originalIndex: index,
    }));

    return list.sort((a, b) => {
      const aIsMe = isCurrentUserAuthor(a?.author);
      const bIsMe = isCurrentUserAuthor(b?.author);

      if (aIsMe && !bIsMe) return -1;
      if (!aIsMe && bIsMe) return 1;

      const aIsLive = Boolean(a?.activeLiveStream);
      const bIsLive = Boolean(b?.activeLiveStream);
      if (aIsLive && !bIsLive) return -1;
      if (!aIsLive && bIsLive) return 1;

      return a.originalIndex - b.originalIndex;
    });
  }, [activeStreams, isCurrentUserAuthor, storiesGroups]);

  const storyCircleItems = useMemo(() => {
    const storyItems = orderedStoriesGroups.map((group, storyGroupIndex) => ({
      kind: "story",
      group,
      storyGroupIndex,
      activeLiveStream: group.activeLiveStream,
      isOwn: isCurrentUserAuthor(group.author),
    }));

    const liveOnlyItems = activeStreams
      .filter((stream) => {
        if (isCurrentUserAuthor(stream.host)) return false;
        return !storyItems.some((item) => item.activeLiveStream?.id === stream.id);
      })
      .map((stream) => {
        const username = getLiveStreamUsername(stream);
        const host = {
          ...stream.host,
          id: stream.hostId || stream.host?.id || stream.host?._id,
          username,
          avatarUrl:
            stream.host?.avatarUrl ||
            stream.host?.avatar ||
            stream.host?.photoUrl ||
            stream.hostAvatarUrl ||
            stream.avatarUrl,
        };

        return {
          kind: "live",
          group: { author: host, stories: [] },
          activeLiveStream: stream,
          isOwn: false,
        };
      })
      .filter((item) => item.group.author.id || item.group.author.username);

    return [...storyItems, ...liveOnlyItems].sort((a, b) => {
      const priority = (item) => (item.isOwn ? 0 : item.activeLiveStream ? 1 : 2);
      return priority(a) - priority(b);
    });
  }, [activeStreams, isCurrentUserAuthor, orderedStoriesGroups]);

  const openLiveStream = useCallback((liveStream) => {
    if (!liveStream?.id) return;
    navigate(`/live/${encodeURIComponent(liveStream.id)}`, {
      state: { mode: "viewer", host: liveStream.host },
    });
  }, [navigate]);

  const openStoryViewer = (groupIndex) => {
    const stories = orderedStoriesGroups[groupIndex]?.stories || [];

    setStoryViewerGroupIndex(groupIndex);
    setStoryViewerStoryIndex(findFirstUnviewedStoryIndex(stories));
    setStoryViewerSessionKey((prev) => prev + 1);
    setIsStoryViewerOpen(true);
  };

  const closeStoryViewer = useCallback(() => {
    setIsStoryViewerOpen(false);
  }, []);

  const handleDeleteStory = useCallback(async (storyId) => {
    try {
      await storiesApi.deleteStory(storyId);

      setStoriesGroups((prev) =>
        prev
          .map((group) => ({
            ...group,
            stories: (group.stories || []).filter(
              (story) => String(story.id) !== String(storyId)
            ),
          }))
          .filter((group) => group.stories.length > 0)
      );

      closeStoryViewer();
    } catch (error) {
      console.error("Delete story failed", error);
    }
  }, [setStoriesGroups, closeStoryViewer]);

  const markStoryViewedLocally = useCallback((storyId) => {
    setStoriesGroups((prev) =>
      prev.map((group) => ({
        ...group,
        stories: Array.isArray(group?.stories)
          ? group.stories.map((story) =>
            String(story?.id) === String(storyId)
              ? { ...story, viewedByMe: true }
              : story
          )
          : [],
      }))
    );
  }, [setStoriesGroups]);

  const markStoryReactionLocally = useCallback((storyId, reactionType) => {
    setStoriesGroups((prev) =>
      prev.map((group) => ({
        ...group,
        stories: Array.isArray(group?.stories)
          ? group.stories.map((story) =>
            String(story?.id) === String(storyId)
              ? {
                ...story,
                myReaction: reactionType,
                reactionsCount: Math.max(
                  0,
                  Number(story?.reactionsCount || 0) +
                    (story?.myReaction && !reactionType
                      ? -1
                      : !story?.myReaction && reactionType
                        ? 1
                        : 0),
                ),
              }
              : story
          )
          : [],
      }))
    );
  }, [setStoriesGroups]);

  const [feedPosts, setFeedPosts] = useState([]);
  const isAuthed = useAuthStore((s) => s.isAuthed);
  const [previewPosts, setPreviewPosts] = useState(() => {
    if (typeof window === 'undefined') return [];
    const { user, isAuthed: authed } = useAuthStore.getState();
    if (!authed || !user?.id) return [];
    return readFirstPageFeedCache(user.id);
  });
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedError, setFeedError] = useState(null);
  const [feedPage, setFeedPage] = useState(1);
  const [hasMoreFeed, setHasMoreFeed] = useState(true);
  const [feedLoadingMore, setFeedLoadingMore] = useState(false);
  const loadMoreRef = useRef(null);

  useEffect(() => {
    if (!currentUserId) {
      setPreviewPosts([]);
      return;
    }
    setPreviewPosts(readFirstPageFeedCache(currentUserId));
  }, [currentUserId]);

  const fetchFeedPage = useCallback(async (page, { append } = { append: false }) => {
    try {
      if (append) setFeedLoadingMore(true);
      else {
        setFeedLoading(true);
        setFeedError(null);
      }

      const list = await postsApi.list({ page, limit: PAGE_SIZE });
      const mapped = filterValidFeedPosts(
        (Array.isArray(list) ? list : []).map(mapApiPostToFeedItem).filter(Boolean),
      );
      const withPersistedLikes = applyPersistedLikes(mapped);

      if (!append && page === 1) {
        setPreviewPosts([]);
        if (withPersistedLikes.length === 0) {
          setFeedPosts([]);
          clearFirstPageFeedCache();
        } else {
          const sorted = [...withPersistedLikes].sort(byNewestPost);
          setFeedPosts(sorted);
          writeFirstPageFeedCache(sorted, currentUserId);
        }
        setFeedPage(1);
        setHasMoreFeed(mapped.length === PAGE_SIZE);
        return;
      }

      setFeedPosts((prev) => {
        const merged = [...prev, ...withPersistedLikes];
        const seen = new Set();
        const next = merged
          .filter((p) => {
            const id = String(p?.id ?? '');
            if (!id || seen.has(id)) return false;
            seen.add(id);
            return hasValidPostAuthor(p);
          })
          .sort(byNewestPost);
        writeFirstPageFeedCache(next, currentUserId);
        return next;
      });
      setFeedPage(page);
      setHasMoreFeed(mapped.length === PAGE_SIZE);
    } catch (e) {
      if (!append) {
        clearFirstPageFeedCache();
        setFeedPosts([]);
        setPreviewPosts([]);
      }
      if (isFeedBannerError(e)) {
        setFeedError(getReadableFeedError(e, t));
      } else {
        setFeedError(null);
      }
      setHasMoreFeed(false);
    } finally {
      if (append) setFeedLoadingMore(false);
      else setFeedLoading(false);
    }
  }, [t, currentUserId]);

  const feedActions = usePostFeedActions(setFeedPosts, {
    currentUserId,
    refetchFeed: () => fetchFeedPage(1, { append: false }),
  });
  const sharedPostImageUrl = splitPostMedia(feedActions.sharePost).images[0]?.url || '';

  const downloadSharedPostPhoto = async () => {
    if (!sharedPostImageUrl) return;
    try {
      await downloadPhoto(sharedPostImageUrl, 'lunmeyo-post-photo.jpg');
    } catch (error) {
      console.error('[post share download] failed', error);
      toast.error(t('profile.photos.downloadError'));
    }
  };

  const needFeedModalsChunk =
    isLightboxOpen ||
    Boolean(feedActions.sharePost) ||
    Boolean(feedActions.editingPost);

  useEffect(() => {
    if (needFeedModalsChunk) setLoadFeedModalsChunk(true);
  }, [needFeedModalsChunk]);

  useEffect(() => {
    if (!currentUserId) return;
    let cancelled = false;
    (async () => {
      try {
        if (!cancelled) {
          await fetchFeedPage(1, { append: false });
        }
      } catch {
        if (!cancelled) {
          // handled inside fetchFeedPage
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentUserId, fetchFeedPage]);

  useEffect(() => {
    if (!hasMoreFeed || feedLoading || feedLoadingMore) return;
    const node = loadMoreRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const first = entries[0];
        if (first?.isIntersecting) {
          fetchFeedPage(feedPage + 1, { append: true });
        }
      },
      { rootMargin: '300px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMoreFeed, feedLoading, feedLoadingMore, feedPage, fetchFeedPage]);

  const showPreview =
    feedLoading && !feedError && previewPosts.length > 0 && feedPosts.length === 0;
  const postsToShow = feedError ? [] : showPreview ? previewPosts : feedPosts;
  const firstFeedPost = !feedError && postsToShow.length > 0 ? postsToShow[0] : null;
  const preloadLcpImage =
    Boolean(currentUserId && isAuthed) &&
    (showPreview || (feedLoading && postsToShow.length > 0));
  useFeedLcpImagePreload(firstFeedPost, {
    viewerId: currentUserId,
    enabled: preloadLcpImage,
  });

  return (
    <div className="first-page-view relative -mx-4 flex min-h-screen w-[calc(100%+2rem)] max-w-[100vw] flex-col overflow-x-hidden pb-10 md:pb-0">
      <h1 className="sr-only">{t('navigation.home')}</h1>
      {/* background */}
      <div
        className="backgroundDark fixed inset-0 z-0 "
        style={{ minHeight: '100dvh' }}
        aria-hidden="true"
      />

      <div className="relative flex flex-col flex-1 w-full min-w-0">
        {/* HEADER */}
        <AppHeader
          onGoProfile={onGoProfile}
          onGoExplore={onGoExplore}
          onGoWallet={onGoWallet}
          onGoVipChat={onGoVipChat}
          onGoHome={onGoHome}
        />

        {/* TABLET / DESKTOP NAV  */}
        <section className="hidden md:block min-w-0 max-w-full overflow-x-clip border-t-[0.1px] border-gray-900 bg-[#FCE9E9]">
          <div className="flex w-full min-w-0 justify-between items-center px-[10px] md:px-[41px] lg:px-9 min-[1440px]:px-[66px] py-3">
            <TabletNav
              onGoNotifications={onGoNotifications}
              onAddStory={() => setIsStoryUploadOpen(true)}
            />
          </div>
        </section>

        {/* STORIES — фон на ширину first-page (уже без px контейнера додатку) */}
        <section className="first-page-stories w-full border-b-[0.1px] border-t-[0.1px] border-gray-900">
          <div className="mx-auto w-full max-w-[1340px] pt-4 md:pt-[23px] md:pb-[19px] xl:pt-4 xl:pb-[13px]">
            <h2 className="first-page-stories__title mb-1 md:mb-2 xl:mb-4 px-[10px] md:px-[41px] lg:px-9 min-[1440px]:px-[66px]">
              {t("profile.tabs.stories")}
            </h2>

            <div className="flex gap-3 md:gap-[23px] xl:gap-10 overflow-x-auto pb-2 md:pb-0 snap-x snap-mandatory snap-center scrollbarHide pl-[10px] pr-[10px] md:pl-[41px] md:pr-[41px] lg:pl-9 lg:pr-9 min-[1440px]:pl-[66px] min-[1440px]:pr-[66px]">

              <StoryCircle
                type="add"
                avatar={currentUserAvatar}
                onClick={() => setIsStoryUploadOpen(true)}
              />

              {!storiesLoading &&
                storyCircleItems.map((item) => {
                  const { group, activeLiveStream, isOwn, storyGroupIndex } = item;
                  const firstStory = group?.stories?.[0];

                  if (!firstStory && !activeLiveStream) return null;

                  return (
                    <StoryCircle
                      key={activeLiveStream?.id || group.author?.id || firstStory?.id}
                      username={group.author?.username}
                      avatar={group.author?.avatarUrl}
                      isLive={Boolean(activeLiveStream) && !isOwn}
                      viewed={
                        Array.isArray(group.stories) &&
                        group.stories.length > 0 &&
                        group.stories.every((story) => story.viewedByMe === true)
                      }
                      storiesCount={group.stories?.length || 0}
                      onClick={() => {
                        if (activeLiveStream && !isOwn) {
                          openLiveStream(activeLiveStream);
                          return;
                        }
                        openStoryViewer(storyGroupIndex);
                      }}
                    />
                  );
                })}
            </div>

          </div>
        </section>

        {/* FEED */}
        <main className="flex-1">
          <div className="feed max-w-[1340px] mx-auto my-[10px] md:my-5 xl:my-[46px] px-3.5 md:px-[41px] lg:px-9 min-[1440px]:px-[66px]">
            {feedError ? (
              <div className="first-page-feed-error">
                <p className="first-page-feed-error__text">{feedError}</p>
                <button
                  type="button"
                  className="first-page-feed-error__btn"
                  onClick={() => fetchFeedPage(1, { append: false })}
                  disabled={feedLoading}
                >
                  {t('feed.refresh')}
                </button>
              </div>
            ) : null}
            {feedLoading && !feedError && !showPreview && (
              <p className="text-center text-sm md:text-base font-[Montserrat] text-gray-600 py-6">
                {t('feed.loading')}
              </p>
            )}
            {!feedLoading && !feedError && postsToShow.length === 0 && (
              <div className="first-page-feed-empty">
                <p className="first-page-feed-empty__title">{t('feed.empty')}</p>
                <p className="first-page-feed-empty__hint">{t('feed.emptyHint')}</p>
              </div>
            )}
            {!feedError &&
              postsToShow.map((post, feedIndex) => (
                <GlobalFeedPostCard
                  key={post.id}
                  post={post}
                  feedActions={feedActions}
                  currentUserId={currentUserId}
                  onOpenProfile={goProfileByUsername}
                  onOpenLightbox={openLightbox}
                  prioritizeFeedMedia={feedIndex === 0}
                  t={t}
                />
              ))}
            {!feedLoading && feedLoadingMore && (
              <p className="text-center text-sm md:text-base font-[Montserrat] text-gray-600 py-4">
                {t('feed.loadingMore')}
              </p>
            )}
            {!feedLoading && hasMoreFeed && (
              <div ref={loadMoreRef} className="h-2 w-full" aria-hidden="true" />
            )}
          </div>
        </main>
        {loadFeedModalsChunk ? (
          <Suspense fallback={null}>
            <FirstPageFeedModals
              lightboxProps={{
                isOpen: isLightboxOpen,
                images: lightboxImages,
                index: lightboxIndex,
                onClose: closeLightbox,
                onPrev: () => moveLightbox(-1),
                onNext: () => moveLightbox(1),
                onEdit:
                  lightboxCanManage && lightboxPost
                    ? () => {
                        const post = lightboxPost;
                        closeLightbox();
                        feedActions.openEditPost(post);
                      }
                    : undefined,
                onDelete:
                  lightboxCanManage && lightboxPost
                    ? () => {
                        const post = lightboxPost;
                        closeLightbox();
                        feedActions.requestDeletePost(post);
                      }
                    : undefined,
                onSave: lightboxCanManage && currentLightboxUrl ? saveLightboxPhoto : undefined,
                onMakeProfile: lightboxCanManage ? makeLightboxPhotoProfile : undefined,
              }}
              shareProps={{
                post: feedActions.sharePost,
                isOpen: Boolean(feedActions.sharePost),
                onClose: feedActions.closeSharePost,
                onSendToUsers: feedActions.handleSendToUsers,
                onRepostToFeed: feedActions.handleRepostToFeed,
                isReposted: feedActions.sharePost?.viewerState?.isReposted === true,
                onDownload: sharedPostImageUrl ? downloadSharedPostPhoto : undefined,
                downloadLabel: t('profile.photos.download'),
              }}
              editProps={{
                post: feedActions.editingPost,
                isOpen: Boolean(feedActions.editingPost),
                onClose: feedActions.closeEditPost,
                onSave: feedActions.saveEditPost,
                saving: feedActions.isSavingEditPost,
                displayAvatar:
                  feedActions.editingPost?.author?.avatarUrl || profileIcons.userStory,
              }}
            />
          </Suspense>
        ) : null}

        <StoryUploadModalGate
          isOpen={isStoryUploadOpen}
          onClose={() => setIsStoryUploadOpen(false)}
          onCreated={() => reloadStories()}
        />

        <StoryViewerModalGate
          key={storyViewerSessionKey}
          isOpen={isStoryViewerOpen}
          groups={orderedStoriesGroups}
          initialGroupIndex={storyViewerGroupIndex}
          initialStoryIndex={storyViewerStoryIndex}
          currentUserId={currentUserId}
          onClose={closeStoryViewer}
          onViewed={markStoryViewedLocally}
          onDeleteStory={handleDeleteStory}
          onReactionChange={markStoryReactionLocally}
          onFollowingChange={(authorId, isFollowing) => {
            setStoriesGroups((prev) =>
              prev.map((group) => {
                const groupAuthorId = group?.author?.id || group?.author?._id || group?.authorId;
                if (String(groupAuthorId || "") !== String(authorId || "")) return group;

                return {
                  ...group,
                  isFollowingAuthor: isFollowing,
                  author: {
                    ...(group.author || {}),
                    amIFollowing: isFollowing,
                  },
                };
              }),
            );
          }}
          onBlockedAuthor={(blockedUserId) => {
            setStoriesGroups((prev) =>
              prev.filter(
                (group) => String(group?.author?.id ?? "") !== String(blockedUserId)
              )
            );
          }}
        />

        <DeletePostConfirmDialog
          isOpen={Boolean(feedActions.deleteConfirmPost)}
          variant={feedActions.deleteConfirmIsRepost ? "repostRemove" : "delete"}
          onCancel={feedActions.cancelDeletePost}
          onConfirm={feedActions.confirmDeletePost}
          confirming={feedActions.isDeletingPost}
        />
      </div>
    </div>
  );
}

/* ---------- small UI components ---------- */

function NavBtn({ icon, onClick }) {
  return (
    <button
      onClick={onClick}
      className=" p-2 rounded-xl hover:bg-rose-200 active:bg-rose-300 transition-colors"
    >
      <img src={icon} className="w-[30px] h-[30px]" />
    </button>
  );
}

// function StoryCircle({ status, type }) {
//   const isAdd = type === 'add';

//   return (
//     <button className="flex flex-col items-center gap-1">
//       {isAdd ? (
//         <div className="gradientBorder">
//           <div className="relative flex items-center justify-center rounded-full w-14 h-14 md:w-[77px] md:h-[77px] xl:w-[97px] xl:h-[97px] bg-[#D5D5D5]">
//             <img
//               src={profileIcons.plus}
//               alt="add story"
//               aria-hidden="true"
//               className="h-8 md:h-12"
//             />
//           </div>
//         </div>
//       ) : (
//         <div className="relative rounded-full w-14 h-14 border bg-[#D5D5D5] border-[#FF0B0B] flex items-center justify-center md:w-20 md:h-20 xl:w-[100px] xl:h-[100px] xl:border-[3px]">
//           <img
//             src={profileIcons.userStory}
//             alt="user story"
//             className="w-[26px] h-[26px] md:w-12 md:h-12"
//           />

//           {status && (
//             <span
//               className={`absolute right-[2px] top-[2px] md:top-[10px] xl:top-[3px]  w-2.5 h-2.5 md:w-3 md:h-3 xl:w-5 xl:h-5  rounded-full ${
//                 status === 'online' ? 'bg-green-700' : 'bg-zinc-300 border border-black/40'
//               }`}
//             />
//           )}
//         </div>
//       )}

//       <span className="text-[8px] md:text-xs xl:text-xl font-[Montserrat] text-black underline">
//         {isAdd ? 'добавить' : status === 'online' ? 'online' : 'offline'}
//       </span>
//     </button>
//   );
// }

function GlobalFeedPostCard({
  post,
  feedActions,
  currentUserId,
  onOpenProfile,
  onOpenLightbox,
  prioritizeFeedMedia = false,
  t,
}) {
  const name = postAuthorDisplayName(post.author, t);
  const avatarSrc = post.author?.avatarUrl || profileIcons.userStory;
  const commentsOpen = feedActions.isCommentsOpen(post.id);
  const authorHandle = getProfileRouteHandle(post.author);
  const handleOpenProfile = () => {
    if (!authorHandle) return;
    onOpenProfile?.(authorHandle);
  };
  const hasProfileLink = Boolean(authorHandle);
  const repost = isRepostCard(post);
  const menuPerms = resolvePostMenuPermissions(post, currentUserId);

  return (
    <article className="first-page-post postCard relative overflow-visible xl:!mb-[29px]">
      <PostCardHeader
        avatarSrc={avatarSrc}
        onAvatarClick={handleOpenProfile}
        avatarDisabled={!hasProfileLink}
        avatarAriaLabel={
          hasProfileLink
            ? t('feed.openProfile', { name })
            : t('feed.profileUnavailable')
        }
        authorName={name}
        createdAt={post.createdAt}
        location={post.location}
        showRepostIcon={repost}
        canShowMenu={menuPerms.canShowMenu}
        canEdit={menuPerms.canEdit}
        canDelete={menuPerms.canDelete}
        canRemoveFromFeed={menuPerms.canRemoveFromFeed}
        onEdit={() => feedActions.openEditPost(post)}
        onDeleteRequest={() => feedActions.requestDeletePost(post)}
        onRemoveFromFeedRequest={() => feedActions.requestDeletePost(post)}
        reportPostId={menuPerms.canReport ? post.id : null}
        vipAction={feedActions.vipActionOf(post)}
        variant="firstPage"
      />

      <PostFeedBody
        post={post}
        postId={post.id}
        prioritizeFeedMedia={prioritizeFeedMedia}
        onOpenLightbox={(images, index) =>
          onOpenLightbox(images, index, post, !repost && menuPerms.canEdit)
        }
      />

      <div className="flex justify-center mt-3 xl:!mt-[32px] xl:!mb-[18px]">
        <div className="flex gap-[41px] md:gap-[60px] xl:gap-36">
          <ActionIcon
            icon={profileIcons.like}
            label={String(post.counts.likes)}
            active={post.viewerState.isLiked}
            liked={post.viewerState.isLiked}
            onClick={() => feedActions.onLike(post)}
          />
          <ActionIcon
            icon={profileIcons.comments}
            label={String(post.counts.comments)}
            onClick={() => feedActions.toggleCommentsOpen(post.id)}
          />
          <ActionIcon
            icon={profileIcons.saved}
            label={String(post.counts?.saves ?? 0)}
            active={post.viewerState.isSaved}
            onClick={() => feedActions.onSave(post)}
          />
          <ActionIcon
            icon={profileIcons.share}
            label={String(post.counts.reposts)}
            onClick={() => feedActions.openSharePost(post)}
          />
        </div>
      </div>

      {commentsOpen && (
        <PostCommentsSection
          post={post}
          comments={post.comments}
          commentDraft={feedActions.commentDraft}
          onCommentDraftChange={feedActions.setCommentDraft}
          onSubmitComment={() =>
            feedActions.submitComment(post, feedActions.commentDraft)
          }
          onDeleteComment={(commentId, meta) =>
            feedActions.onDeleteComment(post, commentId, meta)
          }
          onEditComment={(commentId, text, meta) =>
            feedActions.onEditComment(post, commentId, text, meta)
          }
          onLikeComment={(commentId) =>
            feedActions.onLikeComment(post, commentId)
          }
          likingCommentId={feedActions.likingCommentId}
          replyOpenCommentId={feedActions.replyOpenCommentId}
          replyDraft={feedActions.replyDraft}
          onReplyDraftChange={feedActions.setReplyDraft}
          onOpenReplyComposer={feedActions.openReplyComposer}
          onSubmitReply={feedActions.submitReply}
          onShowMoreReplies={feedActions.showMoreReplies}
          variant="firstPage"
        />
      )}
    </article>
  );
}

export const FeedCard = ({ name, time, location, status, text }) => {
  return (
    <article className="first-page-post px-1.5 pt-1.5 pb-[11px] md:p-[10px] xl:!mb-[29px] space-y-3 relative">
      {/* Header */}
      <div className="flex justify-between items-start">
        <div className="flex gap-[7px]">
          <div className="relative">
            <img
              src={profileIcons.userStory}
              alt={name}
              className=" h-10  md:h-[60px] xl:h-20 rounded-full object-none bg-gray-300"
            />
            <span
              className={`absolute right-[2px] top-[3px] w-[6px] h-[6px] md:w-2 md:h-2 md:top-[7px] md:right-[3px] rounded-full ${status === 'online' ? 'bg-green-700' : 'bg-zinc-300 border border-gray-900/50'
                }`}
            />
          </div>
          <div className="flex flex-col mt-[5px] gap-[3px]">
            <span className="text-[8px] md:text-xs xl:text-xl text-black font-[Montserrat] underline">
              {time}
            </span>
            <span className="text-xs md:text-sm xl:text-xl font-[Montserrat] underline bg-gradient-to-r from-[var(--brand-text-pink)] to-[var(--brand-text-blue)] bg-clip-text text-transparent">
              {name}
            </span>
          </div>
        </div>

        <div>
          <div className="flex items-center mt-[13px] mr-[19px]">
            <img
              src={profileIcons.location}
              alt=""
              className="w-[4px] h-[5px] mr-1 mt-[1px] md:w-[10px] md:h-[13px]"
            />
            <span className="relative text-[10px] md:text-xs text-pink-500 font-[Montserrat] mr-[7px] inline-block">
              {location}
              <span className="absolute bottom-[2px] left-0 right-0 h-[0.5px] bg-pink-500"></span>
            </span>
          </div>
        </div>
      </div>

      {/* Text */}
      <p className="postText">{text}</p>

      {/* Actions */}
      <div className="flex justify-center mt-3 xl:!mt-[52px] xl:!mb-[38px]">
        <div className="flex gap-[41px] md:gap-[60px] xl:gap-36">
          <ActionIcon icon={profileIcons.like} label="125" />
          <ActionIcon icon={profileIcons.comments} label="256" />
          <ActionIcon icon={profileIcons.savedPost} label="21" />
          <ActionIcon icon={profileIcons.share} label="24" />
        </div>
      </div>
    </article>
  );
};

function ActionIcon({ icon, label, active, liked, onClick }) {
  const className = `flex flex-col items-center text-[10px] md:text-xs font-[Montserrat] text-black ${onClick ? 'cursor-pointer' : 'cursor-default opacity-95'
    } ${active ? 'opacity-100' : 'opacity-90'}`;
  const inner = (
    <>
      <img
        src={icon}
        alt=""
        className={`h-6 md:h-9 xl:h-11 pointer-events-none ${active ? 'opacity-100' : 'opacity-80'} ${liked ? 'brightness-0 saturate-100 [filter:brightness(0)_saturate(100%)_invert(55%)_sepia(42%)_saturate(2211%)_hue-rotate(299deg)_brightness(103%)_contrast(97%)]' : ''}`}
      />
      <span
        className={`text-[8px] md:text-xs xl:text-xl font-normal xl:font-bold font-['Montserrat'] ${active ? 'text-pink-500' : 'text-black'}`}
      >
        {label}
      </span>
    </>
  );
  if (!onClick) {
    return (
      <span className={className} aria-hidden="true">
        {inner}
      </span>
    );
  }
  return (
    <button type="button" onClick={onClick} className={className}>
      {inner}
    </button>
  );
}

const TabletNav = ({ onGoNotifications, onAddStory }) => {
  const navigate = useNavigate();
  const { t } = useTranslation();

  return (
    <nav className="w-full min-w-0">
      <div className="flex w-full min-w-0 justify-between gap-2 md:gap-4 lg:gap-8 xl:gap-10">
        {/* 1 кнопка */}
        <button
          type="button"
          onClick={() => {
            if (window.matchMedia('(min-width: 1280px)').matches) {
              onAddStory?.();
              return;
            }
            navigate('/profile');
          }}
          className="flex flex-col items-center gap-2 group"
        >
          <img
            src={profileIcons.home}
            alt=""
            className="app-header-tablet-nav__icon xl:hidden"
            aria-hidden="true"
          />

          <img
            src={profileIcons.plus}
            alt=""
            className="app-header-tablet-nav__icon hidden xl:block"
            aria-hidden="true"
          />
          {/* Below 1280px the button opens the profile, above it adds a story. */}
          <span className="sr-only xl:hidden">{t('navigation.myProfile')}</span>
          <span className="sr-only hidden xl:block">{t('profile.actions.addStory')}</span>
        </button>

        {/* Остальные без изменений */}

        <button
          type="button"
          onClick={() => navigate('/video')}
          aria-label={t('navigation.reels')}
          className="flex flex-col items-center gap-2 group"
        >
          <img
            src={profileIcons.video}
            alt=""
            className="app-header-tablet-nav__icon hidden md:block"
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          onClick={() => navigate('/friends')}
          aria-label={t('navigation.friends')}
          className="flex flex-col items-center gap-2 group"
        >
          <img
            src={profileIcons.friends}
            alt=""
            className="app-header-tablet-nav__icon"
            aria-hidden="true"
          />
        </button>

        <NotificationBell onGoNotifications={onGoNotifications} />
      </div>
    </nav>
  );
};
