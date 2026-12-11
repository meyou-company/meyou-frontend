import { getPublicAppOrigin } from './postShareUrl';

export function getPostMessageShare(text) {
  if (typeof text !== 'string') return null;
  const lines = text.trimEnd().split('\n');
  const link = lines[lines.length - 1].trim();
  if (!/^https?:\/\//i.test(link) && !link.startsWith('/post/')) return null;
  try {
    const base = getPublicAppOrigin() || 'https://lunmeyo.com';
    const url = new URL(link, base);
    const origins = new Set([new URL(base).origin, 'https://lunmeyo.com', 'https://www.lunmeyo.com']);
    if (typeof window !== 'undefined') origins.add(window.location.origin);
    if (!origins.has(url.origin) || !['http:', 'https:'].includes(url.protocol)) return null;
    const match = url.pathname.match(/^\/post\/([^/]+)\/?$/);
    if (!match) return null;
    return { path: `/post/${encodeURIComponent(decodeURIComponent(match[1]))}`, comment: lines.slice(0, -1).join('\n') };
  } catch { return null; }
}
