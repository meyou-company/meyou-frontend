import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CITIES, LINKS } from './earthMap';
import { markIntroSeen, shouldPlayIntro } from './introSupport';
import { INTRO_TIMES, stageAt } from './introTimeline';

const media = (reduced) =>
  vi.stubGlobal('matchMedia', () => ({ matches: reduced, addEventListener() {}, removeEventListener() {} }));

describe('intro', () => {
  beforeEach(() => {
    sessionStorage.clear();
    media(false);
    // Neither jsdom nor a small CI machine passes for a device with graphics.
    vi.spyOn(navigator, 'hardwareConcurrency', 'get').mockReturnValue(8);
    vi.stubGlobal('WebGLRenderingContext', class {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('takes 6 to 10 seconds and passes every stage in order', () => {
    expect(INTRO_TIMES.end).toBeGreaterThanOrEqual(6);
    expect(INTRO_TIMES.end).toBeLessThanOrEqual(10);
    const seen = [];
    for (let time = 0; time <= INTRO_TIMES.end + 0.1; time += 0.05) {
      const stage = stageAt(time);
      if (seen.at(-1) !== stage) seen.push(stage);
    }
    expect(seen).toEqual(['scene', 'logo', 'name', 'slogan', 'ready']);
  });

  it('plays once per visit', () => {
    expect(shouldPlayIntro()).toBe(true);
    markIntroSeen();
    expect(shouldPlayIntro()).toBe(false);
  });

  it('does not play with reduced motion', () => {
    media(true);
    expect(shouldPlayIntro()).toBe(false);
  });

  it('links only cities that exist', () => {
    for (const [a, b] of LINKS) {
      expect(CITIES[a]).toBeDefined();
      expect(CITIES[b]).toBeDefined();
    }
  });
});
