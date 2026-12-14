/**
 * File type rules for private chat uploads (R2). Contract: meyou-api docs/CHAT_R2_CLIENT_FORMATS.md.
 * The list of accepted types comes from `GET /uploads/chat-r2/config`; this table only resolves a type
 * when the browser reports none, and tells which file names the API accepts.
 */
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

const EXT_TO_MIME = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', jpe: 'image/jpeg', jfif: 'image/jpeg',
  png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  heic: 'image/heic', heif: 'image/heif', hif: 'image/heif',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', qt: 'video/quicktime',
  webm: 'video/webm',
  m4a: 'audio/mp4', m4b: 'audio/mp4', mp3: 'audio/mpeg',
  ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg',
  wav: 'audio/wav', wave: 'audio/wav', aac: 'audio/aac', adts: 'audio/aac',
  pdf: 'application/pdf', docx: DOCX, xlsx: XLSX, pptx: PPTX,
  doc: 'application/msword', dot: 'application/msword',
  xls: 'application/vnd.ms-excel', xlt: 'application/vnd.ms-excel',
  ppt: 'application/vnd.ms-powerpoint', pps: 'application/vnd.ms-powerpoint',
  pot: 'application/vnd.ms-powerpoint',
  txt: 'text/plain', text: 'text/plain', log: 'text/plain', md: 'text/plain',
  csv: 'text/csv', tsv: 'text/csv',
};

/** Not accepted by the API; the client converts them to JPEG / PNG before the upload. */
const CONVERTIBLE_IMAGES = new Set(['image/avif', 'image/bmp', 'image/x-bmp', 'image/x-ms-bmp']);
const CONVERTIBLE_EXT = { avif: 'image/avif', bmp: 'image/bmp' };

export function fileExtension(name) {
  return /\.([^./\\\s]+)\s*$/.exec(String(name || ''))?.[1]?.toLowerCase() ?? '';
}

export function isConvertibleChatImage(mime) {
  return CONVERTIBLE_IMAGES.has(mime);
}

function isRecording(file) {
  return typeof file?.voiceDurationSec === 'number';
}

/** Type to declare to the API (parameters removed, known wrong reports corrected by the extension). */
export function resolveChatR2Mime(file) {
  const type = String(file?.type || '').split(';')[0].trim().toLowerCase();
  // A recording is always what the recorder says: `audio/aac` in a file named `.m4a` is a raw AAC stream.
  if (isRecording(file)) return type || 'audio/webm';

  const ext = fileExtension(file?.name);
  if (!type || type === 'application/octet-stream') {
    return EXT_TO_MIME[ext] || CONVERTIBLE_EXT[ext] || 'application/octet-stream';
  }
  if (ext === 'csv' && type === 'application/vnd.ms-excel') return 'text/csv';
  if (ext === 'm4a' && (type === 'audio/mpeg' || type === 'audio/aac')) return 'audio/mp4';
  if (type === 'text/markdown' || type === 'text/x-markdown') return 'text/plain';
  if (type === 'text/tab-separated-values') return 'text/csv';
  return type;
}

/** @returns {{ mimeType: string, kind: string, maxBytes: number } | null} */
export function findChatR2TypeRule(config, mime) {
  const rule = (config?.types ?? []).find(
    (row) => row.mimeType === mime || (row.aliases ?? []).includes(mime),
  );
  return rule ?? null;
}

/** The API refuses a name with an extension outside the table, so add the extension of the real type. */
export function chatR2FileName(name, canonicalMime) {
  const value = String(name || '').trim();
  if (!value) return undefined;
  const ext = fileExtension(value);
  if (!ext || EXT_TO_MIME[ext]) return value;
  const right =
    canonicalMime === 'audio/webm'
      ? 'webm'
      : Object.keys(EXT_TO_MIME).find((key) => EXT_TO_MIME[key] === canonicalMime);
  return right ? `${value}.${right}` : value;
}
