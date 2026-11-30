import { useTranslation } from 'react-i18next';
import './MusicShareCard.scss';
import { useNavigate } from 'react-router-dom';
import { useMusicPlayerStore } from '../../zustand/useMusicPlayerStore';
import { mapApiTrackToUi } from './musicTrackModel';

export default function MusicShareCard({ card, compact = false, onShare }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const playTrack = useMusicPlayerStore((s) => s.playTrack);
  const current = useMusicPlayerStore((s) => s.currentTrack);
  const isPlaying = useMusicPlayerStore((s) => s.isPlaying);
  const togglePlay = useMusicPlayerStore((s) => s.togglePlay);

  if (!card) return null;
  const unavailable = card.unavailable === true;
  const isActive =
    !unavailable &&
    current?.provider === card.provider &&
    current?.externalId === card.externalTrackId;
  const playing = isActive && isPlaying;

  const onPlayPause = () => {
    if (unavailable || !card.playbackAllowed) return;
    if (isActive) {
      void togglePlay();
      return;
    }
    void playTrack(
      mapApiTrackToUi({
        provider: card.provider,
        externalId: card.externalTrackId,
        title: card.title,
        artist: card.artist,
        duration: card.durationSec,
        artwork: card.artworkUrl ? { url: card.artworkUrl } : null,
        playbackAllowed: card.playbackAllowed,
        isStreamable: card.playbackAllowed,
      }),
    );
  };

  return (
    <article className={`musicShareCard${compact ? ' musicShareCard--compact' : ''}`}>
      <div
        className="musicShareCard__art"
        style={card.artworkUrl ? { backgroundImage: `url(${card.artworkUrl})` } : undefined}
        aria-hidden
      />
      <div className="musicShareCard__body">
        <div className="musicShareCard__title">{card.title}</div>
        <div className="musicShareCard__artist">{card.artist}</div>
        {unavailable ? (
          <div className="musicShareCard__muted">{card.unavailableReason || t('musicUi.share.unavailable')}</div>
        ) : null}
        <div className="musicShareCard__actions">
          <button type="button" disabled={unavailable || !card.playbackAllowed} onClick={onPlayPause}>
            {playing ? t('musicUi.player.pause') : t('musicUi.player.play')}
          </button>
          <button
            type="button"
            onClick={() => navigate(card.sharePath || '/music')}
            disabled={unavailable}
          >
            {t('musicUi.share.openMusic')}
          </button>
          {onShare ? (
            <button type="button" onClick={() => onShare(card)}>
              {t('musicUi.menu.share')}
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
}