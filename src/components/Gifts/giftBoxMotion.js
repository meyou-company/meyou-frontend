/**
 * Motion of the opened gift box. The reference is the mobile app (`meyou-mobile`, `GiftBox.tsx` and
 * `GiftFireworks.tsx`): the numbers are the same, change them there first.
 * Times are milliseconds from the tap; the box pops open at `POP_MS`.
 */
export const POP_MS = 520;
export const SHOW_MS = 4800;
const FLIGHT_MS = 420;
const BLOOM_MS = 900;
const FADE_MS = 1350;
const BURST_MS = 1500;

// Exact Bézier forms of the React Native `Easing.out(Easing.quad)` and `Easing.out(Easing.cubic)`.
const OUT_QUAD = 'cubic-bezier(0.3333, 0.6667, 0.6667, 1)';
const OUT_CUBIC = 'cubic-bezier(0.3333, 1, 0.6667, 1)';

const COLORS = {
  confetti: [
    '#ff4fb1', '#ffd166', '#7ae0ff', '#ff8ad4', '#fff4c2', '#c084fc',
    '#fb7185', '#fbbf24', '#fda4af', '#a5b4fc', '#f9a8d4', '#fde68a',
  ],
  /** Main and second colour of a salvo. */
  fireworks: [
    ['#ffd166', '#ff4fb1'],
    ['#7ae0ff', '#a5b4fc'],
    ['#ff4fb1', '#ffd9a8'],
    ['#c084fc', '#7ae0ff'],
    ['#fbbf24', '#fb7185'],
  ],
};

/** Value of a piecewise linear track at `time`; flat before the first and after the last point. */
export function valueAt([times, values], time) {
  if (time <= times[0]) return values[0];
  for (let i = 1; i < times.length; i += 1) {
    if (time <= times[i]) {
      const part = (time - times[i - 1]) / (times[i] - times[i - 1]);
      return values[i - 1] + (values[i] - values[i - 1]) * part;
    }
  }
  return values[values.length - 1];
}

const round = (n) => Number(n.toFixed(4));
const TRANSFORMS = {
  x: (v) => `translateX(${v}px)`,
  y: (v) => `translateY(${v}px)`,
  rotate: (v) => `rotate(${v}deg)`,
  scale: (v) => `scale(${v})`,
  scaleX: (v) => `scaleX(${v})`,
  scaleY: (v) => `scaleY(${v})`,
};

/**
 * One animation over the whole show from tracks with their own times. The transform gets a frame at every time of any
 * of its tracks, so the linear steps between the frames give exactly the tracks.
 */
export function clockMotion({ opacity, ...moves }) {
  const names = Object.keys(TRANSFORMS).filter((name) => moves[name]);
  const list = [];
  const add = (tracks, frameAt) => {
    const times = new Set([0, SHOW_MS, ...tracks.flatMap(([points]) => points)]);
    times.forEach((time) => list.push({ offset: time / SHOW_MS, ...frameAt(time) }));
  };
  if (opacity) add([opacity], (time) => ({ opacity: round(valueAt(opacity, time)) }));
  if (names.length) {
    add(names.map((name) => moves[name]), (time) => ({
      transform: names.map((name) => TRANSFORMS[name](round(valueAt(moves[name], time)))).join(' '),
    }));
  }
  return { frames: list.sort((a, b) => a.offset - b.offset), duration: SHOW_MS };
}

/* ---------- The box ---------- */

const SWAP = { duration: 70, delay: POP_MS - 50 };

/** The box trembles harder and harder, is squeezed and stretches at the pop. */
export const SHAKE = clockMotion({
  rotate: [
    [0, 60, 130, 200, 270, 335, 395, 450, POP_MS],
    [0, -1.5, 2, -2.8, 3.4, -4, 4, -2.5, 0],
  ],
  scaleX: [[300, 470, 560, 700, 840], [1, 1.07, 0.95, 1.02, 1]],
  scaleY: [[300, 470, 560, 700, 840], [1, 0.9, 1.09, 0.98, 1]],
});

export const CLOSED_OUT = {
  ...SWAP,
  frames: [
    { offset: 0, opacity: 1 },
    { offset: 0.4, opacity: 1 },
    { offset: 0.8, opacity: 0 },
    { offset: 1, opacity: 0 },
  ],
};

export const BASE_IN = {
  ...SWAP,
  frames: [
    { offset: 0, opacity: 0 },
    { offset: 0.4, opacity: 1 },
    { offset: 1, opacity: 1 },
  ],
};

/**
 * Percents of the lid itself. It shows together with the open box, just before the pop, and flies off for good, so
 * that nothing covers the gift.
 */
const flown = (part) => (50 + 1000 * part) / 1050;
export const LID_FLY = {
  duration: 1050,
  delay: POP_MS - 50,
  frames: [
    { offset: 0, opacity: 0, transform: 'translate(1%, 6%) rotate(0deg) scale(1)' },
    { offset: 28 / 1050, opacity: 1 },
    { offset: flown(0), transform: 'translate(1%, 6%) rotate(0deg) scale(1)' },
    { offset: flown(0.16), transform: 'translate(12%, -115%) rotate(-50deg) scale(1.1)' },
    { offset: flown(0.4), transform: 'translate(42%, -210%) rotate(-150deg) scale(1)' },
    { offset: flown(0.55), opacity: 1 },
    { offset: flown(0.65), transform: 'translate(78%, -260%) rotate(-260deg) scale(0.8)' },
    { offset: flown(0.95), opacity: 0 },
    { offset: 1, opacity: 0, transform: 'translate(125%, -290%) rotate(-400deg) scale(0.55)' },
  ],
};

export const GLOW = {
  duration: 700,
  delay: POP_MS - 120,
  easing: OUT_QUAD,
  frames: [
    { offset: 0, opacity: 0, transform: 'scale(0.55)' },
    { offset: 0.36, opacity: 1, transform: 'scale(1.2)' },
    { offset: 1, opacity: 0.5, transform: 'scale(1)' },
  ],
};

const rise = (from, top, rest) => ({
  duration: 900,
  delay: POP_MS + 130,
  easing: OUT_CUBIC,
  frames: [
    { offset: 0, opacity: 0, transform: from },
    { offset: 0.4, opacity: 1 },
    { offset: 0.58, transform: top },
    { offset: 1, opacity: 1, transform: rest },
  ],
});

export const GIFT_RISE = {
  default: rise(
    'translateY(32px) scale(0.3)',
    'translateY(-78%) scale(1.36)',
    'translateY(-52%) scale(1.22)',
  ),
  smile: rise(
    'translateY(80px) scale(0.3)',
    'translateY(-40px) scale(1.36)',
    'translateY(0px) scale(1)',
  ),
};

/** Behind the gift; the slow turn is in the styles. */
export const RAYS_IN = clockMotion({
  opacity: [[POP_MS + 150, POP_MS + 600], [0, 1]],
  scale: [[POP_MS + 150, POP_MS + 500, POP_MS + 800], [0.2, 1.08, 1]],
});

/** The flash at the pop also hides the change of the closed box for the open one. */
export const FLASH = clockMotion({
  opacity: [[POP_MS - 90, POP_MS - 10, POP_MS + 60, POP_MS + 420], [0, 1, 1, 0]],
  scale: [[POP_MS - 90, POP_MS + 60, POP_MS + 420], [0.35, 1, 1.5]],
});

/** x, y, delay (s), size. */
const SPARKS = [
  [-22, -78, 0.22, 7], [28, -92, 0.28, 5], [-56, -44, 0.34, 6], [62, -38, 0.3, 8], [-6, -118, 0.4, 4],
  [16, -62, 0.24, 6], [-40, -96, 0.46, 5], [48, -108, 0.36, 7], [8, -136, 0.42, 4], [-72, -70, 0.5, 5],
];
const HEARTS = [
  [-36, -102, 0.26, 14], [42, -86, 0.34, 11], [-8, -128, 0.4, 13], [20, -70, 0.3, 10],
  [-58, -58, 0.48, 12], [64, -118, 0.38, 9], [6, -148, 0.44, 11], [-78, -88, 0.52, 8],
];

function burst([x, y, seconds, size]) {
  const start = POP_MS - 180 + seconds * 1000;
  const end = Math.min(POP_MS - 180 + BURST_MS, start + 960);
  const part = (k) => start + (end - start) * k;
  return {
    size,
    motion: clockMotion({
      opacity: [[start, part(0.18), part(0.62), end], [0, 1, 0.9, 0]],
      x: [[start, end], [0, x * 1.7]],
      y: [[start, end], [0, y * 1.5]],
      scale: [[start, end], [0.4, 1.1]],
    }),
  };
}
export const BURST_SPARKS = SPARKS.map(burst);
export const BURST_HEARTS = HEARTS.map(burst);

/* ---------- The fireworks ---------- */

export const NIGHT = clockMotion({
  opacity: [[0, POP_MS, SHOW_MS - 500, SHOW_MS], [0, 1, 1, 0.65]],
});

/** x, y (parts of the window), radius (part of its width, up to 430), burst time, colours. */
const SHELLS = [
  [0.5, 0.15, 0.46, 1000, 0],
  [0.16, 0.27, 0.33, 1300, 1],
  [0.85, 0.24, 0.36, 1560, 2],
  [0.14, 0.62, 0.3, 1900, 3],
  [0.87, 0.58, 0.32, 2180, 4],
  [0.27, 0.12, 0.34, 2560, 2],
  [0.66, 0.14, 0.5, 3000, 0],
];
const FLIGHT = [0, 0.3, 0.6, 1];
const GROW = [0, 0.1, 0.22, 0.4, 0.65, 1];

/** Seven salvos for a window; the rockets start from the mouth of the box (`originY`). */
export function buildShells({ width, height, originY }) {
  return SHELLS.map(([px, py, pr, at, color]) => {
    const x = px * width;
    const y = py * height;
    const r = pr * Math.min(width, 430);
    const startX = width / 2;
    const up = at - FLIGHT_MS;
    const flightTimes = FLIGHT.map((k) => up + FLIGHT_MS * k);
    const path = FLIGHT.map((k) => 1 - (1 - k) ** 1.8);
    const lean = (Math.atan2(x - startX, originY - y) * 180) / Math.PI;
    const [main, second] = COLORS.fireworks[color];
    return {
      x,
      y,
      r,
      main,
      second,
      rocket: clockMotion({
        opacity: [[up - 1, up, at - 60, at], [0, 1, 1, 0]],
        x: [flightTimes, path.map((k) => startX - 2 + (x - startX) * k)],
        y: [flightTimes, path.map((k) => originY + (y - originY) * k)],
        rotate: [[0], [lean]],
      }),
      bloom: clockMotion({
        opacity: [[at - 1, at, at + 560, at + 760, at + 900, at + FADE_MS], [0, 1, 1, 0.6, 0.85, 0]],
        y: [[at, at + 350, at + FADE_MS], [0, 0, r * 0.3]],
        scale: [GROW.map((k) => at + BLOOM_MS * k), GROW.map((k) => 0.05 + 0.95 * (1 - (1 - k) ** 3))],
      }),
      glow: clockMotion({
        opacity: [[at - 30, at + 20, at + 320], [0, 0.95, 0]],
        scale: [[at - 30, at + 320], [0.3, 1.15]],
      }),
    };
  });
}

/** [0, 1) without Math.random: the same picture every time. */
const noise = (n) => Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1;

const CONFETTI = Array.from({ length: 34 }, (_, i) => ({
  side: (i / 33 - 0.5) * 1.5 + (noise(i + 1) - 0.5) * 0.3,
  up: 0.24 + noise(i + 40) * 0.26,
  at: POP_MS + noise(i + 80) * 160,
  life: 2500 + noise(i + 120) * 1300,
  turn: (noise(i + 160) - 0.5) * 1440,
  sway: (noise(i + 200) - 0.5) * 46,
  w: 6 + Math.round(noise(i + 240) * 5),
  h: 10 + Math.round(noise(i + 280) * 8),
  color: COLORS.confetti[i % COLORS.confetti.length],
}));
const STEPS = [0, 0.08, 0.18, 0.3, 0.45, 0.62, 0.8, 1];

/** Up fast from the box, then a slow fall below the edge of the window. */
export function buildConfetti({ width, height, originY }) {
  const fall = height - originY + 60;
  return CONFETTI.map((p) => {
    const times = STEPS.map((k) => p.at + p.life * k);
    const top = p.up * height;
    return {
      w: p.w,
      h: p.h,
      color: p.color,
      motion: clockMotion({
        opacity: [[p.at - 1, p.at, p.at + p.life * 0.85, p.at + p.life], [0, 1, 1, 0]],
        x: [
          times,
          STEPS.map((k, n) => p.side * width * 0.62 * (1 - (1 - k) ** 2.4) + (n % 2 ? p.sway : -p.sway) * k),
        ],
        y: [
          times,
          STEPS.map((k) =>
            k < 0.3 ? -top * (1 - (1 - k / 0.3) ** 2) : -top + (top + fall) * ((k - 0.3) / 0.7) ** 1.5,
          ),
        ],
        rotate: [[p.at, p.at + p.life], [0, p.turn]],
        scaleX: [times, STEPS.map((_, n) => (n % 2 ? 0.25 : 1))],
      }),
    };
  });
}

/** Strokes from `from` to `to` (parts of the radius 100) around the centre of a 200 × 200 drawing. */
function strokes(count, from, to, shift = 0) {
  let d = '';
  for (let i = 0; i < count; i += 1) {
    const angle = ((i + shift) / count) * Math.PI * 2;
    const reach = 1 - (i % 3) * 0.07;
    const point = (k) =>
      `${(100 + Math.cos(angle) * k * reach).toFixed(1)} ${(100 + Math.sin(angle) * k * reach).toFixed(1)}`;
    d += `M${point(from)}L${point(to)}`;
  }
  return d;
}
export const SHELL_PATHS = {
  tails: strokes(20, 46, 90),
  heads: strokes(20, 88, 95),
  inner: strokes(14, 34, 56, 0.5),
  innerHeads: strokes(14, 55, 58, 0.5),
};

export const RAYS_PATH = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2;
  const point = (a) => `${(100 + Math.cos(a) * 100).toFixed(1)} ${(100 + Math.sin(a) * 100).toFixed(1)}`;
  return `M100 100L${point(angle - 0.11)}L${point(angle + 0.11)}Z`;
}).join('');
