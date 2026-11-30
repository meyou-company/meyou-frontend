import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { INDEXABLE_EXACT_PATHS, SITE_ORIGIN } from './siteSeo';

describe('sitemap.xml public URL coverage', () => {
  it('lists exactly indexable public paths', () => {
    const xml = readFileSync(join(process.cwd(), 'public/sitemap.xml'), 'utf8');
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    const expected = INDEXABLE_EXACT_PATHS.map((path) =>
      path === '/' ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${path}`,
    );
    expect(locs.sort()).toEqual(expected.sort());
  });
});