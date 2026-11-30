import { describe, expect, it } from 'vitest';
import { buildAttachmentFromFile } from './messageMediaUploadApi';

describe('buildAttachmentFromFile voice duration payload', () => {
  it('sends integer duration for API, not durationSec', () => {
    const file = new File(['x'], 'voice.webm', { type: 'audio/webm' });
    Object.defineProperty(file, 'voiceDurationSec', { value: 8.2, enumerable: true });

    const payload = buildAttachmentFromFile(file, 'https://cdn.example/voice.webm');

    expect(payload.duration).toBe(9);
    expect(payload).not.toHaveProperty('durationSec');
    expect(payload.mimeType).toBe('audio/webm');
  });

  it('omits duration when unknown', () => {
    const file = new File(['x'], 'voice.webm', { type: 'audio/webm' });
    const payload = buildAttachmentFromFile(file, 'https://cdn.example/voice.webm');
    expect(payload).not.toHaveProperty('duration');
    expect(payload).not.toHaveProperty('durationSec');
  });

  it('rejects invalid duration hints', () => {
    const file = new File(['x'], 'voice.webm', { type: 'audio/webm' });
    Object.defineProperty(file, 'voiceDurationSec', { value: NaN, enumerable: true });
    const payload = buildAttachmentFromFile(file, 'https://cdn.example/v.webm');
    expect(payload).not.toHaveProperty('duration');
  });

  it('uses minimum 1 second for very short clips', () => {
    const file = new File(['x'], 'voice.webm', { type: 'audio/webm' });
    Object.defineProperty(file, 'voiceDurationSec', { value: 0.04, enumerable: true });
    const payload = buildAttachmentFromFile(file, 'https://cdn.example/v.webm');
    expect(payload.duration).toBe(1);
  });
});