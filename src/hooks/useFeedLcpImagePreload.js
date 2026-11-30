import { useEffect } from 'react';
import {
  resolveFeedLcpImgSrc,
  resolveFeedLcpPostLayout,
} from '../utils/feedLcpImage';

const PRELOAD_ATTR = 'data-lunmeyo-feed-lcp';

function removeFeedLcpPreloadLink() {
  if (typeof document === 'undefined') return;
  document.head
    .querySelector(`link[rel="preload"][${PRELOAD_ATTR}]`)
    ?.remove();
}

/**
 * Dynamic <link rel="preload"> for the first feed image while the feed is still loading (not index.html).
 * Uses the same transformed URL as the LCP img `src` to avoid a second variant download.
 */
export function useFeedLcpImagePreload(firstPost, { viewerId, enabled = true } = {}) {
  const layout = resolveFeedLcpPostLayout(firstPost);
  const canonical = layout?.canonical ?? null;
  const imageCount = layout?.imageCount ?? 0;
  const narrowMainTile = layout?.narrowMainTile ?? false;

  useEffect(() => {
    if (!enabled || !viewerId || !firstPost) {
      removeFeedLcpPreloadLink();
      return undefined;
    }

    const href = resolveFeedLcpImgSrc(firstPost);
    if (!href || typeof document === 'undefined') {
      removeFeedLcpPreloadLink();
      return undefined;
    }

    const existing = document.head.querySelector(
      `link[rel="preload"][${PRELOAD_ATTR}]`,
    );
    if (existing instanceof HTMLLinkElement && existing.href === href) {
      return () => removeFeedLcpPreloadLink();
    }
    existing?.remove();

    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'image';
    link.href = href;
    link.setAttribute(PRELOAD_ATTR, '1');
    document.head.appendChild(link);

    return () => {
      removeFeedLcpPreloadLink();
    };
  }, [viewerId, enabled, canonical, imageCount, narrowMainTile]);
}