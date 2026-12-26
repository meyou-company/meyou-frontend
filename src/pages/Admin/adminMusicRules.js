/** From which states the server accepts a decision (`MusicModerationService`). */
const ALLOWED_FROM = {
  APPROVE: ['PENDING_REVIEW', 'REJECTED', 'BLOCKED'],
  REJECT: ['PENDING_REVIEW', 'APPROVED'],
  BLOCK: ['PENDING_REVIEW', 'APPROVED', 'REJECTED'],
};

/** Without a file there is nothing to approve. */
export function canDecide(track, action) {
  if (action === 'APPROVE' && track.hasAudio === false) return false;
  return ALLOWED_FROM[action].includes(track.moderationStatus);
}
