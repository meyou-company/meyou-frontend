import { describe, expect, it } from 'vitest';
import {
  computeVoicePlaybackProgress,
  formatAudioDuration,
  formatVoiceTimeLabel,
  isFiniteAudioDuration,
  isVoiceWaveBarPlayed,
  normalizeElementDuration,
  pickAttachmentDurationSeconds,
  resolveVoiceAttachmentDurationForApi,
} from './audioDuration';

describe('audioDuration', () => {
  it('rejects non-finite and zero element durations', () => {
    expect(isFiniteAudioDuration(NaN)).toBe(false);
    expect(isFiniteAudioDuration(Infinity)).toBe(false);
    expect(normalizeElementDuration(0)).toBeNull();
    expect(normalizeElementDuration(Infinity)).toBeNull();
    expect(formatAudioDuration(0)).toBeNull();
    expect(formatAudioDuration(NaN)).toBeNull();
  });

  it('formats mm:ss and h:mm:ss', () => {
    expect(formatAudioDuration(28)).toBe('0:28');
    expect(formatAudioDuration(95)).toBe('1:35');
    expect(formatAudioDuration(765)).toBe('12:45');
    expect(formatAudioDuration(3665)).toBe('1:01:05');
  });

  it('maps attachment duration for API payload', () => {
    expect(resolveVoiceAttachmentDurationForApi(8.2)).toBe(9);
    expect(resolveVoiceAttachmentDurationForApi(0)).toBeUndefined();
    expect(resolveVoiceAttachmentDurationForApi(NaN)).toBeUndefined();
    expect(resolveVoiceAttachmentDurationForApi(Infinity)).toBeUndefined();
  });

  it('reads legacy attachments with duration only', () => {
    expect(pickAttachmentDurationSeconds({ duration: 8 })).toBe(8);
    expect(pickAttachmentDurationSeconds({ duration: 0 })).toBeNull();
    expect(pickAttachmentDurationSeconds({ url: 'x' })).toBeNull();
  });

  it('picks duration hints from attachment metadata', () => {
    expect(pickAttachmentDurationSeconds({ duration: 12 })).toBe(12);
    expect(pickAttachmentDurationSeconds({ durationSec: 3.5 })).toBe(3.5);
    expect(pickAttachmentDurationSeconds({ metadata: { duration: 90000 } })).toBe(90);
    expect(pickAttachmentDurationSeconds({ duration: 0 })).toBeNull();
  });

  it('formats idle and active labels without invalid totals', () => {
    expect(formatVoiceTimeLabel(0, 28, 'idle')).toBe('0:28');
    expect(formatVoiceTimeLabel(12, 28, 'active')).toBe('0:12 / 0:28');
    expect(formatVoiceTimeLabel(0, null, 'idle')).toBe('--:--');
    expect(formatVoiceTimeLabel(4, 0, 'active')).toBe('0:04');
    expect(formatVoiceTimeLabel(4, null, 'active')).toBe('0:04');
  });

  it('maps progress to discrete waveform bars', () => {
    const total = 28;
    expect(isVoiceWaveBarPlayed(13, total, 0.5)).toBe(true);
    expect(isVoiceWaveBarPlayed(14, total, 0.5)).toBe(false);
    expect(computeVoicePlaybackProgress(4, 8)).toBe(0.5);
    expect(computeVoicePlaybackProgress(4, 0)).toBe(0);
  });
});