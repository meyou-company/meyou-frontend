import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STATIC_AVATAR_SM } from './staticImages';

const publicDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../public',
);

function assertPublicFile(urlPath) {
  const rel = urlPath.replace(/^\//, '');
  const full = path.join(publicDir, rel);
  expect(fs.existsSync(full), `missing public file: ${rel}`).toBe(true);
}

describe('staticImages', () => {
  it('STATIC_AVATAR_SM exists', () => {
    assertPublicFile(STATIC_AVATAR_SM);
  });

  it('stage-2 optimized assets exist', () => {
    for (const file of [
      'foon.webp',
      'foon.png',
      'foonDen.webp',
      'foonDen.png',
      'luna/moon/avatar-widget.webp',
      'luna/moon/avatar.png',
      'luna/robot/avatar-widget.webp',
      'icon1/image0-sm.webp',
      'icon1/image0.png',
    ]) {
      expect(fs.existsSync(path.join(publicDir, file)), file).toBe(true);
    }
  });
});