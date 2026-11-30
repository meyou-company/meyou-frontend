/** Extract music share payload from a messenger message (stage 7). */
export function getMusicShareFromMessage(message) {
  if (!message) return null;
  const type = String(message.type || '').toUpperCase();
  if (type !== 'MUSIC_SHARE') return null;
  const meta = message.metadata;
  if (!meta || typeof meta !== 'object') return null;
  const block = meta.musicShare;
  if (!block || typeof block !== 'object') return null;
  return block;
}

export function musicSharePreviewLabel(block, t) {
  if (!block) return '';
  const track = block.track;
  const playlist = block.playlist;
  if (track?.title) {
    const artist = track.artist ? ` — ${track.artist}` : '';
    return `${track.title}${artist}`;
  }
  if (playlist?.title) {
    return t('musicUi.share.playlistPreview', {
      title: playlist.title,
      defaultValue: `Playlist: ${playlist.title}`,
    });
  }
  return t('musicUi.share.messagePreview', { defaultValue: 'Shared music' });
}