import { fetchChatAttachmentDelivery } from '../services/chatMediaDeliveryApi';
import { dedupeAsync } from './dedupeAsync';

const MAX_CACHE_ENTRIES = 250;
const MAX_TIMER_MS = 2 ** 31 - 1;

/** @typedef {'idle' | 'loading' | 'ready' | 'error'} DeliveryStatus */

/**
 * @typedef {object} ChatDeliveryCacheEntry
 * @property {DeliveryStatus} status
 * @property {string | null} deliveryUrl
 * @property {number | null} refreshAt
 * @property {string | null} expiresAt
 * @property {number | null} [expiresAtMs]
 * @property {boolean} cdnEnforcesExpiry
 * @property {string} [accessControl]
 * @property {{ status?: number; message?: string; nonRetryable?: boolean }} [error]
 */

const SIGNED_OUT_ENTRY = Object.freeze({
  status: 'error',
  deliveryUrl: null,
  refreshAt: null,
  expiresAt: null,
  cdnEnforcesExpiry: false,
  error: { nonRetryable: true },
});

const cache = new Map();
/** Listener → whether its link must be kept fresh. @type {Map<string, Map<(entry: ChatDeliveryCacheEntry) => void, boolean>>} */
const listeners = new Map();
const scopeListeners = new Set();
/** A failed refresh keeps a link that still works and tries again after this pause. */
const REFRESH_RETRY_MS = 30_000;
let refreshTimer = null;
let evictionOrder = [];
/** Bumped on logout / account switch so cached delivery URLs never leak across users. */
let deliveryScope = '';

export function getChatMediaDeliveryScope() {
  return deliveryScope;
}

/**
 * Call when auth user identity changes (login, logout, switch account).
 * Clears in-memory delivery cache for the previous scope.
 */
export function setChatMediaDeliveryScope(scope) {
  const next = String(scope ?? '');
  if (next === deliveryScope) return;
  deliveryScope = next;
  clearChatMediaDeliveryCacheInternal();
  notifyScopeChange();
}

/** Called on logout and account switch: other chat media state in memory must go together with the links. */
export function subscribeChatMediaScope(listener) {
  scopeListeners.add(listener);
  return () => scopeListeners.delete(listener);
}

function notifyScopeChange() {
  [...scopeListeners].forEach((fn) => fn());
}

export function makeChatDeliveryCacheKey(conversationId, attachmentId) {
  const scope = deliveryScope ? `${deliveryScope}|` : '';
  return `${scope}${conversationId}|${attachmentId}`;
}

/** @param {string} key */
function parseDeliveryCacheKey(key) {
  const parts = key.split('|');
  if (parts.length < 2) return null;
  return {
    conversationId: parts[parts.length - 2],
    attachmentId: parts[parts.length - 1],
  };
}

function clearChatMediaDeliveryCacheInternal() {
  cache.clear();
  listeners.clear();
  evictionOrder = [];
  if (refreshTimer) {
    clearTimeout(refreshTimer);
    refreshTimer = null;
  }
}

export function clearChatMediaDeliveryCache() {
  deliveryScope = '';
  clearChatMediaDeliveryCacheInternal();
  notifyScopeChange();
}

function evictIfNeeded() {
  while (cache.size > MAX_CACHE_ENTRIES && evictionOrder.length > 0) {
    const oldest = evictionOrder.shift();
    if (oldest) cache.delete(oldest);
  }
}

function touchKey(key) {
  evictionOrder = evictionOrder.filter((k) => k !== key);
  evictionOrder.push(key);
}

function notify(key) {
  const entry = cache.get(key);
  if (!entry) return;
  listeners.get(key)?.forEach((_keepFresh, fn) => {
    try {
      fn(entry);
    } catch {
      /* subscriber */
    }
  });
}

function parseApiError(err) {
  const status = err?.response?.status;
  const message =
    typeof err?.response?.data?.message === 'string'
      ? err.response.data.message
      : undefined;
  const nonRetryable = status === 403 || status === 404;
  return { status, message, nonRetryable };
}

function needsFreshLink(key) {
  return [...(listeners.get(key)?.values() ?? [])].some(Boolean);
}

/** Links go stale on purpose when nobody plays them; a hidden tab catches up when it is shown again. */
function scheduleGlobalRefresh() {
  if (refreshTimer) {
    clearTimeout(refreshTimer);
    refreshTimer = null;
  }
  if (typeof document !== 'undefined' && document.hidden) return;

  let nextWake = Infinity;
  for (const entry of cache.values()) {
    if (
      entry.status === 'ready' &&
      entry.cdnEnforcesExpiry &&
      Number.isFinite(entry.refreshAt)
    ) {
      nextWake = Math.min(nextWake, entry.refreshAt);
    }
  }
  if (!Number.isFinite(nextWake)) return;

  const delay = Math.min(MAX_TIMER_MS, Math.max(500, nextWake - Date.now()));
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    for (const [key, entry] of cache.entries()) {
      if (
        entry.status === 'ready' &&
        entry.cdnEnforcesExpiry &&
        entry.refreshAt != null &&
        entry.refreshAt <= Date.now()
      ) {
        if (!needsFreshLink(key)) {
          entry.refreshAt = null;
          continue;
        }
        const parsed = parseDeliveryCacheKey(key);
        if (parsed?.conversationId && parsed.attachmentId) {
          const { conversationId, attachmentId } = parsed;
          void loadChatAttachmentDelivery(conversationId, attachmentId, {
            force: true,
            reason: 'scheduled',
          }).catch(() => {});
        }
      }
    }
    scheduleGlobalRefresh();
  }, delay);
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) scheduleGlobalRefresh();
  });
}

/** By the local clock of the answer: the server's `expiresAt` is wrong for a device with a wrong time. */
function isExpired(entry) {
  return entry?.expiresAtMs != null && entry.expiresAtMs <= Date.now();
}

/**
 * @param {string} conversationId
 * @param {string} attachmentId
 * @param {{ force?: boolean; reason?: string }} [options]
 */
export async function loadChatAttachmentDelivery(
  conversationId,
  attachmentId,
  options = {},
) {
  const { force = false } = options;
  const scope = deliveryScope;
  const key = makeChatDeliveryCacheKey(conversationId, attachmentId);
  const cached = cache.get(key);
  if (
    !force &&
    cached?.status === 'ready' &&
    cached.deliveryUrl &&
    (!cached.cdnEnforcesExpiry ||
      (cached.refreshAt != null && cached.refreshAt > Date.now()))
  ) {
    return cached;
  }

  if (
    !force &&
    cached?.status === 'error' &&
    cached.error?.nonRetryable
  ) {
    return cached;
  }

  return dedupeAsync(`chat-delivery:${key}`, async () => {
    const loadingEntry = {
      status: 'loading',
      deliveryUrl: cached?.deliveryUrl ?? null,
      refreshAt: cached?.refreshAt ?? null,
      expiresAt: cached?.expiresAt ?? null,
      expiresAtMs: cached?.expiresAtMs ?? null,
      cdnEnforcesExpiry: Boolean(cached?.cdnEnforcesExpiry),
    };
    cache.set(key, loadingEntry);
    touchKey(key);
    notify(key);

    try {
      const data = await fetchChatAttachmentDelivery(conversationId, attachmentId);
      // Logout or another account while the request was on its way: forget the answer.
      if (deliveryScope !== scope) return { ...SIGNED_OUT_ENTRY };
      const refreshMs = Math.max(
        30,
        Number(data.refreshAfterSeconds) || Number(data.expiresInSeconds) * 0.8 || 240,
      ) * 1000;
      const entry = {
        status: 'ready',
        deliveryUrl: data.deliveryUrl,
        expiresAt: data.expiresAt ?? null,
        expiresAtMs: Number(data.expiresInSeconds) > 0
          ? Date.now() + Number(data.expiresInSeconds) * 1000
          : null,
        refreshAt: Date.now() + refreshMs,
        cdnEnforcesExpiry: Boolean(data.cdnEnforcesExpiry),
        accessControl: data.accessControl,
      };
      cache.set(key, entry);
      touchKey(key);
      evictIfNeeded();
      notify(key);
      scheduleGlobalRefresh();
      return entry;
    } catch (err) {
      if (deliveryScope !== scope) return { ...SIGNED_OUT_ENTRY };
      const parsed = parseApiError(err);
      if (
        options.reason === 'scheduled' &&
        !parsed.nonRetryable &&
        loadingEntry.deliveryUrl &&
        !isExpired(loadingEntry)
      ) {
        const kept = {
          ...loadingEntry,
          status: 'ready',
          refreshAt: Date.now() + REFRESH_RETRY_MS,
        };
        cache.set(key, kept);
        notify(key);
        scheduleGlobalRefresh();
        return kept;
      }
      const entry = {
        status: 'error',
        deliveryUrl: null,
        refreshAt: null,
        expiresAt: null,
        cdnEnforcesExpiry: false,
        error: parsed,
      };
      cache.set(key, entry);
      touchKey(key);
      notify(key);
      return entry;
    }
  });
}

export function getChatDeliveryCacheEntry(conversationId, attachmentId) {
  return cache.get(makeChatDeliveryCacheKey(conversationId, attachmentId)) ?? null;
}

/**
 * @param {string} conversationId
 * @param {string} attachmentId
 * @param {(entry: ChatDeliveryCacheEntry) => void} listener
 * @param {{ keepFresh?: boolean }} [options] `keepFresh: false` for a picture: once shown it needs no new link
 * @returns {() => void}
 */
export function subscribeChatDelivery(
  conversationId,
  attachmentId,
  listener,
  { keepFresh = true } = {},
) {
  const key = makeChatDeliveryCacheKey(conversationId, attachmentId);
  if (!listeners.has(key)) listeners.set(key, new Map());
  listeners.get(key).set(listener, keepFresh);

  const current = cache.get(key);
  if (current) listener(current);
  if (keepFresh) scheduleGlobalRefresh();

  return () => {
    listeners.get(key)?.delete(listener);
    if (listeners.get(key)?.size === 0) listeners.delete(key);
  };
}

/** @internal tests only */
export function __testGetCacheSize() {
  return cache.size;
}

/** @internal tests only */
export function __testHasRefreshTimer() {
  return refreshTimer != null;
}

/** @internal tests only */
export function __testListenerCount() {
  let n = 0;
  for (const set of listeners.values()) n += set.size;
  return n;
}

/** @internal tests only — run scheduled refresh callback (fake timers). */
export function __testRunRefreshTimer() {
  if (!refreshTimer) return false;
  const fn = refreshTimer;
  clearTimeout(refreshTimer);
  refreshTimer = null;
  if (typeof fn === 'function') fn();
  return true;
}

/** @internal tests only — force refresh of expired cache rows (no timer drain). */
export async function __testRefreshExpiredEntries() {
  const jobs = [];
  for (const [key, entry] of cache.entries()) {
    if (
      entry.status === 'ready' &&
      entry.cdnEnforcesExpiry &&
      entry.refreshAt != null &&
      entry.refreshAt <= Date.now()
    ) {
      const parsed = parseDeliveryCacheKey(key);
      if (parsed?.conversationId && parsed.attachmentId) {
        jobs.push(
          loadChatAttachmentDelivery(parsed.conversationId, parsed.attachmentId, {
            force: true,
            reason: 'scheduled',
          }),
        );
      }
    }
  }
  await Promise.all(jobs);
  scheduleGlobalRefresh();
}