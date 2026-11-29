import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { resolveSiteSeo } from './siteSeo';

const CANONICAL_ATTR = 'data-lunmeyo-canonical';
const ROBOTS_ATTR = 'data-lunmeyo-robots';

function upsertLinkCanonical(href) {
  let el = document.querySelector(`link[rel="canonical"][${CANONICAL_ATTR}]`);
  if (!href) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    el.setAttribute(CANONICAL_ATTR, 'true');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function upsertMetaRobots(content) {
  let el = document.querySelector(`meta[name="robots"][${ROBOTS_ATTR}]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute('name', 'robots');
    el.setAttribute(ROBOTS_ATTR, 'true');
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

/** Removes legacy static canonical from index.html on client navigations. */
function removeUntaggedCanonicalLink() {
  const legacy = document.querySelector(`link[rel="canonical"]:not([${CANONICAL_ATTR}])`);
  if (legacy) legacy.remove();
}

export default function DocumentHeadSync() {
  const { pathname } = useLocation();

  useEffect(() => {
    const { canonical, robots } = resolveSiteSeo(pathname);
    removeUntaggedCanonicalLink();
    upsertLinkCanonical(canonical);
    upsertMetaRobots(robots);
  }, [pathname]);

  return null;
}