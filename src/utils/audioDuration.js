/**
 * @param {unknown} value seconds
 * @returns {value is number}
 */
export function isFiniteAudioDuration(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/** Reject 0, Infinity, and sub-50ms noise from broken WebM metadata. */
export function normalizeElementDuration(value) {
  if (!isFiniteAudioDuration(value) || value < 0.05) return null;
  return value;
}

/**
 * @param {number} barIndex 0-based
 * @param {number} barCount
 * @param {number} progress 0..1
 */
export function isVoiceWaveBarPlayed(barIndex, barCount, progress) {
  if (!barCount || barCount < 1) return false;
  const clamped = Math.min(1, Math.max(0, progress));
  return (barIndex + 1) / barCount <= clamped + 1e-9;
}

/**
 * @param {number} currentSec
 * @param {number | null | undefined} durationSec
 */
export function computeVoicePlaybackProgress(currentSec, durationSec) {
  const total = normalizeElementDuration(durationSec);
  if (!total) return 0;
  const current = normalizeElementDuration(currentSec) ?? 0;
  return Math.min(1, Math.max(0, current / total));
}

/**
 * Parse attachment / API hints (seconds or ms).
 * @param {Record<string, unknown> | null | undefined} att
 */
/**
 * Maps recorded seconds to API `duration` (positive integer seconds).
 */
export function resolveVoiceAttachmentDurationForApi(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    return undefined;
  }
  return Math.max(1, Math.ceil(seconds));
}

export function pickAttachmentDurationSeconds(att) {
  if (!att) return null;
  const candidates = [
    att.duration,
    att.durationSec,
    att.durationSeconds,
    att.audioDuration,
    att.metadata?.duration,
    att.metadata?.durationSec,
  ];
  for (const raw of candidates) {
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) continue;
    const seconds = n > 86400 ? n / 1000 : n;
    const normalized = normalizeElementDuration(seconds);
    if (normalized) return normalized;
  }
  return null;
}

/**
 * @param {number | null | undefined} totalSeconds
 * @returns {string | null} null when duration unknown
 */
export function formatAudioDuration(totalSeconds) {
  const normalized = normalizeElementDuration(totalSeconds);
  if (normalized == null) return null;
  const total = Math.floor(normalized);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${ss}`;
  }
  return `${m}:${ss}`;
}

/**
 * @param {number | null | undefined} currentSec
 * @param {number | null | undefined} totalSec
 * @param {'idle' | 'active'} mode
 */
export function formatVoiceTimeLabel(currentSec, totalSec, mode) {
  const placeholder = '--:--';
  const totalLabel = formatAudioDuration(totalSec);
  const hasTotal = totalLabel != null;
  if (mode === 'idle') {
    return hasTotal ? totalLabel : placeholder;
  }
  const currentLabel = formatAudioDuration(currentSec) ?? placeholder;
  if (!hasTotal) return currentLabel;
  return `${currentLabel} / ${totalLabel}`;
}