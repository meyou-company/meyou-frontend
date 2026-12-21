import { describe, expect, it } from "vitest";
import { LUNA_RUNNER_CELLS, createLunaRunner, lunaStillPose } from "./lunaRunner";

const TRACK = { max: 300, home: 0, size: 50 };
const FRAME = 1 / 60;

/** Deterministic pseudo-random numbers, so that a failure can be repeated. */
function seeded(seed) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return value / 2147483647;
  };
}
function play(runner, seconds, track = TRACK) {
  const poses = [];
  for (let t = 0; t < seconds; t += FRAME) poses.push(runner.step(FRAME, track));
  return poses;
}

describe("luna runner", () => {
  it("runs between both edges, turns around and never leaves the strip", () => {
    const runner = createLunaRunner({ random: seeded(7) });
    runner.setMode("think");
    const poses = play(runner, 40);
    const xs = poses.map((p) => p.x);
    expect(Math.min(...xs)).toBe(0);
    expect(Math.max(...xs)).toBe(300);
    const running = poses.filter((p, i) => i && p.x !== poses[i - 1].x && Math.abs(p.facing) === 1);
    expect(running.some((p) => p.facing === 1)).toBe(true);
    expect(running.some((p) => p.facing === -1)).toBe(true);
    expect(runner.resting).toBe(false);
  });

  it("holds its head, stops to hop, and changes pace and expression while waiting", () => {
    const runner = createLunaRunner({ random: seeded(3) });
    runner.setMode("think");
    const poses = play(runner, 40);
    expect(poses.slice(30).every((p) => p.hold === 1)).toBe(true);
    expect(Math.max(...poses.map((p) => p.lift))).toBeGreaterThan(0.2);
    expect(new Set(poses.map((p) => p.face))).toEqual(new Set(["think", "strain"]));
    const steps = new Set(
      poses.slice(1).map((p, i) => Math.round(Math.abs(p.x - poses[i].x) * 10)),
    );
    expect(steps.has(0)).toBe(true);
    expect(steps.size).toBeGreaterThanOrEqual(4);
  });

  it.each([
    ["joy", "joy", "happy"],
    ["sad", "sad", "sad"],
  ])("%s: stops running, reacts, returns to its place and rests", (mode, during, after) => {
    const runner = createLunaRunner({ random: seeded(5) });
    runner.setMode("think");
    const from = play(runner, 2.2).at(-1).x;
    expect(from).toBeGreaterThan(0);
    runner.setMode(mode);
    const reaction = play(runner, 1);
    expect(reaction.every((p) => p.x === from && p.face === during)).toBe(true);
    const end = play(runner, 12).at(-1);
    expect(end).toMatchObject({ x: 0, face: after, hold: 0, facing: 1 });
    expect(runner.resting).toBe(true);
  });

  it("walks home when the result is dismissed, and can start again at once", () => {
    const runner = createLunaRunner({ random: seeded(5) });
    runner.setMode("think");
    play(runner, 2);
    runner.setMode("idle");
    expect(play(runner, 8).at(-1)).toMatchObject({ x: 0, face: "happy" });
    expect(runner.resting).toBe(true);
    runner.setMode("think");
    expect(runner.resting).toBe(false);
  });

  it("rests on the right and looks inwards when its place is there (RTL)", () => {
    const rtl = { ...TRACK, home: 300 };
    const runner = createLunaRunner({ random: seeded(5) });
    expect(runner.step(0, rtl)).toMatchObject({ x: 300, facing: -1 });
    runner.setMode("think");
    play(runner, 3, rtl);
    runner.setMode("joy");
    expect(play(runner, 12, rtl).at(-1)).toMatchObject({ x: 300, facing: -1 });
    expect(runner.resting).toBe(true);
  });

  it("survives a hidden tab, a shrinking panel and a strip with no room", () => {
    const runner = createLunaRunner({ random: seeded(2) });
    runner.setMode("think");
    const before = play(runner, 2).at(-1).x;
    expect(Math.abs(runner.step(60, TRACK).x - before)).toBeLessThan(15);
    expect(runner.step(FRAME, { ...TRACK, max: 40 }).x).toBeLessThanOrEqual(40);
    expect(play(runner, 5, { ...TRACK, max: 0 }).every((p) => p.x === 0)).toBe(true);
  });

  it("only changes the expression when motion is off", () => {
    const track = { max: 300, home: 0 };
    expect(lunaStillPose("think", track)).toMatchObject({ x: 0, face: "think", lift: 0, hold: 1 });
    expect(lunaStillPose("sad", track)).toMatchObject({ face: "sad", facing: 1 });
    expect(lunaStillPose("idle", { max: 300, home: 300 })).toMatchObject({ face: "happy", facing: -1 });
  });

  it("has every expression for both characters", () => {
    for (const cells of Object.values(LUNA_RUNNER_CELLS)) {
      expect(cells).toEqual(expect.arrayContaining(["happy", "think", "strain", "joy", "sad"]));
    }
  });

  describe("the Robot", () => {
    const robot = (seed) => createLunaRunner({ random: seeded(seed), hover: true });

    it("moves without jumps, is never squashed and stays in the strip through all states", () => {
      const runner = robot(7);
      const poses = [];
      for (const [mode, seconds] of [["think", 12], ["joy", 6], ["think", 3], ["sad", 8], ["think", 2], ["idle", 6]]) {
        runner.setMode(mode);
        poses.push(...play(runner, seconds));
      }
      poses.slice(1).forEach((pose, i) => {
        const before = poses[i];
        expect(Math.abs(pose.x - before.x)).toBeLessThan(4);
        expect(Math.abs(pose.lift - before.lift)).toBeLessThan(0.03);
        expect(Math.abs(pose.tilt - before.tilt)).toBeLessThan(2);
        // The expression changes only behind closed eyes.
        if (pose.face !== before.face) expect(pose.lids).toBeGreaterThan(0.8);
      });
      expect(poses.every((p) => p.squash === 0 && p.stride === 0 && p.x >= 0 && p.x <= 300)).toBe(true);
      expect(poses.at(-1)).toMatchObject({ x: 0, lift: 0, tilt: 0, lids: expect.closeTo(0, 5), face: "happy" });
      expect(runner.resting).toBe(true);
    });

    it("looks thoughtful while it waits and happy while the answer is written", () => {
      const runner = robot(3);
      runner.setMode("think");
      expect(new Set(play(runner, 20).slice(30).map((p) => p.face))).toEqual(new Set(["think"]));
      runner.setWriting(true);
      expect(new Set(play(runner, 20).slice(30).map((p) => p.face))).toEqual(new Set(["happy"]));
    });

    it("rests on the right (RTL)", () => {
      const rtl = { ...TRACK, home: 300 };
      const runner = robot(5);
      expect(runner.step(0, rtl)).toMatchObject({ x: 300, facing: -1 });
      runner.setMode("think");
      play(runner, 3, rtl);
      runner.setMode("sad");
      expect(play(runner, 12, rtl).at(-1)).toMatchObject({ x: 300, facing: -1, face: "sad" });
      expect(runner.resting).toBe(true);
    });
  });
});
