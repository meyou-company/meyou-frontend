import { api, apiPath } from './api';

/** @typedef {import('../components/Music/musicTypes').NormalizedTrackDto} NormalizedTrackDto */

const inFlight = new Map();

/**
 * @template T
 * @param {string} key
 * @param {() => Promise<T>} fn
 * @returns {Promise<T>}
 */
function dedupeRequest(key, fn) {
  const existing = inFlight.get(key);
  if (existing) return existing;
  const promise = fn().finally(() => {
    inFlight.delete(key);
  });
  inFlight.set(key, promise);
  return promise;
}

/**
 * @param {import('axios').AxiosRequestConfig} [extra]
 */
function musicGet(path, params, signal, extra) {
  return api.get(apiPath(path), {
    params,
    signal,
    ...extra,
  });
}

export const musicApi = {
  async getIntegrationStatus(signal) {
    const key = 'music:status';
    return dedupeRequest(key, async () => {
      const { data } = await musicGet('/music/integration/status', undefined, signal);
      return data;
    });
  },

  async getTrending({ limit = 20, genre, offset = 0, signal } = {}) {
    const key = `music:trending:${limit}:${genre ?? ''}:${offset}`;
    return dedupeRequest(key, async () => {
      const params = { limit };
      if (genre) params.genre = genre;
      const { data } = await musicGet('/music/tracks/trending', params, signal);
      return data;
    });
  },

  async searchTracks({ q, limit = 20, offset = 0, signal }) {
    const query = String(q ?? '').trim();
    const key = `music:search:${query}:${limit}:${offset}`;
    return dedupeRequest(key, async () => {
      const { data } = await musicGet(
        '/music/tracks/search',
        { q: query, limit, offset },
        signal,
      );
      return data;
    });
  },

  async getTrack(externalId, signal) {
    const id = String(externalId ?? '').trim();
    const key = `music:track:${id}`;
    return dedupeRequest(key, async () => {
      const { data } = await musicGet(
        `/music/tracks/${encodeURIComponent(id)}`,
        undefined,
        signal,
      );
      return data;
    });
  },

  async getArtist(externalId, signal) {
    const id = String(externalId ?? '').trim();
    const key = `music:artist:${id}`;
    return dedupeRequest(key, async () => {
      const { data } = await musicGet(
        `/music/artists/${encodeURIComponent(id)}`,
        undefined,
        signal,
      );
      return data;
    });
  },

  async listGenres(signal) {
    const key = 'music:genres';
    return dedupeRequest(key, async () => {
      const { data } = await musicGet('/music/genres', undefined, signal);
      return data;
    });
  },

  async preparePlayback(externalId, signal) {
    const id = String(externalId ?? '').trim();
    const { data } = await musicGet(
      `/music/tracks/${encodeURIComponent(id)}/playback`,
      undefined,
      signal,
    );
    return data;
  },

  /**
   * Resolve Audius CDN URL via authenticated backend redirect (no JWT in URL).
   * @returns {Promise<string>}
   */
  async resolveStreamRedirectUrl(externalId, signal) {
    const id = String(externalId ?? '').trim();
    const key = `music:stream:${id}`;
    return dedupeRequest(key, async () => {
      const res = await musicGet(
        `/music/tracks/${encodeURIComponent(id)}/stream`,
        undefined,
        signal,
        {
          maxRedirects: 0,
          validateStatus: (status) => status === 302 || status === 301,
        },
      );
      const location = res.headers?.location || res.headers?.Location;
      if (typeof location !== 'string' || !location.trim()) {
        throw new Error('MUSIC_STREAM_REDIRECT_MISSING');
      }
      return location.trim();
    });
  },
};