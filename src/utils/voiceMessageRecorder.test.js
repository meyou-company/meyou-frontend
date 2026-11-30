import { describe, expect, it } from 'vitest';
import {
  isVoiceBlobUsable,
  voiceFileExtensionForMime,
} from './voiceMessageRecorder';

describe('voiceMessageRecorder', () => {
  it('rejects empty blobs', () => {
    expect(isVoiceBlobUsable(new Blob([], { type: 'audio/webm' }))).toBe(false);
  });

  it('accepts non-trivial audio blobs', () => {
    const blob = new Blob([new Uint8Array(200)], { type: 'audio/webm' });
    expect(isVoiceBlobUsable(blob)).toBe(true);
  });

  it('maps mime types to file extensions', () => {
    expect(voiceFileExtensionForMime('audio/mp4')).toBe('m4a');
    expect(voiceFileExtensionForMime('audio/webm')).toBe('webm');
  });
});