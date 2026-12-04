import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  POST_IMAGE_CONSTRAINED_SOURCE_PIXELS,
  POST_IMAGE_ERROR,
  POST_IMAGE_MAX_CANVAS_PIXELS,
  POST_IMAGE_MAX_SOURCE_PIXELS,
  getPostImageSourcePixelBudget,
  POST_IMAGE_MAX_INPUT_BYTES,
  POST_IMAGE_MAX_LONG_EDGE,
  POST_IMAGE_MAX_OUTPUT_BYTES,
  computeTargetSize,
  getPostImageErrorMessage,
  getPostMediaErrorMessage,
  isPostImageOverInputLimit,
  preparePostImageForUpload,
  readTiffOrientation,
  scrubIsoBmffMetadata,
  stripJpegMetadata,
  stripPngMetadata,
  stripWebpMetadata,
} from './postImageOptimize';

const MB = 1024 * 1024;

// ---------------------------------------------------------------------------
// Synthetic containers
// ---------------------------------------------------------------------------

function concat(parts) {
  const arrays = parts.map((p) => (p instanceof Uint8Array ? p : Uint8Array.from(p)));
  const out = new Uint8Array(arrays.reduce((s, a) => s + a.length, 0));
  let o = 0;
  for (const a of arrays) {
    out.set(a, o);
    o += a.length;
  }
  return out;
}

const bytesOf = (s) => Array.from(s, (c) => c.charCodeAt(0));

/** Big-endian TIFF with Orientation (+ optional GPS IFD pointer and fake GPS block). */
function tiff(orientation, { gps = false } = {}) {
  const entries = [[0x01, 0x12, 0x00, 0x03, 0, 0, 0, 1, 0, orientation, 0, 0]];
  if (gps) entries.push([0x88, 0x25, 0x00, 0x04, 0, 0, 0, 1, 0, 0, 0, 0x30]);
  return [
    ...bytesOf('MM'), 0x00, 0x2a, 0, 0, 0, 8,
    0, entries.length,
    ...entries.flat(),
    0, 0, 0, 0,
    ...(gps ? bytesOf('GPSLAT50.4501N-GPSLON30.5234E') : []),
  ];
}

function jpegSegment(marker, payload) {
  const len = payload.length + 2;
  return [0xff, marker, len >> 8, len & 0xff, ...payload];
}

/**
 * @param {{ size?: number, orientation?: number, gps?: boolean, trailer?: boolean }} opts
 */
function makeJpegBytes({ size = 4096, orientation = 1, gps = true, trailer = true } = {}) {
  const head = [
    0xff, 0xd8,
    ...jpegSegment(0xe0, [...bytesOf('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...jpegSegment(0xe1, [...bytesOf('Exif'), 0, 0, ...tiff(orientation, { gps })]),
    ...jpegSegment(0xe1, [...bytesOf('http://ns.adobe.com/xap/1.0/'), 0, ...bytesOf('<x:xmpmeta GPS/>')]),
    ...jpegSegment(0xe2, [...bytesOf('ICC_PROFILE'), 0, 1, 1, ...bytesOf('sRGB-profile')]),
    ...jpegSegment(0xe2, [...bytesOf('MPF'), 0, 1, 2, 3]),
    ...jpegSegment(0xed, [...bytesOf('Photoshop 3.0'), 0, 9, 9]),
    ...jpegSegment(0xfe, bytesOf('camera comment')),
    ...jpegSegment(0xdb, new Array(65).fill(1)),
    ...jpegSegment(0xc0, [8, 0, 16, 0, 16, 1, 1, 0x11, 0]),
    ...jpegSegment(0xda, [1, 1, 0, 0, 63, 0]),
    // entropy data with stuffed byte and restart marker
    0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56,
  ];
  const tail = [0xff, 0xd9, ...(trailer ? bytesOf('TRAILER-EXIF-GPS') : [])];
  const pad = Math.max(0, size - head.length - tail.length);
  return concat([head, new Uint8Array(pad), tail]);
}

function pngChunk(type, data) {
  const len = data.length;
  return [len >>> 24, (len >> 16) & 255, (len >> 8) & 255, len & 255, ...bytesOf(type), ...data, 0, 0, 0, 0];
}

function makePngBytes({ orientation = 1 } = {}) {
  return concat([
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    pngChunk('IHDR', [0, 0, 0, 16, 0, 0, 0, 16, 8, 6, 0, 0, 0]),
    pngChunk('iCCP', bytesOf('icc')),
    pngChunk('tEXt', bytesOf('GPS\u0000Kyiv')),
    pngChunk('eXIf', tiff(orientation, { gps: true })),
    pngChunk('IDAT', [1, 2, 3, 4]),
    pngChunk('IEND', []),
    bytesOf('TRAILER'),
  ]);
}

function riffChunk(fourcc, data) {
  const size = data.length;
  return [...bytesOf(fourcc), size & 255, (size >> 8) & 255, (size >> 16) & 255, size >>> 24, ...data, ...(size % 2 ? [0] : [])];
}

function makeWebpBytes({ orientation = 1 } = {}) {
  const body = [
    ...bytesOf('WEBP'),
    ...riffChunk('VP8X', [0x08 | 0x04 | 0x10, 0, 0, 0, 15, 0, 0, 15, 0, 0]),
    ...riffChunk('VP8L', [0x2f, 1, 2, 3, 4]),
    ...riffChunk('EXIF', tiff(orientation, { gps: true })),
    ...riffChunk('XMP ', bytesOf('<x:xmpmeta GPS/>')),
  ];
  const size = body.length;
  return concat([bytesOf('RIFF'), [size & 255, (size >> 8) & 255, (size >> 16) & 255, size >>> 24], body]);
}

function u32(n) {
  return [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function u16(n) {
  return [(n >> 8) & 255, n & 255];
}
function box(type, payload) {
  return [...u32(payload.length + 8), ...bytesOf(type), ...payload];
}

/**
 * Minimal HEIF/AVIF: ftyp + meta(hdlr, iinf, iloc[, idat]) + mdat.
 * Items: 1 = image ("hvc1"/"av01"), 2 = Exif (orientation + GPS), 3 = XMP (mime).
 * @param {{ brand?: string, exifInIdat?: boolean, pixels?: number }} opts
 */
function makeIsoBmffBytes({ brand = 'heic', exifInIdat = false, pixels = 64 } = {}) {
  const exif = [...u32(6), ...bytesOf('Exif'), 0, 0, ...tiff(6, { gps: true })];
  const xmp = bytesOf('<x:xmpmeta><GPSLatitude>50.45</GPSLatitude></x:xmpmeta>');
  const image = new Array(pixels).fill(0xab);
  const codec = brand === 'avif' ? 'av01' : 'hvc1';
  const infe = (id, type, extra = []) => box('infe', [2, 0, 0, 0, ...u16(id), 0, 0, ...bytesOf(type), 0, ...extra]);
  const iinf = box('iinf', [0, 0, 0, 0, ...u16(3),
    ...infe(1, codec), ...infe(2, 'Exif'), ...infe(3, 'mime', [...bytesOf('application/rdf+xml'), 0])]);
  const ilocFor = (offsets) => box('iloc', [1, 0, 0, 0, 0x44, 0x00, ...u16(3),
    ...offsets.flatMap(([id, method, off, len]) => [...u16(id), ...u16(method), 0, 0, ...u16(1), ...u32(off), ...u32(len)])]);
  const hdlr = box('hdlr', [0, 0, 0, 0, 0, 0, 0, 0, ...bytesOf('pict'), ...new Array(12).fill(0), 0]);
  const ftyp = box('ftyp', [...bytesOf(brand), 0, 0, 0, 0, ...bytesOf('mif1'), ...bytesOf(brand)]);
  const idat = exifInIdat ? box('idat', exif) : [];
  const mdatPayload = [...image, ...(exifInIdat ? [] : exif), ...xmp];
  const build = (base) => {
    const imgOff = base;
    const exifOff = exifInIdat ? 0 : base + image.length;
    const xmpOff = base + image.length + (exifInIdat ? 0 : exif.length);
    return ilocFor([[1, 0, imgOff, image.length], [2, exifInIdat ? 1 : 0, exifOff, exif.length], [3, 0, xmpOff, xmp.length]]);
  };
  const metaSize = box('meta', [0, 0, 0, 0, ...hdlr, ...iinf, ...build(0), ...idat]).length;
  const base = ftyp.length + metaSize + 8;
  const meta = box('meta', [0, 0, 0, 0, ...hdlr, ...iinf, ...build(base), ...idat]);
  return Uint8Array.from([...ftyp, ...meta, ...box('mdat', mdatPayload)]);
}

function includesAscii(bytes, text) {
  return new TextDecoder('latin1').decode(bytes).includes(text);
}

function fileBytes(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result));
    reader.onerror = reject;
    reader.readAsArrayBuffer(file);
  });
}

function sizedFile(size, type, name) {
  return new File([new Uint8Array(size)], name, { type });
}

// ---------------------------------------------------------------------------
// Browser decode / canvas mocks (jsdom has no image decoding)
// ---------------------------------------------------------------------------

/** @type {WeakMap<Blob, { width: number, height: number, alpha?: boolean, fail?: boolean, probeFail?: boolean }>} */
let meta;
let urlMap;
let log;
let canvases;
let bitmaps;
let revoked;
let created;
let encoder;
let originals;

function registerImage(file, info) {
  meta.set(file, info);
  return file;
}

class MockImage {
  constructor() {
    this.onload = null;
    this.onerror = null;
    this.naturalWidth = 0;
    this.naturalHeight = 0;
  }

  set src(url) {
    const info = meta.get(urlMap.get(url));
    setTimeout(() => {
      if (!info || info.fail || info.probeFail) {
        this.onerror?.(new Event('error'));
        return;
      }
      this.naturalWidth = info.width;
      this.naturalHeight = info.height;
      this.alpha = Boolean(info.alpha);
      this.onload?.();
    }, 0);
  }
}

function defaultEncoder({ type, quality, pixels }) {
  if (type === 'image/png') return { type, size: Math.round(pixels * 1.5) };
  if (type === 'image/webp') return { type, size: Math.round(pixels * quality * 0.3) };
  return { type: 'image/jpeg', size: Math.round(pixels * quality * 0.5) };
}

beforeEach(() => {
  meta = new WeakMap();
  urlMap = new Map();
  log = [];
  canvases = [];
  bitmaps = [];
  revoked = [];
  created = [];
  encoder = defaultEncoder;
  originals = {
    createImageBitmap: globalThis.createImageBitmap,
    Image: globalThis.Image,
    createObjectURL: URL.createObjectURL,
    revokeObjectURL: URL.revokeObjectURL,
    getContext: HTMLCanvasElement.prototype.getContext,
    toBlob: HTMLCanvasElement.prototype.toBlob,
  };

  let n = 0;
  URL.createObjectURL = vi.fn((blob) => {
    n += 1;
    const url = `blob:test/${n}`;
    urlMap.set(url, blob);
    created.push(url);
    return url;
  });
  URL.revokeObjectURL = vi.fn((url) => revoked.push(url));
  globalThis.Image = MockImage;

  globalThis.createImageBitmap = vi.fn(async (file, opts = {}) => {
    log.push(`decode:${file.name}`);
    const info = meta.get(file);
    if (!info || info.fail) throw new Error('decode');
    let { width, height } = info;
    if (opts.resizeWidth) {
      height = Math.round((height * opts.resizeWidth) / width);
      width = opts.resizeWidth;
    } else if (opts.resizeHeight) {
      width = Math.round((width * opts.resizeHeight) / height);
      height = opts.resizeHeight;
    }
    const bitmap = { width, height, alpha: Boolean(info.alpha), opts, close: vi.fn() };
    bitmaps.push(bitmap);
    return bitmap;
  });

  HTMLCanvasElement.prototype.getContext = function getContext() {
    const canvas = this;
    if (!canvases.includes(canvas)) canvases.push(canvas);
    canvas.__alpha = false;
    return {
      imageSmoothingEnabled: false,
      imageSmoothingQuality: 'low',
      drawImage: vi.fn((source, x, y, w, h) => {
        canvas.__alpha = Boolean(source.alpha ?? source.__alpha);
        canvas.__draw = { x, y, w, h, sourceW: source.width, sourceH: source.height };
      }),
      getImageData: (x, y, w, h) => {
        const data = new Uint8ClampedArray(w * h * 4).fill(255);
        if (canvas.__alpha) data[3] = 0;
        return { data };
      },
    };
  };

  HTMLCanvasElement.prototype.toBlob = function toBlob(cb, type, quality) {
    log.push(`encode:${type}`);
    const out = encoder({ type, quality, pixels: this.width * this.height, canvas: this });
    const blob = new Blob([new Uint8Array(out.size)], { type: out.type });
    setTimeout(() => cb(blob), 0);
  };
});

afterEach(() => {
  globalThis.createImageBitmap = originals.createImageBitmap;
  globalThis.Image = originals.Image;
  URL.createObjectURL = originals.createObjectURL;
  URL.revokeObjectURL = originals.revokeObjectURL;
  HTMLCanvasElement.prototype.getContext = originals.getContext;
  HTMLCanvasElement.prototype.toBlob = originals.toBlob;
  vi.restoreAllMocks();
});

function expectResourcesReleased() {
  expect(created.length).toBeGreaterThan(0);
  expect([...revoked].sort()).toEqual([...created].sort());
  for (const bitmap of bitmaps) expect(bitmap.close).toHaveBeenCalled();
  for (const canvas of canvases) {
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
  }
}

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

// ---------------------------------------------------------------------------
// Metadata stripping
// ---------------------------------------------------------------------------

describe('lossless metadata stripping', () => {
  it('JPEG: drops EXIF/GPS, XMP, IPTC, MPF, comments and trailer; keeps ICC and orientation', () => {
    const src = makeJpegBytes({ orientation: 6 });
    expect(includesAscii(src, 'GPSLAT')).toBe(true);
    const out = stripJpegMetadata(src);
    expect(out.orientation).toBe(6);
    const b = out.bytes;
    expect(includesAscii(b, 'GPSLAT')).toBe(false);
    expect(includesAscii(b, 'xmpmeta')).toBe(false);
    expect(includesAscii(b, 'Photoshop')).toBe(false);
    expect(includesAscii(b, 'MPF')).toBe(false);
    expect(includesAscii(b, 'camera comment')).toBe(false);
    expect(includesAscii(b, 'TRAILER')).toBe(false);
    expect(includesAscii(b, 'ICC_PROFILE')).toBe(true);
    expect(includesAscii(b, 'JFIF')).toBe(true);
    // minimal EXIF with only the orientation, placed right after APP0
    const exifAt = new TextDecoder('latin1').decode(b).indexOf('Exif');
    expect(exifAt).toBeGreaterThan(0);
    expect(readTiffOrientation(b, exifAt + 6)).toBe(6);
    expect(b[0]).toBe(0xff);
    expect(b[1]).toBe(0xd8);
    expect(b[b.length - 2]).toBe(0xff);
    expect(b[b.length - 1]).toBe(0xd9);
    // entropy data incl. stuffed byte / RST marker preserved
    expect(includesAscii(b, '\u0012ÿ\u00004ÿÐV')).toBe(true);
  });

  it('JPEG with orientation 1 gets no EXIF block at all', () => {
    const out = stripJpegMetadata(makeJpegBytes({ orientation: 1 }));
    expect(out.orientation).toBe(1);
    expect(includesAscii(out.bytes, 'Exif')).toBe(false);
  });

  it('JPEG: truncated / corrupted data is reported as unparseable', () => {
    const full = makeJpegBytes({ trailer: false });
    expect(stripJpegMetadata(full.subarray(0, full.length - 40))).toBeNull();
    expect(stripJpegMetadata(Uint8Array.from([1, 2, 3, 4]))).toBeNull();
  });

  it('PNG: drops eXIf/tEXt and trailer, keeps colour + image chunks', () => {
    const out = stripPngMetadata(makePngBytes({ orientation: 1 }));
    expect(includesAscii(out.bytes, 'GPS')).toBe(false);
    expect(includesAscii(out.bytes, 'eXIf')).toBe(false);
    expect(includesAscii(out.bytes, 'TRAILER')).toBe(false);
    expect(includesAscii(out.bytes, 'iCCP')).toBe(true);
    expect(includesAscii(out.bytes, 'IDAT')).toBe(true);
    expect(includesAscii(out.bytes, 'IEND')).toBe(true);
    expect(stripPngMetadata(makePngBytes({ orientation: 8 })).orientation).toBe(8);
  });

  it('WebP: drops EXIF/XMP chunks, clears VP8X flags and fixes RIFF size', () => {
    const out = stripWebpMetadata(makeWebpBytes({ orientation: 1 }));
    const b = out.bytes;
    expect(includesAscii(b, 'GPS')).toBe(false);
    expect(includesAscii(b, 'XMP ')).toBe(false);
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
    expect(view.getUint32(4, true)).toBe(b.length - 8);
    const vp8xFlags = b[12 + 8];
    expect(vp8xFlags & 0x08).toBe(0);
    expect(vp8xFlags & 0x04).toBe(0);
    expect(vp8xFlags & 0x10).toBe(0x10); // alpha flag untouched
  });
});

describe('HEIF / HEIC / AVIF in-place metadata scrub', () => {
  it('overwrites Exif (keeps orientation) and XMP, file size and image data unchanged', () => {
    const src = makeIsoBmffBytes();
    expect(includesAscii(src, 'GPSLAT')).toBe(true);
    const out = scrubIsoBmffMetadata(src);
    expect(out.orientation).toBe(6);
    expect(out.bytes.length).toBe(src.length);
    expect(includesAscii(out.bytes, 'GPSLAT')).toBe(false);
    expect(includesAscii(out.bytes, 'GPSLatitude')).toBe(false);
    expect(includesAscii(out.bytes, 'TestCam')).toBe(false);
    // image payload byte-identical
    const img = new TextDecoder('latin1').decode(src).indexOf('\u00ab'.repeat(64));
    expect(img).toBeGreaterThan(0);
    expect(Array.from(out.bytes.subarray(img, img + 64))).toEqual(new Array(64).fill(0xab));
    // remaining Exif item = empty TIFF with only Orientation 6
    const tiffAt = new TextDecoder('latin1').decode(out.bytes).lastIndexOf('MM\u0000*');
    expect(readTiffOrientation(out.bytes, tiffAt)).toBe(6);
    // original buffer untouched
    expect(includesAscii(src, 'GPSLAT')).toBe(true);
  });

  it('handles Exif stored in idat (construction_method 1) and AVIF brand', () => {
    const out = scrubIsoBmffMetadata(makeIsoBmffBytes({ brand: 'avif', exifInIdat: true }));
    expect(out).not.toBeNull();
    expect(includesAscii(out.bytes, 'GPSLAT')).toBe(false);
  });

  it('returns null for non-ISO-BMFF or truncated data', () => {
    expect(scrubIsoBmffMetadata(makeJpegBytes())).toBeNull();
    const src = makeIsoBmffBytes();
    expect(scrubIsoBmffMetadata(src.subarray(0, src.length - 30))).toBeNull();
  });
});

describe('computeTargetSize', () => {
  it('keeps aspect ratio, caps long edge and iOS canvas area', () => {
    expect(computeTargetSize(8000, 6000)).toEqual({ width: 4096, height: 3072 });
    expect(computeTargetSize(3000, 4000)).toEqual({ width: 3000, height: 4000 });
    const pano = computeTargetSize(20000, 4000);
    expect(pano.width).toBe(4096);
    expect(pano.height).toBe(819);
    const square = computeTargetSize(4096, 4096);
    expect(square.width * square.height).toBeLessThanOrEqual(16_777_216);
  });
});

// ---------------------------------------------------------------------------
// preparePostImageForUpload
// ---------------------------------------------------------------------------

describe('preparePostImageForUpload — size thresholds', () => {
  it('4 MB JPEG: not re-compressed, only metadata removed (no decode)', async () => {
    const file = new File([makeJpegBytes({ size: 4 * MB, orientation: 6 })], 'a.jpg', {
      type: 'image/jpeg',
    });
    const out = await preparePostImageForUpload(file);
    expect(globalThis.createImageBitmap).not.toHaveBeenCalled();
    expect(out.type).toBe('image/jpeg');
    expect(out.name).toBe('a.jpg');
    expect(out.size).toBeLessThan(file.size);
    expect(file.size - out.size).toBeLessThan(1024);
    const bytes = await fileBytes(out);
    expect(includesAscii(bytes, 'GPSLAT')).toBe(false);
    const exifAt = new TextDecoder('latin1').decode(bytes.subarray(0, 512)).indexOf('Exif');
    expect(readTiffOrientation(bytes, exifAt + 6)).toBe(6);
  });

  it('exactly 5 MB JPEG stays on the lossless path', async () => {
    const file = new File([makeJpegBytes({ size: POST_IMAGE_MAX_OUTPUT_BYTES })], 'b.jpg', {
      type: 'image/jpeg',
    });
    const out = await preparePostImageForUpload(file);
    expect(globalThis.createImageBitmap).not.toHaveBeenCalled();
    expect(out.size).toBeLessThanOrEqual(POST_IMAGE_MAX_OUTPUT_BYTES);
  });

  it('10 MB JPEG (6000×4000): downscaled to 4096 long edge, ≤ 5 MB JPEG, resources released', async () => {
    const file = registerImage(sizedFile(10 * MB, 'image/jpeg', 'ten.jpg'), {
      width: 6000,
      height: 4000,
    });
    const phases = [];
    const out = await preparePostImageForUpload(file, { onPhase: (p) => phases.push(p) });
    expect(out.type).toBe('image/jpeg');
    expect(out.name).toBe('ten.jpg');
    expect(out.size).toBeLessThanOrEqual(POST_IMAGE_MAX_OUTPUT_BYTES);
    expect(phases).toEqual(['decode', 'optimize']);
    const [, opts] = globalThis.createImageBitmap.mock.calls[0];
    expect(opts).toMatchObject({ imageOrientation: 'from-image', resizeWidth: 4096 });
    const final = canvases[canvases.length - 1].__draw;
    expect(final).toMatchObject({ x: 0, y: 0, w: 4096, h: 2731 });
    expectResourcesReleased();
  });

  it('15 MB JPEG (8000×6000) is accepted and fits 5 MB', async () => {
    const file = registerImage(sizedFile(POST_IMAGE_MAX_INPUT_BYTES, 'image/jpeg', 'max.jpg'), {
      width: 8000,
      height: 6000,
    });
    const out = await preparePostImageForUpload(file);
    expect(out.size).toBeLessThanOrEqual(POST_IMAGE_MAX_OUTPUT_BYTES);
    expect(log.filter((e) => e.startsWith('encode:image/jpeg')).length).toBeGreaterThan(1);
  });

  it('over 15 MB is rejected before any decode', async () => {
    const file = sizedFile(POST_IMAGE_MAX_INPUT_BYTES + 1, 'image/jpeg', 'huge.jpg');
    expect(isPostImageOverInputLimit(file)).toBe(true);
    await expect(preparePostImageForUpload(file)).rejects.toMatchObject({
      code: POST_IMAGE_ERROR.TOO_LARGE_INPUT,
    });
    expect(globalThis.createImageBitmap).not.toHaveBeenCalled();
  });

  it('video files are never counted against the 15 MB photo limit', () => {
    expect(isPostImageOverInputLimit(sizedFile(16 * MB, 'video/mp4', 'v.mp4'))).toBe(false);
  });
});

describe('preparePostImageForUpload — formats', () => {
  it('PNG ≤ 5 MB is stripped losslessly and stays PNG', async () => {
    const file = new File([makePngBytes()], 'p.png', { type: 'image/png' });
    const out = await preparePostImageForUpload(file);
    expect(out.type).toBe('image/png');
    expect(includesAscii(await fileBytes(out), 'GPS')).toBe(false);
    expect(globalThis.createImageBitmap).not.toHaveBeenCalled();
  });

  it('PNG with rotating EXIF orientation is decoded so the rotation is baked in', async () => {
    const file = registerImage(new File([makePngBytes({ orientation: 6 })], 'r.png', { type: 'image/png' }), {
      width: 16,
      height: 32,
    });
    const out = await preparePostImageForUpload(file);
    expect(globalThis.createImageBitmap).toHaveBeenCalledTimes(1);
    expect(globalThis.createImageBitmap.mock.calls[0][1].imageOrientation).toBe('from-image');
    expect(out.type).toBe('image/jpeg'); // opaque source
  });

  it('transparent PNG > 5 MB keeps transparency (PNG → WebP with alpha, never JPEG)', async () => {
    const file = registerImage(sizedFile(8 * MB, 'image/png', 'logo.png'), {
      width: 3000,
      height: 3000,
      alpha: true,
    });
    const out = await preparePostImageForUpload(file);
    expect(out.type).toBe('image/webp');
    expect(out.name).toBe('logo.webp');
    expect(out.size).toBeLessThanOrEqual(POST_IMAGE_MAX_OUTPUT_BYTES);
    expect(log).not.toContain('encode:image/jpeg');
  });

  it('transparent PNG that fits as PNG stays PNG', async () => {
    encoder = ({ type, pixels }) => ({ type, size: Math.round(pixels * 0.4) });
    const file = registerImage(sizedFile(6 * MB, 'image/png', 'small-alpha.png'), {
      width: 3000,
      height: 3000,
      alpha: true,
    });
    const out = await preparePostImageForUpload(file);
    expect(out.type).toBe('image/png');
  });

  it('transparent PNG in a browser without WebP encoding is downscaled as PNG', async () => {
    encoder = ({ pixels }) => ({ type: 'image/png', size: Math.round(pixels * 0.5) });
    const file = registerImage(sizedFile(12 * MB, 'image/png', 'alpha.png'), {
      width: 4096,
      height: 4096,
      alpha: true,
    });
    const out = await preparePostImageForUpload(file);
    expect(out.type).toBe('image/png');
    expect(out.size).toBeLessThanOrEqual(POST_IMAGE_MAX_OUTPUT_BYTES);
    expect(log).not.toContain('encode:image/jpeg');
    expectResourcesReleased();
  });

  it('opaque WebP > 5 MB becomes JPEG', async () => {
    const file = registerImage(sizedFile(7 * MB, 'image/webp', 'w.webp'), { width: 5000, height: 3000 });
    const out = await preparePostImageForUpload(file);
    expect(out.type).toBe('image/jpeg');
  });

  it('WebP ≤ 5 MB is stripped losslessly', async () => {
    const file = new File([makeWebpBytes()], 'w.webp', { type: 'image/webp' });
    const out = await preparePostImageForUpload(file);
    expect(out.type).toBe('image/webp');
    expect(globalThis.createImageBitmap).not.toHaveBeenCalled();
  });

  it('HEIC ≤ 5 MB stays HEIC in every browser (no decode), metadata scrubbed', async () => {
    const src = makeIsoBmffBytes();
    const file = new File([src], 'IMG_0001.HEIC', { type: '' });
    const out = await preparePostImageForUpload(file);
    expect(globalThis.createImageBitmap).not.toHaveBeenCalled();
    expect(out.type).toBe('image/heic');
    expect(out.name).toBe('IMG_0001.heic');
    expect(out.size).toBe(src.length);
    expect(includesAscii(await fileBytes(out), 'GPSLAT')).toBe(false);
  });

  it('AVIF ≤ 5 MB with octet-stream type is scrubbed, not re-encoded', async () => {
    const file = new File([makeIsoBmffBytes({ brand: 'avif' })], 'pic.avif', {
      type: 'application/octet-stream',
    });
    const out = await preparePostImageForUpload(file);
    expect(out.type).toBe('image/avif');
    expect(globalThis.createImageBitmap).not.toHaveBeenCalled();
  });

  it('HEIC ≤ 5 MB with an unknown layout: converted when decodable, otherwise a clear error', async () => {
    const decodable = registerImage(sizedFile(3 * MB, 'image/heic', 'odd.heic'), {
      width: 4032,
      height: 3024,
    });
    expect((await preparePostImageForUpload(decodable)).type).toBe('image/jpeg');
    const undecodable = registerImage(sizedFile(3 * MB, 'image/heif', 'x.heif'), {
      width: 1,
      height: 1,
      fail: true,
    });
    await expect(preparePostImageForUpload(undecodable)).rejects.toMatchObject({
      code: POST_IMAGE_ERROR.UNSUPPORTED_FORMAT,
    });
  });

  it('HEIC > 5 MB: JPEG where the browser decodes HEIC (Safari), clear error elsewhere', async () => {
    const safari = registerImage(sizedFile(9 * MB, 'image/heic', 'big.heic'), {
      width: 8064,
      height: 6048,
    });
    const out = await preparePostImageForUpload(safari);
    expect(out.type).toBe('image/jpeg');
    expect(out.name).toBe('big.jpg');
    const chrome = registerImage(sizedFile(9 * MB, 'image/heic', 'big2.heic'), {
      width: 1,
      height: 1,
      fail: true,
    });
    await expect(preparePostImageForUpload(chrome)).rejects.toMatchObject({
      code: POST_IMAGE_ERROR.UNSUPPORTED_FORMAT,
    });
  });

  it('TIFF is never uploaded unchanged: decodable → re-encoded (GPS dropped), otherwise a clear error', async () => {
    const tiffBytes = Uint8Array.from(tiff(1, { gps: true }));
    const decodable = registerImage(new File([tiffBytes], 'scan.tiff', { type: 'image/tiff' }), {
      width: 2400,
      height: 1600,
    });
    const out = await preparePostImageForUpload(decodable);
    expect(out).not.toBe(decodable);
    expect(out.type).toBe('image/jpeg');
    expect(out.name).toBe('scan.jpg');

    const chromeTiff = registerImage(new File([tiffBytes], 'gps.tif', { type: 'image/tiff' }), {
      width: 1,
      height: 1,
      fail: true,
    });
    await expect(preparePostImageForUpload(chromeTiff)).rejects.toMatchObject({
      code: POST_IMAGE_ERROR.FORMAT_NOT_SUPPORTED,
    });
    expect(revoked.sort()).toEqual(created.sort());
  });

  it('SVG is never uploaded as-is: rasterised through <img> (no createImageBitmap), alpha kept', async () => {
    const svg = registerImage(sizedFile(2_000, 'image/svg+xml', 'logo.svg'), {
      width: 256,
      height: 128,
      alpha: true,
    });
    const out = await preparePostImageForUpload(svg);
    expect(out).not.toBe(svg);
    expect(out.type).toBe('image/png');
    expect(out.name).toBe('logo.png');
    expect(globalThis.createImageBitmap).not.toHaveBeenCalled();
    // small vector artwork is rasterised crisp (long edge 2048), aspect ratio kept
    const target = canvases.find((c) => c.__draw);
    expect(target.__draw).toMatchObject({ w: 2048, h: 1024 });
    expect(revoked.sort()).toEqual(created.sort());
  });

  it('SVG without intrinsic size or that the browser cannot render → FORMAT_NOT_SUPPORTED', async () => {
    const noSize = registerImage(sizedFile(500, 'image/svg+xml', 'nosize.svg'), {
      width: 0,
      height: 0,
    });
    await expect(preparePostImageForUpload(noSize)).rejects.toMatchObject({
      code: POST_IMAGE_ERROR.FORMAT_NOT_SUPPORTED,
    });
    const broken = registerImage(sizedFile(6 * MB, 'image/svg+xml', 'big.svg'), {
      width: 1,
      height: 1,
      fail: true,
    });
    await expect(preparePostImageForUpload(broken)).rejects.toMatchObject({
      code: POST_IMAGE_ERROR.FORMAT_NOT_SUPPORTED,
    });
  });

  it('SVG with a huge declared size is rasterised within the canvas limits', async () => {
    const svg = registerImage(sizedFile(3_000, 'image/svg+xml', 'huge.svg'), {
      width: 100000,
      height: 50000,
    });
    const out = await preparePostImageForUpload(svg);
    expect(out.size).toBeLessThanOrEqual(POST_IMAGE_MAX_OUTPUT_BYTES);
    for (const c of canvases) {
      if (c.__draw) expect(c.__draw.w * c.__draw.h).toBeLessThanOrEqual(POST_IMAGE_MAX_CANVAS_PIXELS);
    }
  });

  it('decodable BMP ≤ 5 MB is re-encoded (metadata dropped)', async () => {
    const bmp = registerImage(sizedFile(3 * MB, 'image/bmp', 'old.bmp'), { width: 1200, height: 800 });
    const out = await preparePostImageForUpload(bmp);
    expect(out.type).toBe('image/jpeg');
  });

  it('non-images are rejected', async () => {
    await expect(
      preparePostImageForUpload(sizedFile(100, 'application/pdf', 'a.pdf')),
    ).rejects.toMatchObject({ code: POST_IMAGE_ERROR.INVALID });
  });

  it('animated GIF: ≤ 5 MB passes through, > 5 MB is rejected (frames would be lost)', async () => {
    const frames = Uint8Array.from([0x47, 0x49, 0x46, 0x21, 0xf9, 0x00, 0x21, 0xf9, 0x00]);
    const small = new File([frames], 'a.gif', { type: 'image/gif' });
    expect(await preparePostImageForUpload(small)).toBe(small);
    const big = new File([frames, new Uint8Array(6 * MB)], 'b.gif', { type: 'image/gif' });
    await expect(preparePostImageForUpload(big)).rejects.toMatchObject({
      code: POST_IMAGE_ERROR.GIF_TOO_LARGE,
    });
  });
});

describe('preparePostImageForUpload — orientation and cropping', () => {
  it('portrait photo (EXIF-rotated) keeps portrait aspect, full frame, no crop', async () => {
    // probe / decode report orientation-applied size (browser applies EXIF 6)
    const file = registerImage(sizedFile(9 * MB, 'image/jpeg', 'portrait.jpg'), {
      width: 4000,
      height: 6000,
    });
    await preparePostImageForUpload(file);
    const draw = canvases[0].__draw;
    expect(draw.x).toBe(0);
    expect(draw.y).toBe(0);
    expect(draw.w).toBeLessThan(draw.h);
    expect(draw.h).toBe(POST_IMAGE_MAX_LONG_EDGE);
    expect(globalThis.createImageBitmap.mock.calls[0][1]).toMatchObject({
      imageOrientation: 'from-image',
      resizeHeight: POST_IMAGE_MAX_LONG_EDGE,
    });
    expect(draw.w / draw.h).toBeCloseTo(4000 / 6000, 2);
  });

  it('falls back to a full decode when resize options are unsupported, still scaled to 4096', async () => {
    const file = registerImage(sizedFile(9 * MB, 'image/jpeg', 'old-browser.jpg'), {
      width: 6000,
      height: 4000,
    });
    const impl = globalThis.createImageBitmap.getMockImplementation();
    globalThis.createImageBitmap.mockImplementation(async (f, opts = {}) => {
      if (opts.resizeWidth) throw new TypeError('unsupported option');
      return impl(f, opts);
    });
    const out = await preparePostImageForUpload(file);
    expect(out.size).toBeLessThanOrEqual(POST_IMAGE_MAX_OUTPUT_BYTES);
    expect(canvases[0].__draw).toMatchObject({ w: 4096, h: 2730, sourceW: 6000 });
    expectResourcesReleased();
  });
});

describe('preparePostImageForUpload — errors, memory and queue', () => {
  it('corrupted image → DECODE_FAILED; object URL revoked', async () => {
    const file = registerImage(sizedFile(6 * MB, 'image/jpeg', 'broken.jpg'), {
      width: 0,
      height: 0,
      fail: true,
    });
    await expect(preparePostImageForUpload(file)).rejects.toMatchObject({
      code: POST_IMAGE_ERROR.DECODE_FAILED,
    });
    expect(revoked).toEqual(created);
  });

  it('decompression-bomb dimensions are refused before full decode', async () => {
    const file = registerImage(sizedFile(6 * MB, 'image/png', 'bomb.png'), {
      width: 20000,
      height: 20000,
    });
    await expect(preparePostImageForUpload(file)).rejects.toMatchObject({
      code: POST_IMAGE_ERROR.DIMENSIONS_TOO_LARGE,
    });
    expect(globalThis.createImageBitmap).not.toHaveBeenCalled();
  });

  it('decode failure of a heavy (> 48 MP) readable photo → OUT_OF_MEMORY, not "damaged"', async () => {
    const file = registerImage(sizedFile(14 * MB, 'image/jpeg', 'mp108.jpg'), {
      width: 12000,
      height: 9000,
    });
    globalThis.createImageBitmap.mockRejectedValue(new DOMException('decode', 'InvalidStateError'));
    await expect(preparePostImageForUpload(file)).rejects.toMatchObject({
      code: POST_IMAGE_ERROR.OUT_OF_MEMORY,
    });
    expect(revoked).toEqual(created);
  });

  it('memory budget: iPhone/iPad and ≤ 4 GB devices get 50 MP, others 120 MP', () => {
    const iphone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15' };
    const ipad = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', maxTouchPoints: 5 };
    const mac = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', maxTouchPoints: 0 };
    const lowAndroid = { userAgent: 'Mozilla/5.0 (Linux; Android 14)', deviceMemory: 4 };
    const desktop = { userAgent: 'Mozilla/5.0 (Windows NT 10.0)', deviceMemory: 8 };
    expect(getPostImageSourcePixelBudget(iphone)).toBe(POST_IMAGE_CONSTRAINED_SOURCE_PIXELS);
    expect(getPostImageSourcePixelBudget(ipad)).toBe(POST_IMAGE_CONSTRAINED_SOURCE_PIXELS);
    expect(getPostImageSourcePixelBudget(lowAndroid)).toBe(POST_IMAGE_CONSTRAINED_SOURCE_PIXELS);
    expect(getPostImageSourcePixelBudget(mac)).toBe(POST_IMAGE_MAX_SOURCE_PIXELS);
    expect(getPostImageSourcePixelBudget(desktop)).toBe(POST_IMAGE_MAX_SOURCE_PIXELS);
    expect(getPostImageSourcePixelBudget(undefined)).toBe(POST_IMAGE_MAX_SOURCE_PIXELS);
  });

  it('constrained device: > 50 MP refused before decoding (no tab crash), 48 MP still processed', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
    );
    const big = registerImage(sizedFile(14 * MB, 'image/jpeg', 'mp108.jpg'), {
      width: 12000,
      height: 9000,
    });
    await expect(preparePostImageForUpload(big)).rejects.toMatchObject({
      code: POST_IMAGE_ERROR.OUT_OF_MEMORY,
    });
    expect(globalThis.createImageBitmap).not.toHaveBeenCalled();

    const iphone48 = registerImage(sizedFile(12 * MB, 'image/jpeg', 'mp48.jpg'), {
      width: 8064,
      height: 6048,
    });
    const out = await preparePostImageForUpload(iphone48);
    expect(out.size).toBeLessThanOrEqual(POST_IMAGE_MAX_OUTPUT_BYTES);
  });

  it('Safari regression: transparent PNG without WebP canvas encoding shrinks as PNG (≥ 1024 px) instead of failing', async () => {
    // Safari: toBlob('image/webp') returns PNG; noisy PNG ≈ 2.5 bytes/px.
    encoder = ({ type, pixels }) =>
      type === 'image/jpeg'
        ? { type, size: pixels }
        : { type: 'image/png', size: Math.round(pixels * 2.5) };
    const file = registerImage(sizedFile(8 * MB, 'image/png', 'sticker.png'), {
      width: 1800,
      height: 1800,
      alpha: true,
    });
    const out = await preparePostImageForUpload(file);
    expect(out.type).toBe('image/png');
    expect(out.size).toBeLessThanOrEqual(POST_IMAGE_MAX_OUTPUT_BYTES);
    expect(log).not.toContain('encode:image/jpeg');
    const last = canvases.filter((c) => c.__draw).pop().__draw;
    expect(Math.max(last.w, last.h)).toBeGreaterThanOrEqual(1024);
    expectResourcesReleased();
  });

  it('gives up with TOO_LARGE_OUTPUT instead of shrinking below 1600 px', async () => {
    encoder = ({ type }) => ({ type, size: 6 * MB });
    const file = registerImage(sizedFile(9 * MB, 'image/jpeg', 'noise.jpg'), {
      width: 4096,
      height: 3072,
    });
    await expect(preparePostImageForUpload(file)).rejects.toMatchObject({
      code: POST_IMAGE_ERROR.TOO_LARGE_OUTPUT,
    });
    expectResourcesReleased();
  });

  it('several large photos are processed strictly one after another', async () => {
    const files = ['1.jpg', '2.jpg', '3.jpg'].map((name) =>
      registerImage(sizedFile(12 * MB, 'image/jpeg', name), { width: 8000, height: 6000 }),
    );
    const outs = await Promise.all(files.map((f) => preparePostImageForUpload(f)));
    outs.forEach((o) => expect(o.size).toBeLessThanOrEqual(POST_IMAGE_MAX_OUTPUT_BYTES));
    const decodes = log
      .map((e, i) => (e.startsWith('decode:') ? i : -1))
      .filter((i) => i >= 0);
    expect(log.filter((e) => e.startsWith('decode:'))).toEqual([
      'decode:1.jpg',
      'decode:2.jpg',
      'decode:3.jpg',
    ]);
    // every next decode starts only after the previous photo finished encoding
    for (let k = 1; k < decodes.length; k += 1) {
      const between = log.slice(decodes[k - 1] + 1, decodes[k]);
      expect(between.some((e) => e.startsWith('encode:'))).toBe(true);
    }
    expectResourcesReleased();
  });

  it('a failed photo does not block the queue; retry after failure re-processes, success is cached', async () => {
    const file = registerImage(sizedFile(9 * MB, 'image/jpeg', 'flaky.jpg'), {
      width: 6000,
      height: 4000,
    });
    HTMLCanvasElement.prototype.toBlob = function failing(cb) {
      setTimeout(() => cb(null), 0);
    };
    await expect(preparePostImageForUpload(file)).rejects.toMatchObject({
      code: POST_IMAGE_ERROR.OPTIMIZE_FAILED,
    });
    expect(canvases.every((c) => c.width === 0)).toBe(true);

    HTMLCanvasElement.prototype.toBlob = function ok(cb, type, quality) {
      const out = defaultEncoder({ type, quality, pixels: this.width * this.height });
      setTimeout(() => cb(new Blob([new Uint8Array(out.size)], { type: out.type })), 0);
    };
    const first = await preparePostImageForUpload(file);
    const decodesAfterSuccess = globalThis.createImageBitmap.mock.calls.length;
    const second = await preparePostImageForUpload(file);
    expect(second).toBe(first);
    expect(globalThis.createImageBitmap.mock.calls.length).toBe(decodesAfterSuccess);
  });

  it('lost connection during upload (Chrome / Safari / Firefox texts) → errors.NETWORK_ERROR', () => {
    const t = (k) => `T(${k})`;
    for (const msg of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.']) {
      expect(getPostMediaErrorMessage(new TypeError(msg), t)).toBe('T(errors.NETWORK_ERROR)');
    }
    expect(getPostMediaErrorMessage(new TypeError('x is not a function'), t)).toBeNull();
    expect(getPostMediaErrorMessage(new Error('Failed to fetch'), t)).toBeNull();
  });

  it('maps optimisation errors to i18n keys and ignores other errors', () => {
    const t = (k) => `T(${k})`;
    expect(
      getPostImageErrorMessage({ code: 'x' }, t),
    ).toBeNull();
    return preparePostImageForUpload(sizedFile(16 * MB, 'image/jpeg', 'z.jpg')).catch((err) => {
      expect(getPostImageErrorMessage(err, t)).toBe('T(posts.imageErrors.POST_IMAGE_TOO_LARGE_INPUT)');
    });
  });
});
