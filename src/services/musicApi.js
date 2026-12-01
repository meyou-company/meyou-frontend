import { CanceledError } from 'axios';
import { api, apiPath } from './api';

/** @typedef {import('../components/Music/musicTypes').NormalizedTrackDto} NormalizedTrackDto */

/**
 * @typedef {{ promise: Promise<any>, controller: AbortController, subscribers: number }} InFlightEntry
 * @type {Map<string, InFlightEntry>}
 */
const inFlight = new Map();

/**
 * Shares one HTTP request between concurrent identical calls.
 *
 * Each caller keeps its own `signal`: aborting it rejects only that caller, and the
 * shared request is aborted only when every signal-bearing caller has aborted.
 * Previously the first caller's signal was baked into the shared request, so a
 * stale caller aborting (StrictMode effect re-run, quick genre/search switch)
 * cancelled the request for the next caller too, leaving the catalog empty.
 *
 * @template T
 * @param {string} key
 * @param {(signal: AbortSignal) => Promise<T>} fn
 * @param {AbortSignal} [signal]
 * @returns {Promise<T>}
 */
/**
 * Forget shared in-flight requests (logout / account switch) so a new session never
 * joins a request started with the previous session's credentials.
 */
export function clearMusicApiInFlight() {
  inFlight.clear();
}

function dedupeRequest(key, fn, signal) {
  if (signal?.aborted) return Promise.reject(new CanceledError());
  let entry = inFlight.get(key);
  if (!entry || entry.controller.signal.aborted) {
    const controller = new AbortController();
    /** @type {InFlightEntry} */
    const created = { controller, subscribers: 0, promise: Promise.resolve() };
    created.promise = fn(controller.signal).finally(() => {
      if (inFlight.get(key) === created) inFlight.delete(key);
    });
    inFlight.set(key, created);
    entry = created;
  }
  const shared = entry;
  shared.subscribers += 1;
  if (!signal) return shared.promise;

  return new Promise((resolve, reject) => {
    const onAbort = () => {
      shared.subscribers -= 1;
      if (shared.subscribers <= 0) shared.controller.abort();
      reject(new CanceledError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
    shared.promise.then(resolve, reject).finally(() => {
      signal.removeEventListener('abort', onAbort);
    });
  });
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
    return dedupeRequest(key, async (sharedSignal) => {
      const { data } = await musicGet('/music/integration/status', undefined, sharedSignal);
      return data;
    }, signal);
  },

  async getTrending({ limit = 20, genre, offset = 0, signal } = {}) {
    const key = `music:trending:${limit}:${genre ?? ''}:${offset}`;
    return dedupeRequest(key, async (sharedSignal) => {
      const params = { limit };
      if (genre) params.genre = genre;
      const { data } = await musicGet('/music/tracks/trending', params, sharedSignal);
      return data;
    }, signal);
  },

  async searchTracks({ q, limit = 20, offset = 0, signal }) {
    const query = String(q ?? '').trim();
    const key = `music:search:${query}:${limit}:${offset}`;
    return dedupeRequest(key, async (sharedSignal) => {
      const { data } = await musicGet(
        '/music/tracks/search',
        { q: query, limit, offset },
        sharedSignal,
      );
      return data;
    }, signal);
  },

  async getTrack(externalId, signal) {
    const id = String(externalId ?? '').trim();
    const key = `music:track:${id}`;
    return dedupeRequest(key, async (sharedSignal) => {
      const { data } = await musicGet(
        `/music/tracks/${encodeURIComponent(id)}`,
        undefined,
        sharedSignal,
      );
      return data;
    }, signal);
  },

  async getArtist(externalId, signal) {
    const id = String(externalId ?? '').trim();
    const key = `music:artist:${id}`;
    return dedupeRequest(key, async (sharedSignal) => {
      const { data } = await musicGet(
        `/music/artists/${encodeURIComponent(id)}`,
        undefined,
        sharedSignal,
      );
      return data;
    }, signal);
  },

  async listGenres(signal) {
    const key = 'music:genres';
    return dedupeRequest(key, async (sharedSignal) => {
      const { data } = await musicGet('/music/genres', undefined, sharedSignal);
      return data;
    }, signal);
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

};