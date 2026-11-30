import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Cloudinary connection hints (index.html)', () => {
  const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8');

  it('preconnects once to the public delivery host', () => {
    const preconnects = [...html.matchAll(/rel="preconnect"\s+href="([^"]+)"/g)];
    const cloudinary = preconnects.filter((m) => m[1] === 'https://res.cloudinary.com');
    expect(cloudinary).toHaveLength(1);
  });

  it('does not add redundant dns-prefetch or upload API hints', () => {
    expect(html).not.toMatch(/dns-prefetch/i);
    expect(html).not.toContain('api.cloudinary.com');
    expect(html).not.toMatch(/preconnect[^>]+googleusercontent/i);
  });
});