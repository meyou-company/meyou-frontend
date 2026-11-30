import { describe, expect, it } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  BRAND_LOGO_FALLBACK_SRC,
  BRAND_LOGO_JPEG_SRCSET,
  BRAND_LOGO_WEBP_SRCSET,
  BRAND_LOGO_WIDTHS,
  COMET_FALLBACK_SRC,
  COMET_WEBP_SRCSET,
} from './brandLogoAssets';

describe('brandLogoAssets', () => {
  it('builds non-empty responsive srcSet for WebP and JPEG', () => {
    expect(BRAND_LOGO_WEBP_SRCSET).toMatch(/lunmeyo-w220\.webp 220w/);
    expect(BRAND_LOGO_JPEG_SRCSET).toMatch(/lunmeyo-w440\.jpg 440w/);
    expect(BRAND_LOGO_WEBP_SRCSET.split(', ')).toHaveLength(BRAND_LOGO_WIDTHS.length);
  });

  it('ships optimized public files smaller than original 1024 JPEG', () => {
    const publicLogo = (name) => join(process.cwd(), 'public/Logo', name);
    const originalSize = statSync(publicLogo('lunmeyo.jpg')).size;
    const webp440 = statSync(publicLogo('lunmeyo-w440.webp')).size;
    expect(webp440).toBeLessThan(originalSize / 3);
    expect(existsSync(join(process.cwd(), 'public', BRAND_LOGO_FALLBACK_SRC.slice(1)))).toBe(
      true,
    );
  });

  it('ships comet derivatives', () => {
    expect(COMET_WEBP_SRCSET).toContain('comet-w120.webp');
    expect(existsSync(join(process.cwd(), 'public', COMET_FALLBACK_SRC.slice(1)))).toBe(true);
  });
});