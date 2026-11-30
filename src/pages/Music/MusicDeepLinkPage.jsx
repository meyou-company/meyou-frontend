import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { musicShareApi } from '../../services/musicShareApi';
import MusicShareCard from '../../components/Music/MusicShareCard';
import { mapApiTrackToUi } from '../../components/Music/musicTrackModel';
import { useMusicPlayerStore } from '../../zustand/useMusicPlayerStore';

export default function MusicDeepLinkPage() {
  const { provider, trackId, playlistId } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const playTrack = useMusicPlayerStore((s) => s.playTrack);
  const [state, setState] = useState({ loading: true, card: null, playlist: null, error: '' });

  useEffect(() => {
    let alive = true;
    const run = async () => {
      setState({ loading: true, card: null, playlist: null, error: '' });
      try {
        if (playlistId) {
          const data = await musicShareApi.fetchPlaylist(playlistId);
          if (!alive) return;
          setState({ loading: false, card: null, playlist: data, error: '' });
          return;
        }
        if (provider && trackId) {
          const card = await musicShareApi.fetchTrackCard(provider, trackId);
          if (!alive) return;
          setState({ loading: false, card, playlist: null, error: '' });
        }
      } catch {
        if (alive) {
          setState({
            loading: false,
            card: null,
            playlist: null,
            error: t('musicUi.share.unavailable'),
          });
        }
      }
    };
    void run();
    return () => {
      alive = false;
    };
  }, [playlistId, provider, trackId, t]);

  if (state.loading) {
    return (
      <div className="musicDeepLink musicDeepLink--loading" role="status">
        {t('musicUi.loading')}
      </div>
    );
  }

  if (state.error) {
    return (
      <div className="musicDeepLink musicDeepLink--error">
        <p>{state.error}</p>
        <button type="button" onClick={() => navigate('/music')}>
          {t('musicUi.share.backToMusic')}
        </button>
      </div>
    );
  }

  if (state.playlist?.playlist) {
    const pl = state.playlist.playlist;
    const tracks = (state.playlist.tracks ?? []).filter((c) => c && !c.unavailable);
    return (
      <div className="musicDeepLink">
        <header className="musicDeepLink__head">
          <h1>{pl.title}</h1>
          <p>{t('musicUi.playlists.trackCount', { count: pl.trackCount ?? tracks.length })}</p>
        </header>
        <ul className="musicDeepLink__list">
          {tracks.map((row) => (
            <li key={`${row.provider}:${row.externalTrackId}`}>
              <MusicShareCard card={row} compact />
            </li>
          ))}
        </ul>
        <footer className="musicDeepLink__footer">
          <button
            type="button"
            onClick={() => {
              const uiTracks = tracks
                .filter((r) => r.playbackAllowed)
                .map((r) =>
                  mapApiTrackToUi({
                    provider: r.provider,
                    externalId: r.externalTrackId,
                    title: r.title,
                    artist: r.artist,
                    duration: r.durationSec,
                    artwork: r.artworkUrl ? { url: r.artworkUrl } : null,
                    playbackAllowed: r.playbackAllowed,
                    isStreamable: r.playbackAllowed,
                  }),
                );
              if (uiTracks[0]) void playTrack(uiTracks[0], { queue: uiTracks });
            }}
          >
            {t('musicUi.library.playAll')}
          </button>
          <button type="button" onClick={() => navigate('/music')}>
            {t('musicUi.share.backToMusic')}
          </button>
        </footer>
      </div>
    );
  }

  if (state.card) {
    return (
      <div className="musicDeepLink">
        <MusicShareCard card={state.card} />
        <button type="button" className="musicDeepLink__back" onClick={() => navigate('/music')}>
          {t('musicUi.share.backToMusic')}
        </button>
      </div>
    );
  }

  return null;
}