/**
 * Movement of the Luna character in the strip above the composer: pure math, no DOM and no timers.
 * `createLunaRunner().step(dt, track)` returns the pose to draw; the component owns the animation frame.
 *
 * Modes follow the real request only: "think" while it is in flight, "joy" / "sad" for its result, "idle" otherwise.
 * After joy and sadness the character walks to its place by itself.
 */
export const LUNA_RUNNER_MODES = ["idle", "think", "joy", "sad"];

/** Cells of runner-sprite.webp, in the order of scripts/generate-luna-sprites.mjs. */
export const LUNA_RUNNER_CELLS = {
  MOON: ["happy", "think", "strain", "joy", "sad", "armL", "armR", "footL", "footR"],
  /** The expressions of the Robot are only light: they lie on the empty screen of "body". */
  ROBOT: ["happy", "think", "strain", "joy", "sad", "body", "disc", "glow"],
};

/** A background tab or a slow frame must not throw the character across the strip. */
const MAX_STEP_S = 0.05;
const TURN_S = 0.18;
const HOP_S = 0.42;
const JOY_S = 1.5;
const SAD_S = 1.1;
/** Share of the strip per second; the pace changes between runs. */
const PACES = [0.2, 0.32, 0.46];

/** The Robot floats: every change of its position and lean takes about this long. */
const HOVER_S = 0.11;
/** Eyes close, the expression changes behind the lids, eyes open. */
const BLINK_S = 0.2;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const approach = (value, target, step) =>
  value < target ? Math.min(target, value + step) : Math.max(target, value - step);

function restPose(mode) {
  return {
    face: mode === "idle" ? "happy" : mode,
    lift: 0,
    tilt: 0,
    squash: 0,
    hold: mode === "think" ? 1 : 0,
    wave: 0,
    stride: 0,
    lids: 0,
  };
}

/** Still picture for reduced motion and for the switched-off animation: only the expression changes. */
export function lunaStillPose(mode, { home, max }) {
  return { ...restPose(mode), x: home, facing: home > max / 2 ? -1 : 1 };
}

/** `hover`: the Robot. It glides and leans instead of running and hopping, is never squashed and has no feet. */
export function createLunaRunner({ random = Math.random, hover = false } = {}) {
  let mode = "idle";
  /** run | stop | hop (think), act | walk | rest (the others) */
  let phase = "rest";
  let phaseLeft = 0;
  let phaseLength = 0;
  let hopsLeft = 0;
  let pace = PACES[1];
  let face = "happy";
  let x = null;
  let direction = 1;
  let facing = 1;
  let hold = 0;
  let cycle = 0;
  /** What is on the screen now (hover only). */
  const shown = { x: 0, lift: 0, tilt: 0, face: "happy", blink: 1 };
  let writing = false;

  const between = (min, max) => min + (max - min) * random();
  const enter = (next, seconds) => {
    phase = next;
    phaseLeft = seconds;
    phaseLength = seconds;
  };
  const startRun = () => {
    const other = PACES.filter((value) => value !== pace);
    pace = other[Math.floor(random() * other.length) % other.length];
    face = hover && writing ? "happy" : pace === PACES[2] && !hover ? "strain" : "think";
    enter("run", between(1.4, 3));
  };

  const drifting = () =>
    hover && (Math.abs(shown.x - x) > 0.3 || shown.lift > 0.004 || Math.abs(shown.tilt) > 0.15);

  /** Smooth path to the pose, without a jump between two phases or at the edges of the strip. */
  function glide(pose, dt, limit) {
    const target = { x, lift: 0, tilt: 0 };
    const progress = phaseLength > 0 ? clamp(1 - phaseLeft / phaseLength, 0, 1) : 0;
    const swell = Math.sin(progress * Math.PI) ** 2;
    if (phase === "run") {
      cycle += dt * 3.2;
      target.lift = 0.05 + Math.sin(cycle) * 0.02;
      target.tilt = (3 + pace * 12) * facing;
    } else if (phase === "walk" && Math.abs(x - shown.x) > 0.5) {
      target.tilt = clamp((x - shown.x) / 3, -1, 1) * (mode === "sad" ? 3 : 6);
      target.lift = mode === "sad" ? 0 : 0.03;
    } else if (phase === "stop") {
      target.lift = 0.04;
      target.tilt = Math.sin(progress * Math.PI * 2) * 6;
    } else if (phase === "hop") {
      target.lift = 0.04 + swell * 0.14;
    } else if (phase === "act" && mode === "joy") {
      target.lift = Math.sin(progress * Math.PI * 2) ** 2 * 0.17;
      target.tilt = Math.sin(progress * Math.PI * 4) * 9 * (1 - progress);
    } else if (phase === "act") {
      target.tilt = Math.sin(progress * Math.PI * 2) * 4;
    }
    const share = 1 - Math.exp(-dt / HOVER_S);
    for (const key of ["x", "lift", "tilt"]) shown[key] += (target[key] - shown[key]) * share;
    shown.x = clamp(shown.x, 0, limit);

    shown.blink = Math.min(1, shown.blink + dt / BLINK_S);
    if (shown.face !== face) {
      if (shown.blink === 1) shown.blink = 0;
      if (shown.blink >= 0.45) shown.face = face;
    }
    if (phase === "rest") Object.assign(shown, { x, lift: 0, tilt: 0 });
    return {
      ...pose,
      x: shown.x,
      lift: shown.lift,
      tilt: shown.tilt,
      face: shown.face,
      lids: Math.sin(shown.blink * Math.PI),
    };
  }

  function think(dt, max, speedUnit) {
    if (phase === "run") {
      x += direction * pace * speedUnit * dt;
      if (x <= 0 || x >= max) {
        x = clamp(x, 0, max);
        direction = x <= 0 ? 1 : -1;
      }
      if (phaseLeft <= 0) {
        face = hover ? (writing ? "happy" : "think") : "strain";
        enter("stop", between(0.5, 0.9));
      }
    } else if (phaseLeft <= 0) {
      if (phase === "stop") {
        hopsLeft = random() < 0.5 ? 1 : 2;
        face = hover && writing ? "happy" : "think";
        enter("hop", hover ? HOP_S * 2 : HOP_S);
      } else {
        hopsLeft -= 1;
        if (hopsLeft > 0 && !hover) enter("hop", HOP_S);
        else startRun();
      }
    }
  }

  function settle(dt, home, inward, speedUnit) {
    if (phase === "act" && phaseLeft <= 0) enter("walk", 0);
    if (phase !== "walk") return;
    if (Math.abs(home - x) < 0.5) {
      x = home;
      direction = inward;
      if (facing === inward && hold === 0 && !drifting()) {
        if (mode === "joy") face = "happy";
        enter("rest", 0);
      }
      return;
    }
    direction = home > x ? 1 : -1;
    x = approach(x, home, (mode === "sad" ? 0.22 : 0.5) * speedUnit * dt);
  }

  return {
    get mode() {
      return mode;
    },
    /** Nothing moves any more: the component stops asking for frames. */
    get resting() {
      return phase === "rest" && (!hover || (shown.blink === 1 && shown.face === face));
    },
    /** The words of the answer are coming: the Robot looks happy instead of thoughtful. */
    setWriting(next) {
      if (writing === next) return;
      writing = next;
      if (hover && mode === "think") face = next ? "happy" : "think";
    },
    setMode(next) {
      if (next === mode || !LUNA_RUNNER_MODES.includes(next)) return;
      const wasSettling = mode !== "think" && phase !== "rest";
      mode = next;
      if (next === "think") {
        startRun();
      } else if (next === "idle") {
        // The result was dismissed (a new chat, a closed error): just walk home.
        face = "happy";
        if (!wasSettling || phase === "act") enter("walk", 0);
      } else {
        face = next;
        enter("act", next === "joy" ? JOY_S : SAD_S);
      }
    },
    /** The strip changed its width while the character was standing: keep it on its place without a walk. */
    place(home) {
      if (phase !== "rest") return;
      x = home;
      shown.x = home;
    },
    /**
     * @param {number} seconds since the previous frame
     * @param {{max: number, home: number, size: number}} track free travel, own place, character size (px)
     */
    step(seconds, { max, home, size }) {
      const dt = clamp(seconds, 0, MAX_STEP_S);
      const limit = Math.max(0, max);
      // The place may be on either side (RTL): there the character looks into the strip.
      const inward = home > limit / 2 ? -1 : 1;
      if (x === null) {
        direction = inward;
        facing = inward;
        shown.x = clamp(home, 0, limit);
        shown.face = face;
      }
      x = clamp(x ?? home, 0, limit);
      phaseLeft -= dt;
      // Wide panels must not make the character a rocket, narrow ones must not stop it.
      const speedUnit = clamp(limit, size * 3, size * 8);

      if (mode === "think") think(dt, limit, speedUnit);
      else settle(dt, clamp(home, 0, limit), inward, speedUnit);

      const moving = phase === "run" || phase === "walk";
      const pose = { ...restPose("idle"), face };
      const progress = phaseLength > 0 ? clamp(1 - phaseLeft / phaseLength, 0, 1) : 0;
      facing = approach(facing, direction, (2 * dt) / TURN_S);
      hold = approach(hold, mode === "think" ? 1 : 0, dt / 0.2);
      if (hover) return glide({ ...pose, hold, facing }, dt, limit);

      if (moving) {
        cycle += dt * (mode === "think" ? 9 + pace * 22 : mode === "sad" ? 7 : 13);
        pose.stride = Math.sin(cycle);
        pose.lift = Math.abs(Math.sin(cycle)) * (mode === "sad" ? 0.02 : 0.07);
        pose.tilt = mode === "think" ? 5 + pace * 14 : mode === "sad" ? 4 : 6;
      } else if (phase === "stop") {
        pose.tilt = Math.sin(progress * Math.PI * 4) * 9;
      } else if (phase === "hop") {
        pose.lift = Math.sin(progress * Math.PI) * 0.26;
        pose.squash = progress < 0.12 || progress > 0.88 ? 0.1 : -0.04;
      } else if (phase === "act" && mode === "joy") {
        // Two quick hops, then a wave.
        const hop = progress < 0.5 ? Math.abs(Math.sin(progress * Math.PI * 4)) : 0;
        pose.lift = hop * 0.24;
        pose.wave = Math.sin(progress * Math.PI * 8) * (progress > 0.35 ? 1 : 0.4);
        pose.tilt = Math.sin(progress * Math.PI * 4) * 5;
      } else if (phase === "act" && mode === "sad") {
        pose.squash = Math.min(1, progress * 4) * 0.06;
        pose.tilt = Math.sin(progress * Math.PI * 3) * 6;
      }
      pose.hold = hold;
      pose.x = x;
      pose.facing = facing;
      return pose;
    },
  };
}
