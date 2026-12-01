/**
 * @typedef {'unknown' | 'cleared' | 'restricted'} MusicRightsStatus
 */

/**
 * @typedef {Object} NormalizedTrackDto
 * @property {string} id
 * @property {string} externalId
 * @property {string} title
 * @property {string} artist
 * @property {number | null} duration
 * @property {string | null} genre
 * @property {MusicRightsStatus} rightsStatus
 * @property {boolean | null} isStreamable
 * @property {{ url: string | null, mirrors?: string[] } | null} [artwork]
 */

/**
 * @typedef {Object} MusicUiTrack
 * @property {string} id
 * @property {string} externalId
 * @property {string} title
 * @property {string} artist
 * @property {string} [album]
 * @property {string | null} [genre]
 * @property {number} durationSec
 * @property {string | null} artworkUrl
 * @property {string} coverGradient
 * @property {MusicRightsStatus} rightsStatus
 * @property {boolean | null} isStreamable
 * @property {boolean} isLiked
 * @property {boolean} inLibrary
 * @property {boolean} isOwn
 * @property {string[]} tags
 */

export const MUSIC_FALLBACK_GENRE_IDS = [
  'pop',
  'rock',
  'electronic',
  'jazz',
  'hiphop',
  'indie',
];
/** Upload moderation status (API enum) → `musicUi.upload.status.*` i18n key. */
export const MUSIC_UPLOAD_STATUS_KEY = {
  UPLOADING: 'uploading',
  PROCESSING: 'processing',
  PENDING_REVIEW: 'pendingReview',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  BLOCKED: 'blocked',
  REMOVED: 'removed',
  FAILED: 'failed',
};
