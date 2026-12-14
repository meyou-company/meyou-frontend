import { useCallback, useEffect, useRef, useState } from 'react';
import { isSec009ChatPrivateDeliveryEnabled } from '../config/sec009ChatDelivery';
import {
  loadChatAttachmentDelivery,
  subscribeChatDelivery,
} from '../utils/chatMediaDeliveryCache';

/** A link that fails again this soon after a refresh is not expired: the file itself cannot be shown. */
const MEDIA_ERROR_REFRESH_PAUSE_MS = 60_000;

/**
 * @param {{
 *   conversationId?: string;
 *   attachmentId?: string;
 *   legacyUrl?: string;
 *   enabled?: boolean;
 *   lazy?: boolean;
 *   keepFresh?: boolean;
 * }} props
 */
export function useChatAttachmentDelivery({
  conversationId,
  attachmentId,
  legacyUrl = '',
  enabled = isSec009ChatPrivateDeliveryEnabled(),
  lazy = true,
  keepFresh = true,
}) {
  const [visible, setVisible] = useState(!lazy);
  const [entry, setEntry] = useState(null);
  const [mediaFailed, setMediaFailed] = useState(false);
  const [mediaBroken, setMediaBroken] = useState(false);
  const lastMediaErrorRefresh = useRef(null);

  const protectedMode = Boolean(enabled && conversationId && attachmentId);

  useEffect(() => {
    if (!protectedMode || !visible) return undefined;

    const onEntry = (next) => {
      setEntry(next);
      if (next.status === 'ready') setMediaBroken(false);
    };
    const unsub = subscribeChatDelivery(conversationId, attachmentId, onEntry, {
      keepFresh,
    });
    void loadChatAttachmentDelivery(conversationId, attachmentId);

    return unsub;
  }, [protectedMode, visible, conversationId, attachmentId, keepFresh]);

  const retry = useCallback(() => {
    if (!protectedMode) return;
    lastMediaErrorRefresh.current = null;
    setMediaFailed(false);
    void loadChatAttachmentDelivery(conversationId, attachmentId, { force: true });
  }, [protectedMode, conversationId, attachmentId]);

  const onMediaError = useCallback(() => {
    if (!protectedMode || !entry) return;
    // After a failed refresh the player still holds the old link, so its expiry must be recoverable too.
    const canRenew = entry.status === 'error' ? !entry.error?.nonRetryable : entry.cdnEnforcesExpiry;
    if (!canRenew) return;
    const now = Date.now();
    const last = lastMediaErrorRefresh.current;
    if (last != null && now - last < MEDIA_ERROR_REFRESH_PAUSE_MS) {
      // The refresh is still on its way, or the new link failed too.
      if (entry.status === 'ready') setMediaFailed(true);
      return;
    }
    lastMediaErrorRefresh.current = now;
    setMediaBroken(true);
    const failedUrl = entry.deliveryUrl;
    void loadChatAttachmentDelivery(conversationId, attachmentId, {
      force: true,
      reason: 'media_error',
    }).then((next) => {
      // Signed in the same second = the same link: the player gets nothing new to try.
      if (next?.status === 'ready' && next.deliveryUrl === failedUrl) setMediaFailed(true);
    });
  }, [protectedMode, entry, conversationId, attachmentId]);

  const observe = useCallback((node) => {
    if (!lazy || !node) return undefined;
    const io = new IntersectionObserver(
      (records) => {
        if (records.some((r) => r.isIntersecting)) setVisible(true);
      },
      { rootMargin: '120px' },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [lazy]);

  if (!protectedMode) {
    return {
      mode: 'legacy',
      url: legacyUrl,
      status: 'legacy',
      loading: false,
      mediaFailed: false,
      mediaBroken: false,
      error: null,
      retry: undefined,
      onMediaError: undefined,
      observe,
      useProtectedUrl: false,
    };
  }

  const url =
    entry?.status === 'ready' && entry.deliveryUrl
      ? entry.deliveryUrl
      : entry?.status === 'loading' && entry.deliveryUrl
        ? entry.deliveryUrl
        : null;

  return {
    mode: 'protected',
    url,
    expiresAtMs: entry?.expiresAtMs ?? null,
    status: entry?.status ?? 'loading',
    // Not on screen yet counts as loading: the placeholder is what the observer watches.
    loading: !entry || entry.status === 'loading',
    mediaFailed,
    mediaBroken,
    error: entry?.status === 'error' ? entry.error : null,
    retry,
    onMediaError,
    observe,
    useProtectedUrl: true,
    cdnEnforcesExpiry: Boolean(entry?.cdnEnforcesExpiry),
  };
}