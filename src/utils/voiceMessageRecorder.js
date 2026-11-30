const PREFERRED_MIME = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/aac',
  'audio/ogg;codecs=opus',
];

export function pickVoiceRecordingMimeType() {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const type of PREFERRED_MIME) {
    if (MediaRecorder.isTypeSupported?.(type)) return type;
  }
  return '';
}

export function voiceFileExtensionForMime(mime) {
  const m = String(mime || '').toLowerCase();
  if (m.includes('mp4') || m.includes('aac')) return 'm4a';
  if (m.includes('ogg')) return 'ogg';
  return 'webm';
}

/** @returns {Promise<{ stream: MediaStream, mimeType: string }>} */
export async function acquireVoiceInputStream() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('VOICE_UNSUPPORTED');
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mimeType = pickVoiceRecordingMimeType();
  return { stream, mimeType };
}

export function stopMediaStream(stream) {
  stream?.getTracks?.().forEach((track) => {
    try {
      track.stop();
    } catch {
      /* ignore */
    }
  });
}

export function createVoiceMediaRecorder(stream, mimeType) {
  const options = mimeType ? { mimeType } : undefined;
  return options ? new MediaRecorder(stream, options) : new MediaRecorder(stream);
}

export function isVoiceBlobUsable(blob, { minBytes = 120 } = {}) {
  return Boolean(blob && blob.size >= minBytes);
}