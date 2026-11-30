import { useEffect } from 'react';
import {
  feedLcpPreloadHref,
  resolveFirstFeedImageUrl,
} from '../utils/feedLcpImage';

const PRELOAD_ATTR = 'data-lunmeyo-feed-lcp';

/**
 * Injects a single dynamic <link rel="preload"> for the first feed image (not index.html).
 */
export function useFeedLcpImagePreload(firstPost) {
  useEffect(() => {
    const canonical = resolveFirstFeedImageUrl(firstPost);
    const href = feedLcpPreloadHref(canonical);
    if (!href || typeof document === 'undefined') return undefined;

    const existing = document.head.querySelector(`link[rel="preload"][${PRELOAD_ATTR}]`);
    if (existing instanceof HTMLLinkElement && existing.href === href) {
      return undefined;
    }
    existing?.remove();

    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'image';
    link.href = href;
    link.setAttribute(PRELOAD_ATTR, '1');
    document.head.appendChild(link);

    return () => {
      if (link.parentNode) link.remove();
    };
  }, [firstPost]);
}