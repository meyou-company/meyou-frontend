import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearAudioDurationProbeCacheForTests,
  getCachedAudioProbeDuration,
  probeAudioElementDuration,
} from './audioElementDurationProbe';

function createFakeAudio(duration = 0) {
  const listeners = new Map();
  return {
    duration,
    _currentTime: 0,
    paused: true,
    readyState: 1,
    src: 'https://cdn.example/voice-a.webm',
    currentSrc: 'https://cdn.example/voice-a.webm',
    addEventListener(type, fn) {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type) ?? [];
      listeners.set(
        type,
        list.filter((item) => item !== fn),
      );
    },
    set currentTime(value) {
      this._currentTime = value;
      if (value > 1e5) {
        this.duration = 28;
      }
      const seeked = listeners.get('seeked') ?? [];
      seeked.forEach((fn) => fn());
    },
    get currentTime() {
      return this._currentTime ?? 0;
    },
  };
}

afterEach(() => {
  clearAudioDurationProbeCacheForTests();
  vi.useRealTimers();
});

describe('audioElementDurationProbe', () => {
  it('returns cached result without second seek for the same cacheKey', async () => {
    const audio = createFakeAudio(0);
    const key = audio.src;
    const first = probeAudioElementDuration(audio, { cacheKey: key, timeoutMs: 500 });
    await first;
    const seekSpy = vi.spyOn(audio, 'currentTime', 'set');

    const second = await probeAudioElementDuration(audio, { cacheKey: key });
    expect(second).toBe(28);
    expect(getCachedAudioProbeDuration(key)).toBe(28);
    expect(seekSpy).not.toHaveBeenCalled();
  });

  it('returns null when probe is aborted before metadata loads', async () => {
    const audio = createFakeAudio(0);
    audio.readyState = 0;
    const controller = new AbortController();
    const pending = probeAudioElementDuration(audio, {
      cacheKey: 'abort-key',
      signal: controller.signal,
      timeoutMs: 8000,
    });
    controller.abort();
    await expect(pending).resolves.toBeNull();
    expect(getCachedAudioProbeDuration('abort-key')).toBeNull();
  });

  it('does not rewind currentTime on finish when mayRestorePosition is false', async () => {
    const audio = createFakeAudio(0);
    audio._currentTime = 4;
    const restoreLog = [];
    Object.defineProperty(audio, 'currentTime', {
      configurable: true,
      get() {
        return audio._currentTime ?? 0;
      },
      set(value) {
        restoreLog.push(value);
        audio._currentTime = value;
        if (value > 1e5) audio.duration = 11;
        for (const fn of audio._seekHandlers ?? []) fn();
      },
    });
    audio.addEventListener('seeked', (fn) => {
      audio._seekHandlers = audio._seekHandlers ?? [];
      audio._seekHandlers.push(fn);
    });

    await probeAudioElementDuration(audio, {
      cacheKey: 'no-restore',
      mayRestorePosition: () => false,
      timeoutMs: 500,
    });

    expect(audio._currentTime).not.toBe(0);
    expect(restoreLog.every((v) => v === 4 || v > 1e5)).toBe(true);
  });

  it('skips immediate probe when duration metadata is already valid', async () => {
    const audio = createFakeAudio(15);
    const result = await probeAudioElementDuration(audio, { cacheKey: 'known-key' });
    expect(result).toBe(15);
  });
});