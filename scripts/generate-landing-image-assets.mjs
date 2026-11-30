/**
 * One-off build helper: responsive brand logo + comet WebP/JPEG derivatives.
 * Run: node scripts/generate-landing-image-assets.mjs
 */
import sharp from 'sharp';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const logoDir = join(root, 'public/Logo');
const publicDir = join(root, 'public');

const LOGO_WIDTHS = [220, 440, 660, 820, 1024];
const COMET_WIDTHS = [120, 160, 200];

async function generateLogoDerivatives() {
  const source = join(logoDir, 'lunmeyo.jpg');
  for (const width of LOGO_WIDTHS) {
    const base = `lunmeyo-w${width}`;
    await sharp(source)
      .resize(width, width, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 86, effort: 4 })
      .toFile(join(logoDir, `${base}.webp`));
    await sharp(source)
      .resize(width, width, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 82, mozjpeg: true })
      .toFile(join(logoDir, `${base}.jpg`));
  }
}

async function generateCometDerivatives() {
  const source = join(publicDir, 'comet.png');
  for (const width of COMET_WIDTHS) {
    const base = `comet-w${width}`;
    await sharp(source)
      .resize(width, width, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 90, effort: 4, alphaQuality: 100 })
      .toFile(join(publicDir, `${base}.webp`));
  }
}

await generateLogoDerivatives();
await generateCometDerivatives();
console.log('Landing image derivatives written.');