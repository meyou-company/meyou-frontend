import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import Header from '../Navigation/Header';
import profileIcons from '../../constants/profileIcons';
import { useMusicPage } from '../../hooks/useMusicPage';
import MusicEmptyState from './MusicEmptyState';
import MusicSectionBlock from './MusicSectionBlock';
import MusicSidebar from './MusicSidebar';
import MusicPlayerBar from './MusicPlayerBar';
import MusicFullscreenPlayer from './MusicFullscreenPlayer';
import MusicTrackContextMenu from './MusicTrackContextMenu';
import './Music.scss';

const MusicUploadModal = lazy(() => import('./MusicUploadModal'));

const TAB_IDS = ['forYou', 'myMusic', 'playlists', 'myUploads'];

export default function Music() {
  const { t } = useTranslation();
  const music = useMusicPage();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(() => window.innerWidth >= 1024);
  const [menuState, setMenuState] = useState({ open: false, track: null, rect: null });
  const tabBtnRefs = useRef({});

  const tabs = useMemo(
    () => TAB_IDS.map((id) => ({ id, label: t(`musicUi.tabs.${id}`) })),
    [t],
  );

  const isPlayerMobile = !isDesktop;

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

  const handleMenuAction = useCallback(
    (actionId, track) => {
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
    [notifyUnavailable, t],
  );

  const showForYouSections = music.activeTab === 'forYou' && !music.debouncedSearch;
  const hasList = music.searched.length > 0;
  const hasSectionContent =
    showForYouSections &&
    (music.recommended.length ||
      music.popular.length ||
      music.recent.length ||
      music.favorites.length);

  const sectionProps = {
    onPlay: music.handlePlay,
    onTogglePlay: music.handleTogglePlay,
    onToggleLike: (track) => music.patchTrack(track.id, { isLiked: !track.isLiked }),
    onToggleLibrary: (track) => music.patchTrack(track.id, { inLibrary: !track.inLibrary }),
    onOpenMenu: handleOpenMenu,
    currentTrackId: music.playerTrack?.id,
    isPlaying: music.isPlaying,
    compact: isPlayerMobile,
  };

  const handleGenreClick = (genreId) => {
    music.setSelectedGenre((prev) => (prev === genreId ? '' : genreId));
  };

  return (
    <div
      className={`music${music.playerVisible ? ' music--hasPlayer' : ''}${music.playerVisible && isPlayerMobile ? ' music--hasPlayerMobile' : ''}${music.playerFullscreen ? ' music--playerFullscreen' : ''}`}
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

              {!showForYouSections ? (
                hasList ? (
                  <MusicSectionBlock sectionId="library" tracks={music.searched} {...sectionProps} />
                ) : (
                  <MusicEmptyState variant={music.emptyVariant} />
                )
              ) : null}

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

        {isDesktop ? <MusicSidebar onUnavailable={notifyUnavailable} /> : null}
      </div>

      {music.playerVisible && music.playerTrack && !music.playerFullscreen ? (
        <MusicPlayerBar
          track={music.playerTrack}
          isPlaying={music.isPlaying}
          progressSec={music.progressSec}
          shuffleOn={music.shuffleOn}
          repeatOn={music.repeatOn}
          volume={music.volume}
          isLiked={music.playerTrack.isLiked}
          layout={isPlayerMobile ? 'mobile' : 'desktop'}
          onTogglePlay={music.handleTogglePlay}
          onPrev={music.handlePrev}
          onNext={music.handleNext}
          onToggleShuffle={() => music.setShuffleOn((v) => !v)}
          onToggleRepeat={() => music.setRepeatOn((v) => !v)}
          onVolumeChange={music.setVolume}
          onSeek={music.handleSeek}
          onToggleLike={(track) => music.patchTrack(track.id, { isLiked: !track.isLiked })}
          onClose={() => {
            music.setPlayerVisible(false);
            music.stopPlayback();
          }}
          onExpand={() => music.setPlayerFullscreen(true)}
        />
      ) : null}

      {music.playerFullscreen && music.playerTrack ? (
        <MusicFullscreenPlayer
          track={music.playerTrack}
          isPlaying={music.isPlaying}
          progressSec={music.progressSec}
          shuffleOn={music.shuffleOn}
          repeatOn={music.repeatOn}
          isLiked={music.playerTrack.isLiked}
          onTogglePlay={music.handleTogglePlay}
          onPrev={music.handlePrev}
          onNext={music.handleNext}
          onToggleShuffle={() => music.setShuffleOn((v) => !v)}
          onToggleRepeat={() => music.setRepeatOn((v) => !v)}
          onSeek={music.handleSeek}
          onToggleLike={(track) => music.patchTrack(track.id, { isLiked: !track.isLiked })}
          onOpenMenu={handleOpenMenu}
          onCollapse={() => music.setPlayerFullscreen(false)}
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
          <MusicUploadModal isOpen={uploadOpen} onClose={() => setUploadOpen(false)} />
        </Suspense>
      ) : null}
    </div>
  );
}