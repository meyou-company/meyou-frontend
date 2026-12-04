/**
 * Client-side photo preparation for post create / edit (not used by the profile gallery or chat).
 *
 * - Original up to 15 MB; uploaded file is always ≤ 5 MB (same limit as `postImageUploadApi`).
 * - ≤ 5 MB JPEG / PNG / WebP: no re-compression; metadata (EXIF incl. GPS, XMP, IPTC, comments)
 *   is removed losslessly at byte level; ICC colour profile and EXIF orientation are preserved.
 * - > 5 MB, HEIC/HEIF, or PNG/WebP with a rotating EXIF orientation: decoded with the browser
 *   (orientation applied, no cropping), downscaled to a safe resolution and re-encoded.
 *   Transparent images stay PNG/WebP (never flattened to JPEG).
 * - Jobs run one at a time (shared queue) to cap peak memory; bitmaps, canvases and object URLs
 *   are released after each file.
 */
import { resolvePostMediaMime } from '../services/postImageUploadApi';
import { isAnimatedGifBuffer, isHeicLike } from './chatImageOptimize';

export const POST_IMAGE_MAX_INPUT_BYTES = 15 * 1024 * 1024;
export const POST_IMAGE_MAX_OUTPUT_BYTES = 5 * 1024 * 1024;
/** Long edge after re-encode (keeps 4K-class detail; Cloudinary derives smaller variants). */
export const POST_IMAGE_MAX_LONG_EDGE = 4096;
/** iOS Safari canvas area limit (4096 × 4096). */
export const POST_IMAGE_MAX_CANVAS_PIXELS = 16_777_216;
/** Refuse to decode sources above this (decompression-bomb / memory guard). */
export const POST_IMAGE_MAX_SOURCE_PIXELS = 120_000_000;
/**
 * Above this size a failed decode is reported as "not enough memory on this device" rather than
 * "damaged file": a full RGBA decode needs ~4 bytes per pixel (48 MP ≈ 190 MB).
 */
export const POST_IMAGE_HEAVY_SOURCE_PIXELS = 48_000_000;
/** Never shrink below this long edge while trying to fit the output limit. */
export const POST_IMAGE_MIN_LONG_EDGE = 1600;
/**
 * Transparent images are encoded losslessly (PNG) when the browser cannot encode WebP from a canvas
 * (Safari): noisy PNG barely compresses, so they may shrink further before giving up.
 */
export const POST_IMAGE_MIN_LONG_EDGE_ALPHA = 1024;
/**
 * Source-pixel budget on memory-constrained devices (iPhone/iPad WebKit, devices reporting
 * navigator.deviceMemory ≤ 4 GB). Decoding needs ~4 bytes/px before downsampling, and WebKit/
 * Android kill a tab instead of failing the decode: 50 MP (~200 MB) still covers 48/50 MP phone
 * cameras; larger sources get a clear error instead of a crashed tab and a lost draft.
 */
export const POST_IMAGE_CONSTRAINED_SOURCE_PIXELS = 50_000_000;
/** Vector images are rasterised with at least this long edge (no quality loss). */
export const POST_IMAGE_SVG_MIN_LONG_EDGE = 2048;

const JPEG_QUALITIES = [0.92, 0.88, 0.84, 0.8, 0.76];
const WEBP_QUALITIES = [0.92, 0.86, 0.8];
const DOWNSCALE_STEP = 0.8;

export const POST_IMAGE_ERROR = Object.freeze({
  INVALID: 'POST_IMAGE_INVALID',
  TOO_LARGE_INPUT: 'POST_IMAGE_TOO_LARGE_INPUT',
  UNSUPPORTED_FORMAT: 'POST_IMAGE_UNSUPPORTED_FORMAT',
  FORMAT_NOT_SUPPORTED: 'POST_IMAGE_FORMAT_NOT_SUPPORTED',
  DECODE_FAILED: 'POST_IMAGE_DECODE_FAILED',
  DIMENSIONS_TOO_LARGE: 'POST_IMAGE_DIMENSIONS_TOO_LARGE',
  OUT_OF_MEMORY: 'POST_IMAGE_OUT_OF_MEMORY',
  GIF_TOO_LARGE: 'POST_IMAGE_GIF_TOO_LARGE',
  TOO_LARGE_OUTPUT: 'POST_IMAGE_TOO_LARGE_OUTPUT',
  OPTIMIZE_FAILED: 'POST_IMAGE_OPTIMIZE_FAILED',
});

export class PostImageOptimizeError extends Error {
  /** @param {string} code one of POST_IMAGE_ERROR (i18n key `posts.imageErrors.<code>`) */
  constructor(code) {
    super(code);
    this.name = 'PostImageOptimizeError';
    this.code = code;
  }
}

export function isPostImageOptimizeError(err) {
  return err instanceof PostImageOptimizeError;
}

/** Localized toast text for optimisation errors; null for any other error. */
export function getPostImageErrorMessage(err, t) {
  if (!isPostImageOptimizeError(err)) return null;
  return t(`posts.imageErrors.${err.code}`);
}

/**
 * Lost connection during the direct Cloudinary upload (`fetch` rejects with a TypeError whose
 * text differs per browser: Chrome "Failed to fetch", Safari "Load failed", Firefox
 * "NetworkError…"). Axios network errors are already localized by `getApiErrorMessage`.
 */
export function isFetchNetworkError(err) {
  return (
    err instanceof TypeError &&
    /failed to fetch|load failed|networkerror|network request failed/i.test(String(err.message))
  );
}

/** Localized toast text for post photo errors (optimisation or lost connection); null otherwise. */
export function getPostMediaErrorMessage(err, t) {
  if (isFetchNetworkError(err)) return t('errors.NETWORK_ERROR');
  return getPostImageErrorMessage(err, t);
}

export function isPostImageFile(file) {
  return resolvePostMediaMime(file).startsWith('image/');
}

/** Selection-time guard: image originals over 15 MB are rejected before entering the draft. */
export function isPostImageOverInputLimit(file) {
  return isPostImageFile(file) && Number(file?.size) > POST_IMAGE_MAX_INPUT_BYTES;
}

// ---------------------------------------------------------------------------
// Byte-level metadata handling (lossless)
// ---------------------------------------------------------------------------

function ascii(bytes, start, length) {
  let s = '';
  for (let i = 0; i < length && start + i < bytes.length; i += 1) {
    s += String.fromCharCode(bytes[start + i]);
  }
  return s;
}

/** True for iPhone / iPad WebKit (iPadOS reports a desktop "Macintosh" UA with touch). */
function isAppleMobileWebKit(nav) {
  const ua = String(nav?.userAgent || '');
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return /Macintosh/i.test(ua) && Number(nav?.maxTouchPoints) > 1;
}

/**
 * Largest source (width × height) this device is allowed to decode.
 * @param {Navigator} [nav]
 */
export function getPostImageSourcePixelBudget(nav = typeof navigator !== 'undefined' ? navigator : undefined) {
  const memory = Number(nav?.deviceMemory);
  const constrained =
    isAppleMobileWebKit(nav) || (Number.isFinite(memory) && memory > 0 && memory <= 4);
  return constrained
    ? Math.min(POST_IMAGE_CONSTRAINED_SOURCE_PIXELS, POST_IMAGE_MAX_SOURCE_PIXELS)
    : POST_IMAGE_MAX_SOURCE_PIXELS;
}

/**
 * EXIF orientation (1–8) from a TIFF block; 1 when missing / unreadable.
 * @param {Uint8Array} bytes
 * @param {number} start offset of the TIFF header ("II*\0" / "MM\0*")
 */
export function readTiffOrientation(bytes, start = 0) {
  try {
    if (start + 8 > bytes.length) return 1;
    const order = ascii(bytes, start, 2);
    const little = order === 'II';
    if (!little && order !== 'MM') return 1;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint16(start + 2, little) !== 42) return 1;
    const ifd = start + view.getUint32(start + 4, little);
    if (ifd + 2 > bytes.length) return 1;
    const count = view.getUint16(ifd, little);
    for (let i = 0; i < count; i += 1) {
      const entry = ifd + 2 + i * 12;
      if (entry + 12 > bytes.length) return 1;
      if (view.getUint16(entry, little) === 0x0112) {
        const value = view.getUint16(entry + 8, little);
        return value >= 1 && value <= 8 ? value : 1;
      }
    }
  } catch {
    /* malformed EXIF → treat as upright */
  }
  return 1;
}

/** Minimal APP1 Exif segment carrying only the Orientation tag. */
function buildOrientationApp1(orientation) {
  const payload = [
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // "Exif\0\0"
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, // TIFF header (big endian), IFD0 at 8
    0x00, 0x01, // one entry
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientation, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, // no next IFD
  ];
  const length = payload.length + 2;
  return Uint8Array.from([0xff, 0xe1, (length >> 8) & 0xff, length & 0xff, ...payload]);
}

function concatChunks(chunks) {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

/**
 * Strip JPEG metadata: drops APP1 (EXIF/XMP), APP3–APP13, APP15, COM, MPF and any trailer after EOI
 * (embedded previews / motion-photo data). Keeps JFIF, ICC (APP2 ICC_PROFILE), Adobe (APP14) and
 * re-inserts orientation as a minimal EXIF block.
 * @returns {{ bytes: Uint8Array, orientation: number } | null} null when not a parseable JPEG
 */
export function stripJpegMetadata(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const kept = [];
  let orientation = 1;
  let offset = 2;
  let sawEoi = false;

  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    let markerAt = offset;
    while (markerAt < bytes.length && bytes[markerAt] === 0xff) markerAt += 1;
    if (markerAt >= bytes.length) return null;
    const marker = bytes[markerAt];
    const segStart = markerAt - 1;

    if (marker === 0xd9) {
      kept.push(bytes.subarray(segStart, markerAt + 1));
      sawEoi = true;
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      kept.push(bytes.subarray(segStart, markerAt + 1));
      offset = markerAt + 1;
      continue;
    }
    if (markerAt + 3 > bytes.length) return null;
    const length = (bytes[markerAt + 1] << 8) | bytes[markerAt + 2];
    if (length < 2) return null;
    const segEnd = markerAt + 1 + length;
    if (segEnd > bytes.length) return null;
    const dataStart = markerAt + 3;

    if (marker === 0xda) {
      // Start of scan: copy header + entropy-coded data up to the next real marker.
      let scan = segEnd;
      while (scan < bytes.length - 1) {
        if (bytes[scan] === 0xff) {
          const next = bytes[scan + 1];
          if (next !== 0x00 && !(next >= 0xd0 && next <= 0xd7) && next !== 0xff) break;
        }
        scan += 1;
      }
      if (scan >= bytes.length - 1) return null; // truncated scan
      kept.push(bytes.subarray(segStart, scan));
      offset = scan;
      continue;
    }

    const isApp = marker >= 0xe0 && marker <= 0xef;
    let keep = true;
    if (marker === 0xe1) {
      if (ascii(bytes, dataStart, 6) === 'Exif\0\0') {
        orientation = readTiffOrientation(bytes, dataStart + 6);
      }
      keep = false;
    } else if (marker === 0xe2) {
      keep = ascii(bytes, dataStart, 12) === 'ICC_PROFILE\0';
    } else if (marker === 0xfe) {
      keep = false;
    } else if (isApp && marker !== 0xe0 && marker !== 0xee) {
      keep = false;
    }
    if (keep) kept.push(bytes.subarray(segStart, segEnd));
    offset = segEnd;
  }

  if (!sawEoi) return null;

  const out = [bytes.subarray(0, 2)];
  let rest = kept;
  if (kept.length && kept[0][1] === 0xe0) {
    out.push(kept[0]);
    rest = kept.slice(1);
  }
  if (orientation !== 1) out.push(buildOrientationApp1(orientation));
  out.push(...rest);
  return { bytes: concatChunks(out), orientation };
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_DROP_CHUNKS = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);

/**
 * Strip PNG text / EXIF / time chunks and any trailer after IEND; keeps colour chunks (iCCP, sRGB…).
 * @returns {{ bytes: Uint8Array, orientation: number } | null}
 */
export function stripPngMetadata(bytes) {
  if (bytes.length < 8 || PNG_SIGNATURE.some((b, i) => bytes[i] !== b)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept = [bytes.subarray(0, 8)];
  let orientation = 1;
  let offset = 8;
  let sawEnd = false;
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset);
    const type = ascii(bytes, offset + 4, 4);
    const end = offset + 12 + length;
    if (end > bytes.length) return null;
    if (type === 'eXIf') {
      orientation = readTiffOrientation(bytes, offset + 8);
    } else if (!PNG_DROP_CHUNKS.has(type)) {
      kept.push(bytes.subarray(offset, end));
    }
    offset = end;
    if (type === 'IEND') {
      sawEnd = true;
      break;
    }
  }
  if (!sawEnd) return null;
  return { bytes: concatChunks(kept), orientation };
}

/**
 * Strip WebP EXIF / XMP chunks and clear the matching VP8X flags.
 * @returns {{ bytes: Uint8Array, orientation: number } | null}
 */
export function stripWebpMetadata(bytes) {
  if (bytes.length < 12 || ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riffEnd = Math.min(bytes.length, 8 + view.getUint32(4, true));
  const kept = [];
  let orientation = 1;
  let offset = 12;
  while (offset + 8 <= riffEnd) {
    const fourcc = ascii(bytes, offset, 4);
    const size = view.getUint32(offset + 4, true);
    const end = offset + 8 + size + (size % 2);
    if (offset + 8 + size > riffEnd) return null;
    if (fourcc === 'EXIF') {
      const dataStart = offset + 8;
      const tiffStart = ascii(bytes, dataStart, 6) === 'Exif\0\0' ? dataStart + 6 : dataStart;
      orientation = readTiffOrientation(bytes, tiffStart);
    } else if (fourcc !== 'XMP ') {
      const chunk = bytes.slice(offset, Math.min(end, riffEnd));
      if (fourcc === 'VP8X' && chunk.length > 8) chunk[8] &= ~(0x08 | 0x04);
      kept.push(chunk);
    }
    offset = end;
  }
  const body = concatChunks(kept);
  const header = new Uint8Array(12);
  header.set(bytes.subarray(0, 12));
  new DataView(header.buffer).setUint32(4, body.length + 4, true);
  return { bytes: concatChunks([header, body]), orientation };
}

/**
 * HEIF / HEIC / AVIF (ISO-BMFF): overwrite metadata items in place, so the file keeps its exact
 * size and structure (no re-encode, offsets in `iloc` stay valid).
 * - `Exif` items → an empty EXIF block that keeps only the Orientation tag;
 * - `mime` items (XMP) → whitespace.
 * Pixel data, colour profile and `irot`/`imir` (the HEIF rotation) are untouched.
 * @returns {{ bytes: Uint8Array, orientation: number } | null} null when the container is not
 *   understood (caller must not upload the original as-is).
 */
export function scrubIsoBmffMetadata(input) {
  const bytes = input.slice();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const len = bytes.length;

  const readBox = (offset, end) => {
    if (offset + 8 > end) return null;
    let size = view.getUint32(offset);
    const type = ascii(bytes, offset + 4, 4);
    let header = 8;
    if (size === 1) {
      if (offset + 16 > end) return null;
      const hi = view.getUint32(offset + 8);
      if (hi !== 0) return null;
      size = view.getUint32(offset + 12);
      header = 16;
    } else if (size === 0) {
      size = end - offset;
    }
    if (size < header || offset + size > end) return null;
    return { type, start: offset, dataStart: offset + header, end: offset + size };
  };
  const children = (start, end) => {
    const out = [];
    let o = start;
    while (o < end) {
      const box = readBox(o, end);
      if (!box) return null;
      out.push(box);
      o = box.end;
    }
    return out;
  };
  const readUint = (offset, size) => {
    if (size === 0) return 0;
    if (size === 2) return view.getUint16(offset);
    if (size === 4) return view.getUint32(offset);
    if (size === 8) return view.getUint32(offset) === 0 ? view.getUint32(offset + 4) : NaN;
    return NaN;
  };

  try {
    const top = children(0, len);
    if (!top || !top.length || top[0].type !== 'ftyp') return null;
    const metas = top.filter((b) => b.type === 'meta');
    if (metas.length !== 1) return null;
    const metaKids = children(metas[0].dataStart + 4, metas[0].end); // FullBox header
    if (!metaKids) return null;
    const iinf = metaKids.find((b) => b.type === 'iinf');
    const iloc = metaKids.find((b) => b.type === 'iloc');
    const idat = metaKids.find((b) => b.type === 'idat');
    if (!iinf || !iloc) return null;

    // iinf → item types
    const iinfVersion = bytes[iinf.dataStart];
    const entriesAt = iinf.dataStart + 4 + (iinfVersion === 0 ? 2 : 4);
    const infes = children(entriesAt, iinf.end);
    if (!infes) return null;
    /** @type {Map<number, 'exif' | 'xmp'>} */
    const targets = new Map();
    for (const infe of infes) {
      if (infe.type !== 'infe') continue;
      const v = bytes[infe.dataStart];
      if (v < 2) continue;
      let o = infe.dataStart + 4;
      const itemId = v === 2 ? view.getUint16(o) : view.getUint32(o);
      o += (v === 2 ? 2 : 4) + 2; // item_ID + protection index
      const itemType = ascii(bytes, o, 4);
      o += 4;
      if (itemType === 'Exif') targets.set(itemId, 'exif');
      if (itemType === 'mime') {
        let nameEnd = o;
        while (nameEnd < infe.end && bytes[nameEnd] !== 0) nameEnd += 1; // item_name
        const ct = ascii(bytes, nameEnd + 1, Math.min(64, infe.end - nameEnd - 1));
        if (ct.startsWith('application/rdf+xml')) targets.set(itemId, 'xmp');
      }
    }

    // iloc → byte ranges of those items
    const v = bytes[iloc.dataStart];
    if (v > 2) return null;
    let o = iloc.dataStart + 4;
    const offsetSize = bytes[o] >> 4;
    const lengthSize = bytes[o] & 15;
    const baseOffsetSize = bytes[o + 1] >> 4;
    const indexSize = v === 0 ? 0 : bytes[o + 1] & 15;
    o += 2;
    const itemCount = v < 2 ? view.getUint16(o) : view.getUint32(o);
    o += v < 2 ? 2 : 4;
    /** @type {{ kind: 'exif' | 'xmp', ranges: [number, number][] }[]} */
    const found = [];
    for (let i = 0; i < itemCount; i += 1) {
      const itemId = v < 2 ? view.getUint16(o) : view.getUint32(o);
      o += v < 2 ? 2 : 4;
      let method = 0;
      if (v >= 1) {
        method = view.getUint16(o) & 15;
        o += 2;
      }
      o += 2; // data_reference_index
      const base = readUint(o, baseOffsetSize);
      o += baseOffsetSize;
      const extentCount = view.getUint16(o);
      o += 2;
      const ranges = [];
      for (let e = 0; e < extentCount; e += 1) {
        o += indexSize;
        const off = readUint(o, offsetSize);
        o += offsetSize;
        const length = readUint(o, lengthSize);
        o += lengthSize;
        ranges.push([off, length]);
      }
      if (o > iloc.end) return null;
      const kind = targets.get(itemId);
      if (!kind) continue;
      if (method === 2 || (method === 1 && !idat)) return null;
      const origin = method === 1 ? idat.dataStart : 0;
      const abs = [];
      for (const [off, length] of ranges) {
        const start = origin + base + off;
        const size = length === 0 ? len - start : length;
        if (!Number.isFinite(start) || !Number.isFinite(size) || start < 0 || start + size > len) {
          return null;
        }
        abs.push([start, size]);
      }
      found.push({ kind, ranges: abs });
    }
    if (found.length < targets.size) return null;

    let orientation = 1;
    for (const item of found) {
      if (item.kind === 'exif' && item.ranges.length) {
        const [start, size] = item.ranges[0];
        if (size >= 4) {
          const tiffStart = start + 4 + view.getUint32(start);
          if (tiffStart < start + size) {
            orientation = Math.max(orientation, readTiffOrientation(bytes, tiffStart));
          }
        }
      }
    }

    for (const item of found) {
      for (const [start, size] of item.ranges) {
        bytes.fill(item.kind === 'xmp' ? 0x20 : 0x00, start, start + size);
      }
      if (item.kind === 'exif' && item.ranges.length) {
        const [start, size] = item.ranges[0];
        // u32 offset to TIFF (0) + minimal big-endian TIFF
        const withOrientation = [
          0, 0, 0, 0, 0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8,
          0, 1, 0x01, 0x12, 0x00, 0x03, 0, 0, 0, 1, 0, orientation, 0, 0,
          0, 0, 0, 0,
        ];
        const empty = [0, 0, 0, 0, 0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0];
        const block = size >= withOrientation.length ? withOrientation : empty;
        if (size >= block.length) bytes.set(block, start);
      }
    }
    return { bytes, orientation };
  } catch {
    return null;
  }
}

const ISOBMFF_MIMES = new Set(['image/heic', 'image/heif', 'image/avif', 'image/heic-sequence', 'image/heif-sequence']);

// ---------------------------------------------------------------------------
// Decode / encode helpers
// ---------------------------------------------------------------------------

function readViaFileReader(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('read'));
    reader.readAsArrayBuffer(file);
  });
}

async function readBytes(file) {
  const buffer =
    typeof file.arrayBuffer === 'function'
      ? await file.arrayBuffer()
      : await readViaFileReader(file);
  return new Uint8Array(buffer);
}

function yieldToMain() {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function baseName(name) {
  return (
    String(name || 'photo')
      .replace(/\.[^.]+$/i, '')
      .slice(0, 120) || 'photo'
  );
}

const MIME_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/avif': 'avif',
};

function makeFile(data, originalName, mime) {
  return new File([data], `${baseName(originalName)}.${MIME_EXT[mime] || 'jpg'}`, {
    type: mime,
    lastModified: Date.now(),
  });
}

/** Reads natural (orientation-applied) size without a full-resolution decode. */
function probeImageSize(file) {
  return new Promise((resolve, reject) => {
    if (typeof Image === 'undefined' || typeof URL?.createObjectURL !== 'function') {
      resolve(null);
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    const done = (fn) => {
      img.onload = null;
      img.onerror = null;
      URL.revokeObjectURL(url);
      fn();
    };
    img.onload = () =>
      done(() => resolve({ width: img.naturalWidth, height: img.naturalHeight }));
    img.onerror = () => done(() => reject(new Error('decode')));
    img.src = url;
  });
}

function isSvgMime(mime) {
  return String(mime || '').includes('svg');
}

/** Vector: upscale small artwork to a crisp raster, still within the canvas limits. */
export function computeSvgTargetSize(width, height) {
  const longEdge = Math.max(width, height);
  if (longEdge >= POST_IMAGE_SVG_MIN_LONG_EDGE) return computeTargetSize(width, height);
  const scale = POST_IMAGE_SVG_MIN_LONG_EDGE / longEdge;
  return computeTargetSize(width * scale, height * scale);
}

export function computeTargetSize(width, height) {
  const longEdge = Math.max(width, height);
  let scale = longEdge > POST_IMAGE_MAX_LONG_EDGE ? POST_IMAGE_MAX_LONG_EDGE / longEdge : 1;
  if (width * height * scale * scale > POST_IMAGE_MAX_CANVAS_PIXELS) {
    scale = Math.sqrt(POST_IMAGE_MAX_CANVAS_PIXELS / (width * height));
  }
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  };
}

/**
 * Decode with EXIF orientation applied. When the browser supports it, the decoder downsamples
 * directly (resizeWidth) so a 100 MP photo never lives in memory at full size.
 * @returns {Promise<ImageBitmap | HTMLImageElement & { close?: () => void }>}
 */
async function decodeOriented(file, probe) {
  if (typeof createImageBitmap === 'function') {
    const base = { imageOrientation: 'from-image', premultiplyAlpha: 'default' };
    if (probe) {
      const target = computeTargetSize(probe.width, probe.height);
      if (target.width < probe.width) {
        try {
          // One dimension only (the long edge): the other follows the aspect ratio,
          // so the image is never distorted even if a browser resizes before rotating.
          const resize =
            probe.width >= probe.height
              ? { resizeWidth: target.width }
              : { resizeHeight: target.height };
          return await createImageBitmap(file, { ...base, ...resize, resizeQuality: 'high' });
        } catch {
          /* resize options unsupported → full decode below */
        }
      }
    }
    return createImageBitmap(file, base);
  }
  return loadImageElement(file);
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('decode'));
    };
    img.src = url;
  });
}

function sourceSize(source) {
  return {
    width: source.naturalWidth || source.width,
    height: source.naturalHeight || source.height,
  };
}

function createCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function releaseCanvas(canvas) {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

function drawScaled(source, width, height) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) {
    releaseCanvas(canvas);
    throw new PostImageOptimizeError(POST_IMAGE_ERROR.OPTIMIZE_FAILED);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);
  return { canvas, ctx };
}

/** Full-image alpha scan in row strips (bounded memory, early exit). */
export function canvasHasTransparency(ctx, width, height) {
  const strip = Math.max(1, Math.floor(262_144 / Math.max(1, width)));
  for (let y = 0; y < height; y += strip) {
    const h = Math.min(strip, height - y);
    const data = ctx.getImageData(0, y, width, h).data;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 255) return true;
    }
  }
  return false;
}

function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('toBlob'))),
      mime,
      quality,
    );
  });
}

async function encodeOnce(canvas, hasAlpha) {
  if (hasAlpha) {
    const png = await canvasToBlob(canvas, 'image/png');
    if (png.size <= POST_IMAGE_MAX_OUTPUT_BYTES) return { blob: png, mime: 'image/png' };
    for (const q of WEBP_QUALITIES) {
      const webp = await canvasToBlob(canvas, 'image/webp', q);
      // Browsers without WebP encoding fall back to PNG — no point retrying qualities.
      if (webp.type !== 'image/webp') break;
      if (webp.size <= POST_IMAGE_MAX_OUTPUT_BYTES) return { blob: webp, mime: 'image/webp' };
    }
    return null;
  }
  for (const q of JPEG_QUALITIES) {
    const jpeg = await canvasToBlob(canvas, 'image/jpeg', q);
    if (jpeg.size <= POST_IMAGE_MAX_OUTPUT_BYTES) return { blob: jpeg, mime: 'image/jpeg' };
    await yieldToMain();
  }
  return null;
}

async function reencode(file, mime, onPhase) {
  onPhase?.('decode');
  await yieldToMain();

  let probe = null;
  try {
    probe = await probeImageSize(file);
  } catch {
    throw new PostImageOptimizeError(
      isHeicLike(mime, file?.name)
        ? POST_IMAGE_ERROR.UNSUPPORTED_FORMAT
        : POST_IMAGE_ERROR.DECODE_FAILED,
    );
  }
  const svg = isSvgMime(mime);
  if (svg && (!probe || !probe.width || !probe.height)) {
    // No intrinsic size (no width/height/viewBox) → nothing meaningful to rasterise.
    throw new PostImageOptimizeError(POST_IMAGE_ERROR.DECODE_FAILED);
  }
  const sourcePixels = probe ? probe.width * probe.height : 0;
  if (!svg && sourcePixels > POST_IMAGE_MAX_SOURCE_PIXELS) {
    throw new PostImageOptimizeError(POST_IMAGE_ERROR.DIMENSIONS_TOO_LARGE);
  }
  if (!svg && sourcePixels > getPostImageSourcePixelBudget()) {
    // Phones kill the tab (losing the draft) rather than failing the decode: refuse up front.
    throw new PostImageOptimizeError(POST_IMAGE_ERROR.OUT_OF_MEMORY);
  }

  let source;
  try {
    // SVG: <img> only — scripts never run and external resources are not fetched in image mode.
    source = svg ? await loadImageElement(file) : await decodeOriented(file, probe);
  } catch {
    // The size probe succeeded, so the file is a readable image: a failure on a heavy source
    // means the browser ran out of decode memory (typical on phones), not a damaged file.
    if (probe && probe.width * probe.height > POST_IMAGE_HEAVY_SOURCE_PIXELS) {
      throw new PostImageOptimizeError(POST_IMAGE_ERROR.OUT_OF_MEMORY);
    }
    throw new PostImageOptimizeError(
      isHeicLike(mime, file?.name)
        ? POST_IMAGE_ERROR.UNSUPPORTED_FORMAT
        : POST_IMAGE_ERROR.DECODE_FAILED,
    );
  }

  onPhase?.('optimize');
  await yieldToMain();

  let canvas = null;
  try {
    const natural = sourceSize(source);
    if (!natural.width || !natural.height) {
      throw new PostImageOptimizeError(POST_IMAGE_ERROR.DECODE_FAILED);
    }
    let { width, height } = svg
      ? computeSvgTargetSize(natural.width, natural.height)
      : computeTargetSize(natural.width, natural.height);
    let drawn = drawScaled(source, width, height);
    canvas = drawn.canvas;
    source.close?.();
    source = null;

    const mayHaveAlpha = mime !== 'image/jpeg' && !isHeicLike(mime, file?.name);
    const hasAlpha = mayHaveAlpha && canvasHasTransparency(drawn.ctx, width, height);

    for (;;) {
      const encoded = await encodeOnce(canvas, hasAlpha);
      if (encoded) return makeFile(encoded.blob, file.name, encoded.mime);

      const nextW = Math.floor(width * DOWNSCALE_STEP);
      const nextH = Math.floor(height * DOWNSCALE_STEP);
      const minLongEdge = hasAlpha ? POST_IMAGE_MIN_LONG_EDGE_ALPHA : POST_IMAGE_MIN_LONG_EDGE;
      if (Math.max(nextW, nextH) < minLongEdge) {
        throw new PostImageOptimizeError(POST_IMAGE_ERROR.TOO_LARGE_OUTPUT);
      }
      await yieldToMain();
      const prev = canvas;
      drawn = drawScaled(prev, nextW, nextH);
      canvas = drawn.canvas;
      releaseCanvas(prev);
      width = nextW;
      height = nextH;
    }
  } catch (err) {
    if (isPostImageOptimizeError(err)) throw err;
    throw new PostImageOptimizeError(POST_IMAGE_ERROR.OPTIMIZE_FAILED);
  } finally {
    source?.close?.();
    releaseCanvas(canvas);
  }
}

const STRIPPERS = {
  'image/jpeg': stripJpegMetadata,
  'image/jpg': stripJpegMetadata,
  'image/png': stripPngMetadata,
  'image/webp': stripWebpMetadata,
};

function resolveImageMime(file) {
  const mime = resolvePostMediaMime(file);
  if (mime.startsWith('image/')) return mime;
  // Some pickers report HEIC/AVIF as application/octet-stream: trust the extension.
  const ext = String(file?.name || '').split('.').pop()?.toLowerCase();
  if (ext === 'heic' || ext === 'heif') return `image/${ext}`;
  if (ext === 'avif') return 'image/avif';
  return mime;
}

async function prepareImage(file, onPhase) {
  const mime = resolveImageMime(file);
  if (!mime.startsWith('image/')) {
    throw new PostImageOptimizeError(POST_IMAGE_ERROR.INVALID);
  }
  if (file.size > POST_IMAGE_MAX_INPUT_BYTES) {
    throw new PostImageOptimizeError(POST_IMAGE_ERROR.TOO_LARGE_INPUT);
  }

  const small = file.size <= POST_IMAGE_MAX_OUTPUT_BYTES;
  const heic = isHeicLike(mime, file.name);

  // Vector images are never uploaded as-is: an SVG served from res.cloudinary.com is active
  // content (scripts, external references, metadata). Rasterise to PNG/WebP via <img> + canvas.
  if (isSvgMime(mime)) {
    try {
      return await reencode(file, mime, onPhase);
    } catch (err) {
      throw unsupportedIfUndecodable(err);
    }
  }

  // HEIC / HEIF / AVIF ≤ 5 MB: keep the original encoding (works in every browser, Cloudinary
  // converts on delivery), only metadata items are overwritten in place.
  if (small && (heic || ISOBMFF_MIMES.has(mime))) {
    onPhase?.('metadata');
    const scrubbed = scrubIsoBmffMetadata(await readBytes(file));
    if (scrubbed) return makeFile(scrubbed.bytes, file.name, MIME_EXT[mime] ? mime : 'image/heic');
    // Unknown container layout → try a browser decode (Safari) below; never upload unscrubbed.
  }

  if (mime === 'image/gif') {
    const bytes = await readBytes(file);
    if (isAnimatedGifBuffer(bytes.buffer)) {
      if (small) return file;
      throw new PostImageOptimizeError(POST_IMAGE_ERROR.GIF_TOO_LARGE);
    }
    if (small) return file; // GIF carries no EXIF
    return reencode(file, mime, onPhase);
  }

  const strip = STRIPPERS[mime];
  if (small && !heic && strip) {
    onPhase?.('metadata');
    const stripped = strip(await readBytes(file));
    if (stripped) {
      const needsBakedOrientation = mime !== 'image/jpeg' && stripped.orientation !== 1;
      if (!needsBakedOrientation) {
        return makeFile(stripped.bytes, file.name, mime === 'image/jpg' ? 'image/jpeg' : mime);
      }
    }
    // Unparseable container or rotated PNG/WebP → decode path validates and bakes orientation.
  }

  const knownPhotoFormat =
    Boolean(strip) || heic || ISOBMFF_MIMES.has(mime) || mime === 'image/gif';
  if (!knownPhotoFormat) {
    // Other rasters (BMP, TIFF, ICO…): always re-encoded, which drops EXIF/GPS/XMP/IPTC.
    // They are never uploaded unchanged — TIFF in particular carries GPS & camera data and
    // we have no lossless stripper for it. Not decodable here → clear error, nothing uploaded.
    try {
      return await reencode(file, mime, onPhase);
    } catch (err) {
      throw unsupportedIfUndecodable(err);
    }
  }

  // > 5 MB, HEIC/HEIF that could not be scrubbed, or files that need orientation baked in.
  return reencode(file, mime, onPhase);
}

function unsupportedIfUndecodable(err) {
  if (
    isPostImageOptimizeError(err) &&
    (err.code === POST_IMAGE_ERROR.DECODE_FAILED ||
      err.code === POST_IMAGE_ERROR.UNSUPPORTED_FORMAT)
  ) {
    return new PostImageOptimizeError(POST_IMAGE_ERROR.FORMAT_NOT_SUPPORTED);
  }
  return err;
}

let queue = Promise.resolve();
/** @type {WeakMap<Blob, File>} prepared output per original draft file (retry without re-work) */
const preparedCache = new WeakMap();

/**
 * Prepare one post photo for upload. Calls are serialised; successful results are cached per
 * original File so a retry after a network error does not repeat the work.
 * @param {File} file
 * @param {{ onPhase?: (phase: 'metadata' | 'decode' | 'optimize') => void }} [options]
 * @returns {Promise<File>} file ≤ 5 MB, ready for `uploadPostMedia`
 */
export function preparePostImageForUpload(file, { onPhase } = {}) {
  if (!file) return Promise.reject(new PostImageOptimizeError(POST_IMAGE_ERROR.INVALID));
  const cached = preparedCache.get(file);
  if (cached) return Promise.resolve(cached);

  const job = queue.then(async () => {
    const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const out = await prepareImage(file, onPhase);
    if (out.size > POST_IMAGE_MAX_OUTPUT_BYTES) {
      throw new PostImageOptimizeError(POST_IMAGE_ERROR.TOO_LARGE_OUTPUT);
    }
    preparedCache.set(file, out);
    const ended = typeof performance !== 'undefined' ? performance.now() : Date.now();
    console.info('[post-image-optimize]', {
      inType: file.type,
      inBytes: file.size,
      outType: out.type,
      outBytes: out.size,
      ms: Math.round(ended - started),
    });
    return out;
  });
  queue = job.catch(() => undefined);
  return job;
}
