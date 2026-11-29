import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isIndexablePublicPath, canonicalUrlForPath } from './siteSeo';

describe('public SEO document head', () => {
  it('keeps indexable home canonical without query params', () => {
    expect(isIndexablePublicPath('/')).toBe(true);
    expect(canonicalUrlForPath('/')).toBe('https://lunmeyo.com/');
  });

  it('ships static canonical and robots for crawlers before hydration', () => {
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
    expect(html).toContain('rel="canonical" href="https://lunmeyo.com/"');
    expect(html).toContain('data-lunmeyo-canonical="true"');
    expect(html).toContain('name="robots" content="index, follow"');
  });

  it('robots.txt allows root with $ and static asset dirs', () => {
    const robots = readFileSync(join(process.cwd(), 'public/robots.txt'), 'utf8');
    expect(robots).toMatch(/Allow: \/\$/m);
    expect(robots).toContain('Allow: /assets/');
    expect(robots).toContain('Sitemap: https://lunmeyo.com/sitemap.xml');
    expect(robots).toContain('Disallow: /');
  });
});