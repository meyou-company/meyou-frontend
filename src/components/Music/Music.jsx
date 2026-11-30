import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import Header from '../Navigation/Header';
import profileIcons from '../../constants/profileIcons';
import MusicEmptyState from './MusicEmptyState';
import MusicSectionBlock from './MusicSectionBlock';
import MusicSidebar from './MusicSidebar';
import MusicPlayerBar from './MusicPlayerBar';
import MusicFullscreenPlayer from './MusicFullscreenPlayer';
import MusicTrackContextMenu from './MusicTrackContextMenu';
import {
  INITIAL_MOCK_TRACKS,
  MUSIC_GENRE_IDS,
  RECENT_TRACK_IDS,
} from './musicMockData';
import {
  filterTracksByQuery,
  tracksByIds,
  tracksForTab,
  tracksLiked,
  tracksWithTag,
} from './musicUtils';
import './Music.scss';

const MusicUploadModal = lazy(() => import('./MusicUploadModal'));

const TAB_IDS = ['forYou', 'myMusic', 'playlists', 'myUploads'];

export default function Music() {
  const { t } = useTranslation();
  const [tracks, setTracks] = useState(INITIAL_MOCK_TRACKS);
  const [activeTab, setActiveTab] = useState('forYou');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(() => window.innerWidth >= 1024);
  const [menuState, setMenuState] = useState({ open: false, track: null, rect: null });

  const [playerTrack, setPlayerTrack] = useState(null);
  const [playerVisible, setPlayerVisible] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progressSec, setProgressSec] = useState(0);
  const [shuffleOn, setShuffleOn] = useState(false);
  const [repeatOn, setRepeatOn] = useState(false);
  const [volume, setVolume] = useState(72);
  const [playerFullscreen, setPlayerFullscreen] = useState(false);
  const isPlayerMobile = !isDesktop;

  const tabs = useMemo(
    () => TAB_IDS.map((id) => ({ id, label: t(`musicUi.tabs.${id}`) })),
    [t],
  );
  const tabBtnRefs = useRef({});

  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const el = tabBtnRefs.current[activeTab];
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [activeTab]);


  const tabTracks = useMemo(() => tracksForTab(tracks, activeTab), [tracks, activeTab]);
  const searched = useMemo(() => filterTracksByQuery(tabTracks, search), [tabTracks, search]);

  const recommended = useMemo(() => tracksWithTag(searched, 'recommended').slice(0, 6), [searched]);
  const popular = useMemo(() => tracksWithTag(searched, 'popular').slice(0, 5), [searched]);
  const recent = useMemo(() => tracksByIds(searched, RECENT_TRACK_IDS), [searched]);
  const favorites = useMemo(() => tracksLiked(searched).slice(0, 6), [searched]);

  const queue = useMemo(() => {
    if (activeTab === 'forYou') return [...recommended, ...popular];
    return searched;
  }, [activeTab, recommended, popular, searched]);

  const notifyUnavailable = useCallback(() => {
    toast.message(t('musicUi.actionNotAvailable'));
  }, [t]);

  const patchTrack = useCallback((id, patch) => {
    setTracks((prev) => prev.map((tr) => (tr.id === id ? { ...tr, ...patch } : tr)));
    setPlayerTrack((prev) => (prev?.id === id ? { ...prev, ...patch } : prev));
  }, []);

  const handlePlay = useCallback((track) => {
    setPlayerTrack(track);
    setPlayerVisible(true);
    setProgressSec(0);
    setIsPlaying(false);
  }, []);

  const handleTogglePlay = useCallback(() => {
    if (!playerTrack) return;
    setIsPlaying((p) => !p);
  }, [playerTrack]);

  const handleNext = useCallback(() => {
    if (!playerTrack || !queue.length) return;
    const idx = queue.findIndex((tr) => tr.id === playerTrack.id);
    const next = queue[idx + 1] || queue[0];
    if (next) handlePlay(next);
  }, [playerTrack, queue, handlePlay]);

  const handlePrev = useCallback(() => {
    if (!playerTrack || !queue.length) return;
    const idx = queue.findIndex((tr) => tr.id === playerTrack.id);
    const prev = queue[idx - 1] || queue[queue.length - 1];
    if (prev) handlePlay(prev);
  }, [playerTrack, queue, handlePlay]);

  const handleToggleLike = useCallback(
    (track) => {
      patchTrack(track.id, { isLiked: !track.isLiked });
    },
    [patchTrack],
  );

  const handleToggleLibrary = useCallback(
    (track) => {
      patchTrack(track.id, { inLibrary: !track.inLibrary });
    },
    [patchTrack],
  );

  const handleOpenMenu = useCallback((e, track) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setMenuState({ open: true, track, rect });
  }, []);

  const handleMenuAction = useCallback(
    (actionId, track) => {
      if (actionId === 'delete' && track.isOwn) {
        setTracks((prev) => prev.filter((tr) => tr.id !== track.id));
        if (playerTrack?.id === track.id) {
          setPlayerTrack(null);
          setPlayerVisible(false);
          setIsPlaying(false);
        }
        toast.success(t('musicUi.menu.deletedLocal'));
        return;
      }
      if (actionId === 'edit' && track.isOwn) {
        toast.message(t('musicUi.actionNotAvailable'));
        return;
      }
      notifyUnavailable();
    },
    [notifyUnavailable, playerTrack?.id, t],
  );

  const listEmptyVariant = useMemo(() => {
    if (search.trim()) return 'search';
    if (activeTab === 'myMusic') return 'library';
    if (activeTab === 'myUploads') return 'uploads';
    if (activeTab === 'playlists') return 'playlists';
    return 'default';
  }, [activeTab, search]);

  const showForYouSections = activeTab === 'forYou' && !search.trim();
  const hasList = searched.length > 0;
  const hasSectionContent =
    showForYouSections &&
    (recommended.length || popular.length || recent.length || favorites.length);

  const sectionProps = {
    onPlay: handlePlay,
    onTogglePlay: handleTogglePlay,
    onToggleLike: handleToggleLike,
    onToggleLibrary: handleToggleLibrary,
    onOpenMenu: handleOpenMenu,
    currentTrackId: playerTrack?.id,
    isPlaying,
    compact: isPlayerMobile,
  };

  return (
    <div
      className={`music${playerVisible ? ' music--hasPlayer' : ''}${playerVisible && isPlayerMobile ? ' music--hasPlayerMobile' : ''}${playerFullscreen ? ' music--playerFullscreen' : ''}`}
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
          value={search}
          onChange={(e) => setSearch(e.target.value)}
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
                className={`music__tab${activeTab === tab.id ? ' is-active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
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
          {MUSIC_GENRE_IDS.map((id) => (
            <li key={id}>
              <button type="button" className="musicGenres__chip" onClick={notifyUnavailable}>
                {t(`musicUi.genres.${id}`)}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className={`music__layout${isDesktop ? ' music__layout--desktop' : ''}`}>
        <div className="music__mainCol">
          {loadError ? (
            <MusicEmptyState
              variant="error"
              onRetry={() => {
                setLoadError('');
                setLoading(false);
              }}
            />
          ) : loading ? (
            <div className="musicState musicState--loading" role="status">
              {t('musicUi.loading')}
            </div>
          ) : (
            <>
              {showForYouSections ? (
                <>
                  <MusicSectionBlock sectionId="recommended" tracks={recommended} {...sectionProps} />
                  <MusicSectionBlock sectionId="popular" tracks={popular} {...sectionProps} />
                  <MusicSectionBlock sectionId="recent" tracks={recent} {...sectionProps} />
                  <MusicSectionBlock sectionId="favorites" tracks={favorites} {...sectionProps} />
                </>
              ) : null}

              {!showForYouSections ? (
                hasList ? (
                  <MusicSectionBlock sectionId="library" tracks={searched} {...sectionProps} />
                ) : (
                  <MusicEmptyState variant={listEmptyVariant} />
                )
              ) : null}

              {showForYouSections && !hasSectionContent ? (
                <MusicEmptyState variant="default" />
              ) : null}
            </>
          )}
        </div>

        {isDesktop ? <MusicSidebar onUnavailable={notifyUnavailable} /> : null}
      </div>

      {playerVisible && playerTrack && !playerFullscreen ? (
        <MusicPlayerBar
          track={playerTrack}
          isPlaying={isPlaying}
          progressSec={progressSec}
          shuffleOn={shuffleOn}
          repeatOn={repeatOn}
          volume={volume}
          isLiked={playerTrack.isLiked}
          layout={isPlayerMobile ? 'mobile' : 'desktop'}
          onTogglePlay={handleTogglePlay}
          onPrev={handlePrev}
          onNext={handleNext}
          onToggleShuffle={() => setShuffleOn((v) => !v)}
          onToggleRepeat={() => setRepeatOn((v) => !v)}
          onVolumeChange={setVolume}
          onSeek={setProgressSec}
          onToggleLike={handleToggleLike}
          onClose={() => {
            setPlayerVisible(false);
            setIsPlaying(false);
          }}
          onExpand={() => setPlayerFullscreen(true)}
        />
      ) : null}

      {playerFullscreen && playerTrack ? (
        <MusicFullscreenPlayer
          track={playerTrack}
          isPlaying={isPlaying}
          progressSec={progressSec}
          shuffleOn={shuffleOn}
          repeatOn={repeatOn}
          isLiked={playerTrack.isLiked}
          onTogglePlay={handleTogglePlay}
          onPrev={handlePrev}
          onNext={handleNext}
          onToggleShuffle={() => setShuffleOn((v) => !v)}
          onToggleRepeat={() => setRepeatOn((v) => !v)}
          onSeek={setProgressSec}
          onToggleLike={handleToggleLike}
          onOpenMenu={handleOpenMenu}
          onCollapse={() => setPlayerFullscreen(false)}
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