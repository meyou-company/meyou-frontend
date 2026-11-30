import { describe, expect, it } from 'vitest';
import {
  formatAudioDuration,
  formatVoiceTimeLabel,
  isFiniteAudioDuration,
  pickAttachmentDurationSeconds,
} from './audioDuration';

describe('audioDuration', () => {
  it('rejects non-finite durations', () => {
    expect(isFiniteAudioDuration(NaN)).toBe(false);
    expect(isFiniteAudioDuration(Infinity)).toBe(false);
    expect(formatAudioDuration(NaN)).toBeNull();
  });

  it('formats mm:ss and h:mm:ss', () => {
    expect(formatAudioDuration(28)).toBe('0:28');
    expect(formatAudioDuration(95)).toBe('1:35');
    expect(formatAudioDuration(765)).toBe('12:45');
    expect(formatAudioDuration(3665)).toBe('1:01:05');
  });

  it('picks duration hints from attachment metadata', () => {
    expect(pickAttachmentDurationSeconds({ duration: 12 })).toBe(12);
    expect(pickAttachmentDurationSeconds({ durationSec: 3.5 })).toBe(3.5);
    expect(pickAttachmentDurationSeconds({ metadata: { duration: 90000 } })).toBe(90);
  });

  it('formats idle and active labels', () => {
    expect(formatVoiceTimeLabel(0, 28, 'idle')).toBe('0:28');
    expect(formatVoiceTimeLabel(12, 28, 'active')).toBe('0:12 / 0:28');
    expect(formatVoiceTimeLabel(0, null, 'idle')).toBe('--:--');
  });
});