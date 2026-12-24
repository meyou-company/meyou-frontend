import { describe, expect, it } from 'vitest';
import * as motion from './giftBoxMotion';

const { buildConfetti, buildShells, clockMotion, SHOW_MS, valueAt } = motion;

describe('giftBoxMotion', () => {
  it('reads a track between its points and holds its ends', () => {
    const track = [[100, 200, 400], [0, 1, 0]];
    expect([0, 100, 150, 300, 900].map((time) => valueAt(track, time))).toEqual([0, 0, 0.5, 0.5, 0]);
  });

  it('gives the transform a frame at every time of its tracks', () => {
    const { frames, duration } = clockMotion({ x: [[0, 2400], [0, 10]], scale: [[1200, 4800], [1, 2]] });
    expect(duration).toBe(SHOW_MS);
    expect(frames.map((frame) => frame.offset)).toEqual([0, 0.25, 0.5, 1]);
    expect(frames[1].transform).toBe('translateX(5px) scale(1)');
  });

  it.each([
    ['phone', { width: 360, height: 640, originY: 330 }],
    ['desktop', { width: 1920, height: 1080, originY: 480 }],
  ])('builds frames the browser accepts: %s', (_, size) => {
    const fixed = Object.values(motion).flatMap((value) => {
      if (value?.frames) return [value];
      if (Array.isArray(value)) return value.map((item) => item.motion);
      return typeof value === 'object' ? Object.values(value).filter((item) => item?.frames) : [];
    });
    const sky = [
      ...buildShells(size).flatMap(({ rocket, bloom, glow }) => [rocket, bloom, glow]),
      ...buildConfetti(size).map((item) => item.motion),
    ];
    expect(fixed.length).toBeGreaterThan(20);
    [...fixed, ...sky].forEach(({ frames }) => {
      const offsets = frames.map((frame) => frame.offset);
      expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
      expect(offsets[0]).toBe(0);
      expect(offsets.at(-1)).toBe(1);
      expect(JSON.stringify(frames)).not.toMatch(/NaN|null|undefined/);
    });
  });
});
