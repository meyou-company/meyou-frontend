import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { musicShareApi } from '../../services/musicShareApi';
import MusicShareCard from '../Music/MusicShareCard';

export default function PostFeedMusicEmbed({ embed }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [card, setCard] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!embed) {
      setLoading(false);
      return undefined;
    }
    let alive = true;
    setLoading(true);
    const run = async () => {
      try {
        if (embed.kind === 'PLAYLIST' && embed.playlistId) {
          const data = await musicShareApi.fetchPlaylist(embed.playlistId);
          if (!alive) return;
          setCard({ type: 'playlist', data });
        } else if (embed.provider && embed.externalTrackId) {
          const row = await musicShareApi.fetchTrackCard(embed.provider, embed.externalTrackId);
          if (alive) setCard({ type: 'track', data: row });
        }
      } catch {
        if (alive) setCard({ type: 'unavailable' });
      } finally {
        if (alive) setLoading(false);
      }
    };
    void run();
    return () => {
      alive = false;
    };
  }, [embed]);

  if (!embed) return null;
  if (loading) {
    return <div className="postMusicEmbed postMusicEmbed--loading" aria-busy="true" />;
  }
  if (!card) return null;

  if (card.type === 'playlist' && card.data?.playlist) {
    const pl = card.data.playlist;
    const tracks = card.data.tracks ?? [];
    return (
      <div className="postMusicEmbed">
        <div className="musicShareCard">
          <div
            className="musicShareCard__art"
            style={pl.coverUrl ? { backgroundImage: `url(${pl.coverUrl})` } : undefined}
            aria-hidden
          />
          <div className="musicShareCard__body">
            <div className="musicShareCard__title">{pl.title}</div>
            <div className="musicShareCard__artist">
              {t('musicUi.playlists.trackCount', { count: pl.trackCount ?? tracks.length })}
            </div>
            <button type="button" onClick={() => pl.sharePath && navigate(pl.sharePath)}>
              {t('musicUi.share.openMusic')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (card.type === 'track' && card.data) {
    return (
      <div className="postMusicEmbed">
        <MusicShareCard card={card.data} />
      </div>
    );
  }

  return (
    <div className="postMusicEmbed postMusicEmbed--unavailable">{t('musicUi.share.unavailable')}</div>
  );
}
