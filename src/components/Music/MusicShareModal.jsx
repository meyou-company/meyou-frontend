import { useMemo, useState } from 'react';
import SharePostModal from '../PostFeed/SharePostModal';
import { musicShareApi } from '../../services/musicShareApi';
import {
  buildMusicPlaylistShareUrl,
  buildMusicTrackShareUrl,
} from '../../utils/musicShareUrl';
import { postsApi } from '../../services/postsApi';

export default function MusicShareModal({ target, isOpen, onClose }) {
  const [reposting, setReposting] = useState(false);

  const shareUrl = useMemo(() => {
    if (!target) return '';
    if (target.kind === 'playlist') return buildMusicPlaylistShareUrl(target.playlistId);
    return buildMusicTrackShareUrl(target.provider, target.externalTrackId);
  }, [target]);

  const shareText = target?.title;

  const onSendToUsers = async ({ recipientUserIds, message }) => {
    if (!target) return null;
    if (target.kind === 'playlist') {
      return musicShareApi.sharePlaylist({
        playlistId: target.playlistId,
        recipientUserIds,
        message,
      });
    }
    return musicShareApi.shareTrack({
      track: { provider: target.provider, externalTrackId: target.externalTrackId },
      recipientUserIds,
      message,
    });
  };

  const onRepostToFeed = async (text) => {
    if (!target || reposting) return;
    setReposting(true);
    try {
      const musicEmbed =
        target.kind === 'playlist'
          ? { kind: 'PLAYLIST', playlistId: target.playlistId }
          : {
              kind: 'TRACK',
              provider: target.provider,
              externalTrackId: target.externalTrackId,
            };
      await postsApi.create({ fullText: text || target.title, musicEmbed });
    } finally {
      setReposting(false);
    }
  };

  if (!target) return null;

  return (
    <SharePostModal
      post={{ id: 'music-share', shortText: target.title }}
      isOpen={isOpen}
      onClose={onClose}
      onSendToUsers={onSendToUsers}
      onRepostToFeed={onRepostToFeed}
      shareUrl={shareUrl}
      shareText={shareText}
    />
  );
}