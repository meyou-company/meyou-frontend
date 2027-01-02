import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import profileIcons from '../../constants/profileIcons';
import { videosApi } from '../../services/videosApi';
import { getApiErrorMessage } from '../../utils/getApiErrorMessage';
import { mapApiVideosToCards, formatVideoCount } from '../../utils/mapApiVideoToCard';
import { useAuthStore } from '../../zustand/useAuthStore';
import { useFollowingStore } from '../../zustand/useFollowingStore';
import DeletePostConfirmDialog from '../PostFeed/DeletePostConfirmDialog';
import VideoCardThumbnail from './VideoCardThumbnail';
import VideoPlayerModal from './VideoPlayerModal';
import VideoUploadModal from './VideoUploadModal';
import VipLock from '../VipLock/VipLock';
import { getOwnerVipEnabled } from '../../utils/profileVipUi';
import './Video.scss';
import Header from '../Navigation/Header';

const VIDEO_TAB_IDS = ['recommended', 'mine', 'all', 'following', 'saved'];

const AUTH_REQUIRED_TABS = new Set(['mine', 'following', 'saved']);

const Video = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t } = useTranslation();
  const isAuthed = useAuthStore((s) => s.isAuthed);
  const currentUser = useAuthStore((s) => s.user);

  const following = useFollowingStore((s) => s.following);
  const fetchFollowing = useFollowingStore((s) => s.fetchFollowing);
  const followUser = useFollowingStore((s) => s.follow);

  const handleFollowAuthor = async (e, video) => {
    e.stopPropagation();

    if (!isAuthed) {
      toast.error(t("videoUi.signInToFollow"));
      navigate('/auth/login');
      return;
    }

    if (!video?.authorId || isOwnVideo(video)) return;

    await followUser(video.authorId);
  };

  const videoTabs = useMemo(
    () =>
      VIDEO_TAB_IDS.map((id) => ({
        id,
        label: t(`video.tabs.${id}`),
      })),
    [t]
  );

  const [showAll, setShowAll] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('recommended');
  const [searchQuery, setSearchQuery] = useState('');
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedVideo, setSelectedVideo] = useState(null);
  const [saveLoadingId, setSaveLoadingId] = useState(null);
  const [likeLoadingId, setLikeLoadingId] = useState(null);
  const [vipLoadingId, setVipLoadingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeletingVideo, setIsDeletingVideo] = useState(false);
  const [isDesktop, setIsDesktop] = useState(window.innerWidth >= 1024);

  const lastReqId = useRef(0);
  const authorId = searchParams.get('authorId')?.trim() || '';

  useEffect(() => {
    if (isAuthed) {
      fetchFollowing();
    }
  }, [isAuthed, fetchFollowing]);

  const isSelectedAuthorFollowed = Boolean(
    selectedVideo?.authorId &&
    following.some((user) => String(user.id) === String(selectedVideo.authorId))
  );

  const activeTabLabel = useMemo(
    () => videoTabs.find((tab) => tab.id === activeTab)?.label ?? t('video.tabs.recommended'),
    [activeTab, videoTabs, t]
  );

  useEffect(() => {
    const handleResize = () => {
      const desktop = window.innerWidth >= 1024;

      setIsDesktop(desktop);

      if (desktop) {
        setIsSearchOpen(false);
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    setShowAll(false);
  }, [activeTab, searchQuery]);

  useEffect(() => {
    const reqId = ++lastReqId.current;

    setLoading(true);
    setError('');

    const timer = setTimeout(async () => {
      if (AUTH_REQUIRED_TABS.has(activeTab) && !isAuthed) {
        setVideos([]);
        setError(t("videoUi.signInToView"));
        setLoading(false);
        return;
      }

      try {
        const result = authorId
          ? await videosApi.listByAuthor(authorId, {
              limit: showAll ? 50 : 12,
              page: 1,
            })
          : await videosApi.list({
              tab: activeTab,
              search: searchQuery,
              limit: showAll ? 50 : 12,
              page: 1,
            });

        if (reqId !== lastReqId.current) return;

        const cards = mapApiVideosToCards(result.items);
        const normalizedQuery = searchQuery.trim().toLowerCase();
        setVideos(
          authorId && normalizedQuery
            ? cards.filter((video) =>
                [video.title, video.name, video.location]
                  .filter(Boolean)
                  .some((value) => String(value).toLowerCase().includes(normalizedQuery))
              )
            : cards
        );
      } catch (err) {
        if (reqId !== lastReqId.current) return;

        console.error('[video-feed] failed', err);
        setVideos([]);
        setError(getApiErrorMessage(err) || t("videoUi.loadError"));
      } finally {
        if (reqId === lastReqId.current) setLoading(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [activeTab, authorId, searchQuery, showAll, isAuthed, refreshKey]);

  const shownVideos = useMemo(() => (showAll ? videos : videos.slice(0, 5)), [videos, showAll]);
  /** What the player goes through: locked videos have nothing to play. */
  const displayedVideos = useMemo(() => shownVideos.filter((video) => !video.locked), [shownVideos]);

  useEffect(() => {
    if (!selectedVideo?.id) return;

    const exists = displayedVideos.some((video) => String(video.id) === String(selectedVideo.id));

    if (!exists) {
      setSelectedVideo(null);
    }
  }, [displayedVideos, selectedVideo?.id]);

  const handleAddClick = () => {
    if (!isAuthed) {
      toast.error(t("videoUi.signInToAdd"));
      navigate('/auth/login');
      return;
    }
    setIsUploadOpen(true);
  };

  const handleTabClick = (tabId) => {
    if (AUTH_REQUIRED_TABS.has(tabId) && !isAuthed) {
      toast.error(t("videoUi.signInToView"));
      navigate('/auth/login');
      return;
    }
    setActiveTab(tabId);
  };

  const handleVideoCreated = useCallback(() => {
    setRefreshKey((prev) => prev + 1);
    setActiveTab('mine');
  }, []);

  const handleSearchChange = (value) => {
    setSearchQuery(value);
  };

  const handlePlayVideo = (video) => {
    if (!video?.videoUrl) {
      toast.error(t("videoUi.unavailable"));
      return;
    }
    setSelectedVideo(video);
  };

  const getSelectedVideoIndex = useCallback(() => {
    if (!selectedVideo?.id) return -1;

    return displayedVideos.findIndex((video) => String(video.id) === String(selectedVideo.id));
  }, [displayedVideos, selectedVideo?.id]);

  const handleNextVideo = useCallback(() => {
    const currentIndex = getSelectedVideoIndex();

    if (currentIndex < 0 || currentIndex >= displayedVideos.length - 1) {
      return;
    }

    setSelectedVideo(displayedVideos[currentIndex + 1]);
  }, [displayedVideos, getSelectedVideoIndex]);

  const handlePrevVideo = useCallback(() => {
    const currentIndex = getSelectedVideoIndex();

    if (currentIndex <= 0) {
      return;
    }

    setSelectedVideo(displayedVideos[currentIndex - 1]);
  }, [displayedVideos, getSelectedVideoIndex]);

  const handleViewRecorded = useCallback((videoId, viewsCount) => {
    const formattedViews = formatVideoCount(viewsCount);
    setVideos((prev) =>
      prev.map((item) => (item.id === videoId ? { ...item, views: formattedViews } : item))
    );
    setSelectedVideo((prev) => (prev?.id === videoId ? { ...prev, views: formattedViews } : prev));
  }, []);

  const handleToggleSave = async (e, video) => {
    e.stopPropagation();

    if (!isAuthed) {
      toast.error(t("videoUi.signInToSave"));
      navigate('/auth/login');
      return;
    }

    const videoId = video.id;
    const wasSaved = video.isSavedByMe;

    setVideos((prev) => {
      if (activeTab === 'saved' && wasSaved) {
        return prev.filter((item) => item.id !== videoId);
      }
      return prev.map((item) => (item.id === videoId ? { ...item, isSavedByMe: !wasSaved } : item));
    });
    // Keep the open viewer in step with the grid (like state already does this).
    setSelectedVideo((prev) => (prev?.id === videoId ? { ...prev, isSavedByMe: !wasSaved } : prev));

    setSaveLoadingId(videoId);

    try {
      if (wasSaved) {
        await videosApi.unsave(videoId);
        toast.success(t("videoUi.unsaved"));
      } else {
        await videosApi.save(videoId);
        toast.success(t("videoUi.saved"));
      }
    } catch (err) {
      console.error('[video-save] failed', err);
      if (activeTab === 'saved' && wasSaved) {
        setRefreshKey((prev) => prev + 1);
      } else {
        setVideos((prev) =>
          prev.map((item) => (item.id === videoId ? { ...item, isSavedByMe: wasSaved } : item))
        );
      }
      setSelectedVideo((prev) => (prev?.id === videoId ? { ...prev, isSavedByMe: wasSaved } : prev));
      toast.error(getApiErrorMessage(err) || t("videoUi.saveError"));
    } finally {
      setSaveLoadingId(null);
    }
  };

  const applyLikeState = useCallback((videoId, likesCount, isLiked) => {
    const formattedLikes = formatVideoCount(likesCount);
    const patch = {
      isLikedByMe: isLiked,
      likesCount,
      likes: formattedLikes,
    };

    setVideos((prev) => prev.map((item) => (item.id === videoId ? { ...item, ...patch } : item)));
    setSelectedVideo((prev) => (prev?.id === videoId ? { ...prev, ...patch } : prev));
  }, []);

  const handleToggleLike = async (e, video) => {
    e.stopPropagation();

    if (!isAuthed) {
      toast.error(t("videoUi.signInToLike"));
      navigate('/auth/login');
      return;
    }

    const videoId = video.id;
    const wasLiked = video.isLikedByMe;
    const prevCount = video.likesCount ?? 0;
    const optimisticCount = Math.max(0, prevCount + (wasLiked ? -1 : 1));

    applyLikeState(videoId, optimisticCount, !wasLiked);
    setLikeLoadingId(videoId);

    try {
      const result = wasLiked ? await videosApi.unlike(videoId) : await videosApi.like(videoId);

      const likesCount = Number(result?.likesCount);
      const isLiked =
        result?.isLiked === true || result?.isLikedByMe === true || result?.liked === true;

      applyLikeState(videoId, Number.isFinite(likesCount) ? likesCount : optimisticCount, isLiked);
    } catch (err) {
      console.error('[video-like] failed', err);
      applyLikeState(videoId, prevCount, wasLiked);
      toast.error(getApiErrorMessage(err) || t("videoUi.likeError"));
    } finally {
      setLikeLoadingId(null);
    }
  };

  const isOwnVideo = useCallback(
    (video) =>
      Boolean(
        isAuthed &&
        currentUser?.id &&
        video?.authorId &&
        String(video.authorId) === String(currentUser.id)
      ),
    [isAuthed, currentUser?.id]
  );

  const canChangeVip = (video) =>
    isOwnVideo(video) &&
    (video.visibility === 'VIP' || (video.visibility === 'PUBLIC' && getOwnerVipEnabled(currentUser)));

  const handleToggleVip = async (e, video) => {
    e.stopPropagation();
    const makePublic = video.visibility === 'VIP';
    setVipLoadingId(video.id);
    try {
      const saved = await videosApi.update(video.id, { visibility: makePublic ? 'PUBLIC' : 'VIP' });
      const [card] = mapApiVideosToCards([saved]);
      setVideos((prev) =>
        prev.map((item) =>
          item.id === video.id
            ? { ...item, visibility: card.visibility, videoUrl: card.videoUrl, thumbnailUrl: card.thumbnailUrl }
            : item
        )
      );
      toast.success(t(makePublic ? 'vipContent.nowPublic' : 'vipContent.nowVip'), {
        description: makePublic ? undefined : t('vipContent.exposedOne'),
      });
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setVipLoadingId(null);
    }
  };

  const requestDeleteVideo = (e, video) => {
    e?.stopPropagation?.();

    if (!isAuthed) {
      toast.error(t("videoUi.signInToDelete"));
      navigate('/auth/login');
      return;
    }

    if (!isOwnVideo(video)) return;

    setDeleteTarget(video);
  };

  const handleCancelDeleteVideo = () => {
    if (isDeletingVideo) return;
    setDeleteTarget(null);
  };

  const handleConfirmDeleteVideo = async () => {
    if (!deleteTarget?.id || isDeletingVideo) return;

    setIsDeletingVideo(true);

    try {
      await videosApi.delete(deleteTarget.id);
      setVideos((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setSelectedVideo((prev) => (prev?.id === deleteTarget.id ? null : prev));
      toast.success(t("videoUi.deleted"));
      setDeleteTarget(null);
    } catch (err) {
      console.error('[video-delete] failed', err);
      toast.error(getApiErrorMessage(err) || t("videoUi.deleteError"));
    } finally {
      setIsDeletingVideo(false);
    }
  };

  return (
    <div className="video">
      <Header alwaysVisible />

      <div className="video__header">
        <h1 className="video__title">
          {' '}
          {t("videoUi.title")}
          <img className="video__titleIcon" src={profileIcons.videoTitle} alt="" />
        </h1>

        <button type="button" className="video__addBtn" onClick={handleAddClick}>
          +{'\u00a0'} {t("videoUi.add")}
        </button>
      </div>

      <div className="video__controls">
        <div className="video__tabs">
          {videoTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`video__tab ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => handleTabClick(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="video__search">
          <input
            className="video__searchInput"
            placeholder={t("videoUi.search")}
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
          />

          {isDesktop && searchQuery && (
            <button
              type="button"
              className="video__clearSearchBtn"
              aria-label={t("videoUi.clearSearch")}
              onClick={() => handleSearchChange('')}
            >
              <img src={profileIcons.close} alt="" />
            </button>
          )}
          <button
            type="button"
            aria-label={t("common.search")}
            className={`video__searchBtn ${(isSearchOpen ?? !isDesktop) ? 'hidden' : ''}`}
            onClick={() => {
              if (!isDesktop) {
                setIsSearchOpen(true);
              }
            }}
          >
            <img
              className="video__searchIcon"
              src={profileIcons.searchVideo}
              alt=""
            />
          </button>
        </div>
      </div>

      {isSearchOpen && (
        <div className="video__searchOverlay">
          <div className="video__searchBox">
            <img className="video__searchIconLeft" src={profileIcons.searchVideoPink} alt="" />

            <input
              className="video__searchInputMobile"
              placeholder={t("common.search")}
              autoFocus
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
            />

            <button
              type="button"
              className="video__searchClose"
              aria-label={t("common.close")}
              onClick={() => setIsSearchOpen(false)}
            >
              <img className="video__searchCloseIcon" src={profileIcons.close} alt="" />
            </button>
          </div>
        </div>
      )}

      <div className="video__section">
        <div className="video__sectionHeader">
          <h2 className="video__subtitle">{activeTabLabel}</h2>
          <div className="video__sectionActions">
            <button
              type="button"
              className={`video__searchMobileBtn ${isSearchOpen ? 'hidden' : ''}`}
              onClick={() => setIsSearchOpen(true)}
            >
              <img src={profileIcons.searchVideoPink} alt={t('navigation.search')} />
            </button>
            {!loading && !error && !showAll && videos.length > 5 && (
              <button
                type="button"
                className="video__subtitle video__showAll"
                onClick={() => setShowAll(true)}
              >
                {t("videoUi.all")}
                <img
                  className="video__showAllIcon"
                  src={profileIcons.arrowVideo}
                  alt=""
                />
              </button>
            )}
          </div>
        </div>

        {loading && <p className="video__status video__status--loading">{t("videoUi.loading")}</p>}

        {!loading && error && <p className="video__status video__status--error">{error}</p>}

        {!loading && !error && shownVideos.length === 0 && (
          <p className="video__status video__status--empty">{t("videoUi.empty")}</p>
        )}

        {!loading && !error && shownVideos.length > 0 && (
          <div className="video__grid">
            {shownVideos.map((video) => video.locked ? (
              <div key={video.id} className="video-card">
                <div className="video-card__media">
                  <VipLock tile label={t('vipContent.locked.video')} />
                </div>
                <div className="video-card__info">
                  <p className="video-card__name">{video.name}</p>
                </div>
              </div>
            ) : (
              <div
                key={video.id}
                className="video-card"
                role="button"
                tabIndex={0}
                onClick={() => handlePlayVideo(video)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handlePlayVideo(video);
                  }
                }}
              >
                <div className="video-card__media">
                  <VideoCardThumbnail
                    thumbnailUrl={video.thumbnailUrl}
                    videoUrl={video.videoUrl}
                    alt={video.title || video.name}
                    className="video__preview"
                  />

                  <div className="video-card__overlay">
                    {isOwnVideo(video) && (
                      <button
                        type="button"
                        className="video-card__delete"
                        onClick={(e) => requestDeleteVideo(e, video)}
                        aria-label={t("videoUi.delete")}
                      >
                        <img
                          src={profileIcons.closeBlack}
                          alt=""
                          className="video-card__deleteIcon"
                        />
                      </button>
                    )}

                    {canChangeVip(video) && (
                      <button
                        type="button"
                        className={`video-card__vip${video.visibility === 'VIP' ? ' is-vip' : ''}`}
                        onClick={(e) => handleToggleVip(e, video)}
                        disabled={vipLoadingId === video.id}
                        aria-label={t(video.visibility === 'VIP' ? 'vipContent.makePublic' : 'vipContent.makeVip')}
                        title={t(video.visibility === 'VIP' ? 'vipContent.makePublic' : 'vipContent.makeVip')}
                      >
                        <img src={profileIcons.lockBlack} alt="" />
                        {video.visibility === 'VIP' ? <span>{t('uiText.vip')}</span> : null}
                      </button>
                    )}

                    <button
                      type="button"
                      className={`video-card__save ${video.isSavedByMe ? 'active' : ''}`}
                      onClick={(e) => handleToggleSave(e, video)}
                      disabled={saveLoadingId === video.id}
                      aria-label={video.isSavedByMe ? t("videoUi.unsave") : t("videoUi.save")}
                      aria-pressed={video.isSavedByMe}
                    >
                      <img src={profileIcons.savedPost} alt="" className="video-card__saveIcon" />
                    </button>

                    <button
                      type="button"
                      className="video-card__play"
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePlayVideo(video);
                      }}
                      aria-label={t("videoUi.play")}
                    >
                      <img className="video__playIcon" src={profileIcons.playVideo} alt="" />
                    </button>
                  </div>
                </div>

                <div className="video-card__info">
                  <div className="video-card__meta">
                    {video.title && <p className="video-card__title">{video.title}</p>}
                    <p className="video-card__name">{video.name}</p>
                    {video.location && (
                      <div className="video-card__location">
                        <img
                          className="video__locationIcon"
                          src={profileIcons.locationVideo}
                          alt=""
                        />
                        <p className="video__locationText">{video.location}</p>
                      </div>
                    )}
                  </div>

                  <div className="video-card__stats">
                    {video.canLike === false ? null : (
                      <button
                        type="button"
                        className={`video-card__like ${video.isLikedByMe ? 'active' : ''}`}
                        onClick={(e) => handleToggleLike(e, video)}
                        disabled={likeLoadingId === video.id}
                        aria-label={video.isLikedByMe ? t("videoUi.unlike") : t("videoUi.like")}
                        aria-pressed={video.isLikedByMe}
                      >
                        <img className="video-card__likeIcon" src={profileIcons.heartVideo} alt="" />
                        <span className="video-card__likeCount">{video.likes}</span>
                      </button>
                    )}
                    <span className="video__statsWrapper">
                      <img
                        className="video__statsIcon video__statsIcon--views"
                        src={profileIcons.eyeOff}
                        alt={t("videoUi.views")}
                      />{' '}
                      {video.views}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <VideoUploadModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        onCreated={handleVideoCreated}
      />

      <VideoPlayerModal
        video={selectedVideo}
        isOpen={Boolean(selectedVideo)}
        onClose={() => setSelectedVideo(null)}
        onNext={handleNextVideo}
        onPrev={handlePrevVideo}
        hasNext={getSelectedVideoIndex() < displayedVideos.length - 1}
        hasPrev={getSelectedVideoIndex() > 0}
        isAuthorFollowed={isSelectedAuthorFollowed}
        onFollowAuthor={handleFollowAuthor}
        onOpenAuthor={(username) => {
          if (username) {
            navigate(`/profile/${encodeURIComponent(username)}`);
          }
        }}
        isAuthed={isAuthed}
        currentUserId={currentUser?.id}
        onViewRecorded={handleViewRecorded}
        onToggleLike={handleToggleLike}
        onToggleSave={handleToggleSave}
        likeLoadingId={likeLoadingId}
        saveLoadingId={saveLoadingId}
        canDelete={Boolean(selectedVideo && isOwnVideo(selectedVideo))}
        onDeleteRequest={() => requestDeleteVideo(null, selectedVideo)}
      />

      <DeletePostConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onCancel={handleCancelDeleteVideo}
        onConfirm={handleConfirmDeleteVideo}
        confirming={isDeletingVideo}
        title={t("videoUi.deleteTitle")}
        description={t("videoUi.deleteDescription")}
        confirmLabel={isDeletingVideo ? t("videoUi.deleting") : t("videoUi.deleteAction")}
        cancelLabel={t("common.cancel")}
      />
    </div>
  );
};

export default Video;
