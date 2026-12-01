import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import Header from '../Navigation/Header';
import profileIcons from '../../constants/profileIcons';
import { useMusicPage } from '../../hooks/useMusicPage';
import { useMusicPlayerStore } from '../../zustand/useMusicPlayerStore';
import MusicEmptyState from './MusicEmptyState';
import MusicSectionBlock from './MusicSectionBlock';
import MusicSidebar from './MusicSidebar';
import MusicPlayerBar from './MusicPlayerBar';
import MusicFullscreenPlayer from './MusicFullscreenPlayer';
import MusicTrackContextMenu from './MusicTrackContextMenu';
import MusicMyMusicPanel from './MusicMyMusicPanel';
import MusicPlaylistsPanel from './MusicPlaylistsPanel';
import MusicMyUploadsPanel from './MusicMyUploadsPanel';
import { useMusicUploads } from '../../hooks/useMusicUploads';
import { musicUploadApi } from '../../services/musicUploadApi';
import MusicPlaylistDetailModal from './MusicPlaylistDetailModal';
import MusicAddToPlaylistModal from './MusicAddToPlaylistModal';
import MusicShareModal from './MusicShareModal';
import './Music.scss';

const MusicUploadModal = lazy(() => import('./MusicUploadModal'));

const TAB_IDS = ['forYou', 'myMusic', 'playlists', 'myUploads'];

export default function Music() {
  const { t } = useTranslation();
  const music = useMusicPage();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(() => window.innerWidth >= 1024);
  const [menuState, setMenuState] = useState({ open: false, track: null, rect: null });
  const [playlistDetail, setPlaylistDetail] = useState(null);
  const [addToPlaylistTrack, setAddToPlaylistTrack] = useState(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareTarget, setShareTarget] = useState(null);
  const tabBtnRefs = useRef({});
  const uploads = useMusicUploads({ enabled: music.userUploadsEnabled && music.catalogReady });

  const currentTrack = useMusicPlayerStore((s) => s.currentTrack);
  const isPlaying = useMusicPlayerStore((s) => s.isPlaying);
  const currentTime = useMusicPlayerStore((s) => s.currentTime);
  const volume = useMusicPlayerStore((s) => s.volume);
  const isMuted = useMusicPlayerStore((s) => s.isMuted);
  const shuffle = useMusicPlayerStore((s) => s.shuffle);
  const repeatMode = useMusicPlayerStore((s) => s.repeatMode);
  const musicPageFullscreen = useMusicPlayerStore((s) => s.musicPageFullscreen);
  const togglePlay = useMusicPlayerStore((s) => s.togglePlay);
  const playNext = useMusicPlayerStore((s) => s.playNext);
  const playPrev = useMusicPlayerStore((s) => s.playPrev);
  const toggleShuffle = useMusicPlayerStore((s) => s.toggleShuffle);
  const cycleRepeatMode = useMusicPlayerStore((s) => s.cycleRepeatMode);
  const setVolume = useMusicPlayerStore((s) => s.setVolume);
  const toggleMute = useMusicPlayerStore((s) => s.toggleMute);
  const seek = useMusicPlayerStore((s) => s.seek);
  const dismissPlayer = useMusicPlayerStore((s) => s.dismissPlayer);
  const setMusicPageFullscreen = useMusicPlayerStore((s) => s.setMusicPageFullscreen);

  const tabs = useMemo(
    () => TAB_IDS.map((id) => ({ id, label: t(`musicUi.tabs.${id}`) })),
    [t],
  );

  const isPlayerMobile = !isDesktop;
  const playerVisible = Boolean(currentTrack);
  const repeatOn = repeatMode !== 'off';

  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const el = tabBtnRefs.current[music.activeTab];
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [music.activeTab]);

  const notifyUnavailable = useCallback(() => {
    toast.message(t('musicUi.actionNotAvailable'));
  }, [t]);

  const handleOpenMenu = useCallback((e, track) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setMenuState({ open: true, track, rect });
  }, []);

  const openShareTrack = useCallback(
    (track) => {
      if (!music.sharingEnabled) {
        notifyUnavailable();
        return;
      }
      setShareTarget({
        kind: 'track',
        provider: track.provider,
        externalTrackId: track.externalId,
        title: track.title,
      });
      setShareOpen(true);
    },
    [music.sharingEnabled, notifyUnavailable],
  );

  const handleMenuAction = useCallback(
    (actionId, track) => {
      if (actionId === 'share') {
        openShareTrack(track);
        return;
      }
      if (actionId === 'playlist') {
        setAddToPlaylistTrack(track);
        setMenuState({ open: false, track: null, rect: null });
        return;
      }
      if (actionId === 'delete' && track.isOwn) {
        toast.message(t('musicUi.actionNotAvailable'));
        return;
      }
      if (actionId === 'edit' && track.isOwn) {
        toast.message(t('musicUi.actionNotAvailable'));
        return;
      }
      notifyUnavailable();
    },
    [notifyUnavailable, openShareTrack, t],
  );

  const showForYouSections = music.showForYouSections;
  const isMyMusic = music.activeTab === 'myMusic';
  const isPlaylists = music.activeTab === 'playlists';
  const isMyUploads = music.activeTab === 'myUploads';

  const loadUploads = uploads.loadUploads;
  // `uploads` is a new object every render (player ticks); depend on the stable loader.
  useEffect(() => {
    if (isMyUploads && music.userUploadsEnabled) {
      void loadUploads();
    }
  }, [isMyUploads, music.userUploadsEnabled, loadUploads]);
  const hasList = music.searched.length > 0;
  const hasSectionContent =
    showForYouSections &&
    (music.recommended.length ||
      music.popular.length ||
      music.recent.length ||
      music.favorites.length);

  const sectionProps = {
    onPlay: music.handlePlay,
    onTogglePlay: () => void togglePlay(),
    onToggleLike: (track) => void music.toggleLike(track),
    onToggleLibrary: (track) => void music.toggleLibrary(track),
    onOpenMenu: handleOpenMenu,
    currentTrackId: currentTrack?.id,
    isPlaying,
    compact: isPlayerMobile,
  };

  const handleGenreClick = (genreId) => {
    music.setSelectedGenre((prev) => (prev === genreId ? '' : genreId));
  };

  return (
    <div
      className={`music${playerVisible ? ' music--hasPlayer' : ''}${playerVisible && isPlayerMobile ? ' music--hasPlayerMobile' : ''}${musicPageFullscreen ? ' music--playerFullscreen' : ''}`}
    >
      <Header alwaysVisible />

      <header className="music__top">
        <h1 className="music__title">{t('music.title')}</h1>
        <button type="button" className="music__uploadBtn" onClick={() => setUploadOpen(true)}>
          <img src={profileIcons.plusBlack} alt="" className="music__uploadIcon" />
          <span>{t('musicUi.uploadCta')}</span>
        </button>
      </header>

      <div className="music__searchWrap">
        <img src={profileIcons.searchMagnifier} alt="" className="music__searchIcon" />
        <input
          type="search"
          className="music__search"
          value={music.search}
          onChange={(e) => music.setSearch(e.target.value)}
          placeholder={t('musicUi.searchPlaceholder')}
          aria-label={t('musicUi.searchPlaceholder')}
        />
      </div>

      <nav className="music__tabs" aria-label={t('music.title')}>
        <ul className="music__tabsList">
          {tabs.map((tab) => (
            <li key={tab.id}>
              <button
                ref={(node) => {
                  if (node) tabBtnRefs.current[tab.id] = node;
                }}
                type="button"
                className={`music__tab${music.activeTab === tab.id ? ' is-active' : ''}`}
                onClick={() => music.setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {showForYouSections ? (
        <div className="musicGenres">
          <h2 className="musicGenres__title">{t('musicUi.sections.genres')}</h2>
          <ul className="musicGenres__list">
            {music.genres.map((genre) => (
              <li key={genre.id}>
                <button
                  type="button"
                  className={`musicGenres__chip${music.selectedGenre === genre.id ? ' is-active' : ''}`}
                  onClick={() => handleGenreClick(genre.id)}
                >
                  {t(`musicUi.genres.${genre.id}`, { defaultValue: genre.name })}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className={`music__layout${isDesktop ? ' music__layout--desktop' : ''}`}>
        <div className="music__mainCol">
          {music.loadError ? (
            <MusicEmptyState
              variant="error"
              onRetry={() => {
                void music.reloadCatalog();
              }}
            />
          ) : music.loading && !music.catalogReady ? (
            <div className="musicState musicState--loading" role="status">
              {t('musicUi.loading')}
            </div>
          ) : isMyMusic ? (
            <MusicMyMusicPanel
              library={music.library}
              sectionProps={sectionProps}
              onPlayAll={music.handlePlayAll}
            />
          ) : isPlaylists ? (
            <MusicPlaylistsPanel
              library={music.library}
              onOpenPlaylist={(pl) => setPlaylistDetail(pl)}
              onPlayPlaylist={(pl) => void music.handlePlayPlaylist(pl)}
            />
          ) : isMyUploads ? (
            music.userUploadsEnabled ? (
              <MusicMyUploadsPanel
                items={uploads.items}
                loading={uploads.loading}
                onOpenUpload={() => setUploadOpen(true)}
                onRefresh={(row) => void uploads.refreshOne(row.id)}
                onDelete={async (row) => {
                  await musicUploadApi.deleteUpload(row.id);
                  uploads.removeLocal(row.id);
                }}
                onResubmit={async (row) => {
                  await musicUploadApi.resubmit(row.id);
                  await uploads.refreshOne(row.id);
                }}
                onEdit={() => setUploadOpen(true)}
              />
            ) : (
              <MusicEmptyState variant="uploadsDisabled" />
            )
          ) : (
            <>
              {showForYouSections ? (
                <>
                  <MusicSectionBlock sectionId="recommended" tracks={music.recommended} {...sectionProps} />
                  <MusicSectionBlock sectionId="popular" tracks={music.popular} {...sectionProps} />
                  <MusicSectionBlock sectionId="recent" tracks={music.recent} {...sectionProps} />
                  <MusicSectionBlock sectionId="favorites" tracks={music.favorites} {...sectionProps} />
                </>
              ) : null}

              {!showForYouSections && hasList ? (
                <MusicSectionBlock sectionId="library" tracks={music.searched} {...sectionProps} />
              ) : null}

              {!showForYouSections && !hasList ? <MusicEmptyState variant={music.emptyVariant} /> : null}

              {showForYouSections && !hasSectionContent ? (
                <MusicEmptyState variant={music.emptyVariant} />
              ) : null}

              {music.hasMoreTrending && showForYouSections && !music.debouncedSearch ? (
                <button
                  type="button"
                  className="music__loadMore"
                  onClick={() => void music.loadMoreTrending()}
                >
                  {t('musicUi.loadMore')}
                </button>
              ) : null}
            </>
          )}
        </div>

        {isDesktop ? (
          <MusicSidebar
            playlists={music.library.playlists}
            onOpenPlaylist={(pl) => setPlaylistDetail(pl)}
          />
        ) : null}
      </div>

      {playerVisible && currentTrack && !musicPageFullscreen ? (
        <MusicPlayerBar
          track={currentTrack}
          isPlaying={isPlaying}
          progressSec={currentTime}
          shuffleOn={shuffle}
          repeatOn={repeatOn}
          repeatMode={repeatMode}
          volume={volume}
          isMuted={isMuted}
          isLiked={currentTrack.isLiked}
          layout={isPlayerMobile ? 'mobile' : 'desktop'}
          onTogglePlay={() => void togglePlay()}
          onPrev={() => void playPrev()}
          onNext={() => void playNext()}
          onToggleShuffle={toggleShuffle}
          onToggleRepeat={cycleRepeatMode}
          onVolumeChange={setVolume}
          onToggleMute={toggleMute}
          onSeek={seek}
          onToggleLike={(track) => void music.toggleLike(track)}
          onClose={dismissPlayer}
          onExpand={() => setMusicPageFullscreen(true)}
        />
      ) : null}

      {musicPageFullscreen && currentTrack ? (
        <MusicFullscreenPlayer
          track={currentTrack}
          isPlaying={isPlaying}
          progressSec={currentTime}
          shuffleOn={shuffle}
          repeatOn={repeatOn}
          repeatMode={repeatMode}
          isLiked={currentTrack.isLiked}
          onTogglePlay={() => void togglePlay()}
          onPrev={() => void playPrev()}
          onNext={() => void playNext()}
          onToggleShuffle={toggleShuffle}
          onToggleRepeat={cycleRepeatMode}
          onSeek={seek}
          onToggleLike={(track) => void music.toggleLike(track)}
          onOpenMenu={handleOpenMenu}
          onCollapse={() => setMusicPageFullscreen(false)}
        />
      ) : null}

      <MusicAddToPlaylistModal
        isOpen={Boolean(addToPlaylistTrack)}
        track={addToPlaylistTrack}
        onClose={() => setAddToPlaylistTrack(null)}
      />

      {playlistDetail ? (
        <MusicPlaylistDetailModal
          playlist={playlistDetail}
          onClose={() => setPlaylistDetail(null)}
          sectionProps={sectionProps}
          onPlayAll={music.handlePlayAll}
          onEnqueue={(pl) => void music.handleEnqueuePlaylist(pl)}
          onDeleted={() => void music.library.loadPlaylists()}
          onSharePlaylist={(pl) => {
            if (!music.sharingEnabled) {
              notifyUnavailable();
              return;
            }
            setShareTarget({ kind: 'playlist', playlistId: pl.id, title: pl.title });
            setShareOpen(true);
          }}
        />
      ) : null}

      <MusicTrackContextMenu
        isOpen={menuState.open}
        anchorRect={menuState.rect}
        track={menuState.track}
        onClose={() => setMenuState({ open: false, track: null, rect: null })}
        onAction={handleMenuAction}
      />

      {uploadOpen ? (
        <Suspense fallback={null}>
          <MusicUploadModal
            isOpen={uploadOpen}
            onClose={() => setUploadOpen(false)}
            onCompleted={() => void uploads.loadUploads()}
          />
        </Suspense>
      ) : null}

      <MusicShareModal
        target={shareTarget}
        isOpen={shareOpen}
        onClose={() => {
          setShareOpen(false);
          setShareTarget(null);
        }}
      />
    </div>
  );
}