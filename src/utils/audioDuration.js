/**
 * @param {unknown} value seconds
 * @returns {value is number}
 */
export function isFiniteAudioDuration(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/**
 * Parse attachment / API hints (seconds or ms).
 * @param {Record<string, unknown> | null | undefined} att
 */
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
    return n > 86400 ? n / 1000 : n;
  }
  return null;
}

/**
 * @param {number | null | undefined} totalSeconds
 * @returns {string | null} null when duration unknown
 */
export function formatAudioDuration(totalSeconds) {
  if (!isFiniteAudioDuration(totalSeconds)) return null;
  const total = Math.floor(totalSeconds);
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
  const totalLabel = formatAudioDuration(totalSec);
  const placeholder = '--:--';
  if (mode === 'idle') {
    return totalLabel ?? placeholder;
  }
  const currentLabel = formatAudioDuration(currentSec) ?? placeholder;
  const endLabel = totalLabel ?? placeholder;
  return `${currentLabel} / ${endLabel}`;
}