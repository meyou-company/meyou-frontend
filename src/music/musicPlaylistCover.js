import { musicLibraryApi } from '../services/musicLibraryApi';
import { musicUploadApi } from '../services/musicUploadApi';

/** Same image types the music upload flow accepts for covers. */
export const MUSIC_PLAYLIST_COVER_ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const MUSIC_PLAYLIST_COVER_MAX_BYTES = 5 * 1024 * 1024;

/**
 * @param {File | null | undefined} file
 * @returns {string | null} i18n key of the problem, or null when the file is fine
 */
export function validatePlaylistCoverFile(file) {
  if (!file) return null;
  if (!ALLOWED_TYPES.has(file.type)) return 'musicUi.playlists.cover.invalid';
  if (file.size > MUSIC_PLAYLIST_COVER_MAX_BYTES) return 'musicUi.playlists.cover.invalid';
  return null;
}

/**
 * Uploads a custom cover for an existing playlist through the existing API:
 * presign (owner-checked on the server) → direct Cloudinary upload.
 * @returns {Promise<string>} cover URL to save with `coverMode: 'CUSTOM'`
 */
export async function uploadPlaylistCover(playlistId, file, signal) {
  const presign = await musicLibraryApi.presignPlaylistCover(playlistId, signal);
  const uploaded = await musicUploadApi.cloudinaryDirectUpload(presign, file, { signal });
  const url = uploaded?.secure_url ?? uploaded?.secureUrl;
  if (!url) throw new Error('Cover upload returned no URL');
  return url;
}
