import { api, apiPath } from './api';

function musicRequest(method, url, data, signal) {
  return api.request({ method, url: apiPath(url), data, signal });
}

export const musicShareApi = {
  async shareTrack(body, signal) {
    const { data } = await musicRequest('post', '/music/share/tracks', body, signal);
    return data;
  },
  async sharePlaylist(body, signal) {
    const { data } = await musicRequest('post', '/music/share/playlists', body, signal);
    return data;
  },
  async fetchTrackCard(provider, externalTrackId, signal) {
    const { data } = await musicRequest(
      'get',
      `/music/share/tracks/${encodeURIComponent(provider)}/${encodeURIComponent(externalTrackId)}`,
      undefined,
      signal,
    );
    return data;
  },
  async fetchPlaylist(playlistId, signal) {
    const { data } = await musicRequest(
      'get',
      `/music/share/playlists/${encodeURIComponent(playlistId)}`,
      undefined,
      signal,
    );
    return data;
  },
  async batchMetadata(tracks, signal) {
    const { data } = await musicRequest('post', '/music/share/metadata/batch', { tracks }, signal);
    return data;
  },
  async fetchProfileMusic(userId, signal) {
    const { data } = await musicRequest(
      'get',
      `/music/share/users/${encodeURIComponent(userId)}/profile`,
      undefined,
      signal,
    );
    return data;
  },
};