import { describe, expect, it } from 'vitest';
import {
  INDEXABLE_EXACT_PATHS,
  canonicalUrlForPath,
  isIndexablePublicPath,
  resolveSiteSeo,
} from './siteSeo';

describe('siteSeo', () => {
  it('indexes only approved public marketing and legal paths', () => {
    for (const path of INDEXABLE_EXACT_PATHS) {
      expect(isIndexablePublicPath(path)).toBe(true);
    }
    expect(isIndexablePublicPath('/profile/alice')).toBe(false);
    expect(isIndexablePublicPath('/messages')).toBe(false);
    expect(isIndexablePublicPath('/auth/login')).toBe(false);
    expect(isIndexablePublicPath('/legal/accept-terms')).toBe(false);
    expect(isIndexablePublicPath('/search')).toBe(false);
  });

  it('uses canonical URLs only on indexable paths', () => {
    expect(canonicalUrlForPath('/')).toBe('https://lunmeyo.com/');
    expect(canonicalUrlForPath('/about')).toBe('https://lunmeyo.com/about');
    expect(canonicalUrlForPath('/profile')).toBeNull();
  });

  it('marks app routes noindex without home canonical', () => {
    const seo = resolveSiteSeo('/profile/jane');
    expect(seo.indexable).toBe(false);
    expect(seo.canonical).toBeNull();
    expect(seo.robots).toBe('noindex, nofollow');
  });
});