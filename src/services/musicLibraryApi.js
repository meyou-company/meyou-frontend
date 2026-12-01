import { api, apiPath } from './api';

const inFlight = new Map();

function dedupeRequest(key, fn) {
  const existing = inFlight.get(key);
  if (existing) return existing;
  const promise = fn().finally(() => inFlight.delete(key));
  inFlight.set(key, promise);
  return promise;
}

/** Per-user data (flags): drop shared in-flight requests on logout / account switch. */
export function clearMusicLibraryInFlight() {
  inFlight.clear();
}

function musicGet(path, params, signal) {
  return api.get(apiPath(path), { params, signal });
}

function musicPost(path, body, signal) {
  return api.post(apiPath(path), body, { signal });
}

function musicPatch(path, body, signal) {
  return api.patch(apiPath(path), body, { signal });
}

function musicPut(path, body, signal) {
  return api.put(apiPath(path), body, { signal });
}

function musicDelete(path, signal) {
  return api.delete(apiPath(path), { signal });
}

export const musicLibraryApi = {
  async getSettings(signal) {
    const { data } = await musicGet('/music/me/settings', undefined, signal);
    return data;
  },

  async patchSettings(body, signal) {
    const { data } = await musicPatch('/music/me/settings', body, signal);
    return data;
  },

  async getLibrarySummary(signal) {
    const { data } = await musicGet('/music/me/library/summary', undefined, signal);
    return data;
  },

  async listLibrary(params, signal) {
    const { data } = await musicGet('/music/me/library', params, signal);
    return data;
  },

  async addToLibrary(externalTrackId, provider = 'audius', signal) {
    const { data } = await musicPost(
      '/music/me/library',
      { externalTrackId, provider },
      signal,
    );
    return data;
  },

  async removeFromLibrary(externalTrackId, provider = 'audius', signal) {
    const { data } = await musicDelete(
      `/music/me/library/${encodeURIComponent(provider)}/${encodeURIComponent(externalTrackId)}`,
      signal,
    );
    return data;
  },

  async setFavorite(externalTrackId, favorite, provider = 'audius', signal) {
    const { data } = await musicPut(
      `/music/me/library/${encodeURIComponent(provider)}/${encodeURIComponent(externalTrackId)}/favorite`,
      { favorite },
      signal,
    );
    return data;
  },

  async presignPlaylistCover(playlistId, signal) {
    const { data } = await musicPost(
      `/music/me/playlists/${playlistId}/cover/presign`,
      {},
      signal,
    );
    return data;
  },

  async getFlags(tracks, signal) {
    const refs = tracks.map((t) =>
      typeof t === 'string' ? { provider: 'audius', externalTrackId: t } : t,
    );
    const key = `flags:${refs.map((r) => `${r.provider}:${r.externalTrackId}`).join(',')}`;
    return dedupeRequest(key, async () => {
      const externalIds = refs.map((r) => `${r.provider}:${r.externalTrackId}`).join(',');
      const { data } = await musicGet('/music/me/library/flags', { externalIds }, signal);
      return data;
    });
  },

  async listHistory(params, signal) {
    const { data } = await musicGet('/music/me/history', params, signal);
    return data;
  },

  async clearHistory(signal) {
    const { data } = await musicDelete('/music/me/history', signal);
    return data;
  },

  async recordPlay(externalTrackId, playedMs, signal) {
    const { data } = await musicPost(
      '/music/me/history',
      { externalTrackId, playedMs },
      signal,
    );
    return data;
  },

  async listPlaylists(params, signal) {
    const { data } = await musicGet('/music/me/playlists', params, signal);
    return data;
  },

  async createPlaylist(body, signal) {
    const { data } = await musicPost('/music/me/playlists', body, signal);
    return data;
  },

  async getPlaylist(playlistId, signal) {
    const { data } = await musicGet(`/music/me/playlists/${playlistId}`, undefined, signal);
    return data;
  },

  async updatePlaylist(playlistId, body, signal) {
    const { data } = await musicPatch(`/music/me/playlists/${playlistId}`, body, signal);
    return data;
  },

  async deletePlaylist(playlistId, signal) {
    const { data } = await musicDelete(`/music/me/playlists/${playlistId}`, signal);
    return data;
  },

  async addTrackToPlaylist(playlistId, externalTrackId, signal) {
    const { data } = await musicPost(
      `/music/me/playlists/${playlistId}/tracks`,
      { externalTrackId },
      signal,
    );
    return data;
  },

  async removeTrackFromPlaylist(playlistId, externalTrackId, signal) {
    const { data } = await musicDelete(
      `/music/me/playlists/${playlistId}/tracks/audius/${encodeURIComponent(externalTrackId)}`,
      signal,
    );
    return data;
  },

  async reorderPlaylist(playlistId, tracks, signal) {
    const { data } = await musicPut(`/music/me/playlists/${playlistId}/tracks/order`, { tracks }, signal);
    return data;
  },
};