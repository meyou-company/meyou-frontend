import { normalizePathname } from '../constants/publicRoutes';

export const SITE_ORIGIN = 'https://lunmeyo.com';

/** Public marketing + legal pages indexable without authentication. */
export const INDEXABLE_EXACT_PATHS = [
  '/',
  '/about',
  '/earn',
  '/features/chat',
  '/features/stories',
  '/features/gifts',
  '/features/profile',
  '/features/security',
  '/legal/privacy',
  '/legal/terms',
  '/legal/community-guidelines',
  '/legal/delete-account',
];

const INDEXABLE_SET = new Set(INDEXABLE_EXACT_PATHS);

export function isIndexablePublicPath(pathname) {
  const path = normalizePathname(pathname);
  return INDEXABLE_SET.has(path);
}

export function canonicalUrlForPath(pathname) {
  const path = normalizePathname(pathname);
  if (!INDEXABLE_SET.has(path)) return null;
  if (path === '/') return `${SITE_ORIGIN}/`;
  return `${SITE_ORIGIN}${path}`;
}

/**
 * @returns {{ indexable: boolean, canonical: string|null, robots: string }}
 */
export function resolveSiteSeo(pathname) {
  const indexable = isIndexablePublicPath(pathname);
  return {
    indexable,
    canonical: indexable ? canonicalUrlForPath(pathname) : null,
    robots: indexable ? 'index, follow' : 'noindex, nofollow',
  };
}