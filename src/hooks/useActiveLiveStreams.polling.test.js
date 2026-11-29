import { describe, expect, it } from 'vitest';
import {
  LIVE_ACTIVE_FALLBACK_POLL_MS,
  LIVE_ACTIVE_STEADY_POLL_MS,
  resolveLiveActivePollIntervalMs,
} from './useActiveLiveStreams.js';

describe('useActiveLiveStreams polling policy', () => {
  it('uses a 60s safety poll when the socket is connected', () => {
    expect(LIVE_ACTIVE_STEADY_POLL_MS).toBe(60_000);
    expect(resolveLiveActivePollIntervalMs(true)).toBe(60_000);
  });

  it('uses a 5s fallback poll when the socket is disconnected', () => {
    expect(LIVE_ACTIVE_FALLBACK_POLL_MS).toBe(5_000);
    expect(resolveLiveActivePollIntervalMs(false)).toBe(5_000);
  });
});