import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import MusicShareCard from '../Music/MusicShareCard';
import { getMusicShareFromMessage } from '../../utils/musicMessageShare';

export default function MessageMusicShare({ message }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const block = getMusicShareFromMessage(message);
  if (!block) return null;

  const track = block.track;
  const playlist = block.playlist;

  if (playlist && !track) {
    return (
      <div className="msgBubble__musicShare">
        <div className="musicShareCard musicShareCard--compact">
          <div
            className="musicShareCard__art"
            style={playlist.coverUrl ? { backgroundImage: `url(${playlist.coverUrl})` } : undefined}
            aria-hidden
          />
          <div className="musicShareCard__body">
            <div className="musicShareCard__title">{playlist.title}</div>
            <div className="musicShareCard__artist">
              {t('musicUi.playlists.trackCount', { count: playlist.trackCount ?? 0 })}
            </div>
            <button type="button" onClick={() => playlist.sharePath && navigate(playlist.sharePath)}>
              {t('musicUi.share.openMusic')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!track) return null;

  return (
    <div className="msgBubble__musicShare">
      <MusicShareCard card={track} compact />
    </div>
  );
}