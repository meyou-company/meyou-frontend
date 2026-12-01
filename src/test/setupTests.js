/**
 * Shared Vitest setup (vitest.config.js → test.setupFiles).
 *
 * - Testing Library registers its auto-cleanup only when Vitest runs with `globals`;
 *   this project does not, so components stayed mounted after a test unless the file
 *   called cleanup() itself (their effects, debounce timers and listeners then fired
 *   after jsdom teardown). cleanup() is idempotent, explicit calls in tests still work.
 * - A test that switched to fake timers and failed before restoring them must not
 *   leave fake timers to the next test.
 * - App modules keep long-lived BroadcastChannels (cross-tab music/Luna sync) open for
 *   the page lifetime. A test file is not a page: close them when the file finishes so
 *   no MessagePort outlives the test environment. Behaviour inside tests is unchanged.
 */
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, vi } from 'vitest';

const NativeBroadcastChannel = globalThis.BroadcastChannel;
const openChannels = new Set();

if (typeof NativeBroadcastChannel === 'function') {
  globalThis.BroadcastChannel = class TrackedBroadcastChannel extends NativeBroadcastChannel {
    constructor(...args) {
      super(...args);
      openChannels.add(this);
    }

    close() {
      openChannels.delete(this);
      super.close();
    }
  };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

afterAll(() => {
  for (const channel of openChannels) channel.close();
  openChannels.clear();
});
