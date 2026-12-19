/**
 * Builds public/luna/{moon,robot}/runner-sprite.webp from the original avatar.png of each character.
 * Nothing is redrawn except the facial expression: the Moon is cut into body, arms and feet, the Robot into
 * body and hover disc, and the pixels hidden behind a cut part are filled from their surroundings.
 *
 * Every cell holds the full 512x512 picture scaled to CELL, so all parts share one coordinate system.
 * Cell order must match LUNA_RUNNER_CELLS in src/utils/lunaRunner.js.
 *
 * Run: node scripts/generate-luna-sprites.mjs
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SIZE = 512;
const CELL = 176;

const svg = (body, defs = "") =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}"><defs>${defs}</defs>${body}</svg>`,
  );

/** Smooth closed curve through the points (Catmull-Rom). */
function blob(points) {
  const at = (i) => points[(i + points.length) % points.length];
  let d = `M${at(0)}`;
  points.forEach((p, i) => {
    const [a, b, c] = [at(i - 1), at(i + 1), at(i + 2)];
    d += `C${p[0] + (b[0] - a[0]) / 6} ${p[1] + (b[1] - a[1]) / 6} ${b[0] - (c[0] - p[0]) / 6} ${
      b[1] - (c[1] - p[1]) / 6
    } ${b}`;
  });
  return `<path d="${d}Z" fill="#fff"/>`;
}
const ellipse = (cx, cy, rx, ry) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#fff"/>`;

const rawOf = (input) => sharp(input).ensureAlpha().raw().toBuffer();
const fromRaw = (data) =>
  sharp(Buffer.from(data), { raw: { width: SIZE, height: SIZE, channels: 4 } }).png().toBuffer();
/** Coverage 0..255 of a mask drawn in white. */
async function maskOf(shapes) {
  const raw = await rawOf(svg(shapes));
  return Uint8Array.from({ length: SIZE * SIZE }, (_, i) => raw[i * 4 + 3]);
}

function cut(source, mask, keepInside) {
  const out = Buffer.from(source);
  for (let i = 0; i < mask.length; i += 1) {
    out[i * 4 + 3] = (out[i * 4 + 3] * (keepInside ? mask[i] : 255 - mask[i])) / 255;
  }
  return out;
}

/** Fills the pixels of `hole` with a smooth blend of the opaque pixels around it. */
function inpaint(source, hole) {
  const out = Buffer.from(source);
  const todo = [];
  const known = new Uint8Array(SIZE * SIZE);
  for (let i = 0; i < hole.length; i += 1) {
    if (hole[i]) todo.push(i);
    else if (source[i * 4 + 3] > 250) known[i] = 1;
  }
  const value = new Float32Array(SIZE * SIZE * 3);
  for (let i = 0; i < known.length; i += 1) {
    if (known[i]) for (let c = 0; c < 3; c += 1) value[i * 3 + c] = source[i * 4 + c];
  }
  const filled = Uint8Array.from(known);
  for (let pass = 0; pass < 1200; pass += 1) {
    if (pass % 2) todo.reverse();
    for (const i of todo) {
      let n = 0;
      const sum = [0, 0, 0];
      for (const j of [i - 1, i + 1, i - SIZE, i + SIZE]) {
        if (!filled[j]) continue;
        n += 1;
        for (let c = 0; c < 3; c += 1) sum[c] += value[j * 3 + c];
      }
      if (!n) continue;
      for (let c = 0; c < 3; c += 1) value[i * 3 + c] = sum[c] / n;
      filled[i] = 1;
    }
  }
  for (const i of todo) {
    for (let c = 0; c < 3; c += 1) out[i * 4 + c] = value[i * 3 + c];
    out[i * 4 + 3] = 255;
  }
  return out;
}

const layer = (base, ...overlays) =>
  sharp(base).composite(overlays.map((input) => ({ input }))).png().toBuffer();

async function writeSheet(name, cells) {
  const scaled = await Promise.all(cells.map((cell) => sharp(cell).resize(CELL, CELL).png().toBuffer()));
  const file = path.join(ROOT, "public/luna", name, "runner-sprite.webp");
  const info = await sharp({
    create: { width: CELL * cells.length, height: CELL, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite(scaled.map((input, i) => ({ input, left: i * CELL, top: 0 })))
    .webp({ quality: 86, alphaQuality: 90, effort: 6 })
    .toFile(file);
  console.log(`${path.relative(ROOT, file)}: ${cells.length} cells, ${info.size} bytes`);
}

async function moon() {
  const source = await rawOf(path.join(ROOT, "public/luna/moon/avatar.png"));
  const limbs = {
    armL: blob([[60, 232], [14, 262], [14, 296], [44, 326], [82, 344], [108, 351], [114, 338], [110, 306], [102, 276], [89, 248]]),
    armR: blob([[462, 206], [490, 222], [498, 246], [490, 276], [464, 306], [434, 326], [404, 333], [411, 316], [418, 294], [421, 262], [426, 236], [440, 215]]),
    footL: blob([[150, 361], [180, 369], [200, 393], [212, 425], [207, 450], [186, 464], [156, 464], [126, 444], [106, 414], [108, 388], [124, 368]]),
    footR: blob([[362, 357], [387, 364], [401, 385], [399, 408], [382, 440], [352, 460], [325, 465], [302, 454], [288, 430], [291, 413], [304, 393], [324, 371], [344, 360]]),
  };
  const parts = {};
  for (const [key, shape] of Object.entries(limbs)) {
    parts[key] = await fromRaw(cut(source, await maskOf(shape), true));
  }

  // Body without limbs: the round shape is completed where the limbs covered it.
  const hidden = await maskOf(`<g stroke="#fff" stroke-width="7">${Object.values(limbs).join("")}</g>`);
  const round = await maskOf(ellipse(251, 237, 189, 187));
  const lower = (i) => i >= 300 * SIZE;
  const hole = hidden.map((v, i) => (round[i] && (v || (lower(i) && source[i * 4 + 3] < 255)) ? 1 : 0));
  const body = cut(inpaint(cut(source, hidden, false), hole), round.map((v, i) => (hole[i] || lower(i) ? v : 255)), true);

  const eyes = ellipse(193, 237, 47, 44) + ellipse(354, 209, 43, 43);
  const mouth = blob([[250, 238], [284, 240], [304, 228], [318, 236], [320, 262], [310, 292], [288, 304], [264, 294], [250, 268]]);
  const noMouth = await fromRaw(inpaint(body, await maskOf(mouth)));
  const blank = await fromRaw(inpaint(body, await maskOf(eyes + mouth)));
  const noEyes = await fromRaw(inpaint(body, await maskOf(eyes)));
  const line = (d, w = 9) =>
    `<path d="${d}" fill="none" stroke="#1d1033" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

  // Lowered eyelids: the empty face shows through the top of each eye.
  const lidShape = '<path d="M140 190H244V214L146 244Z" fill="#fff"/><path d="M306 160H402V218L310 190Z" fill="#fff"/>';
  const lids = await fromRaw(cut(await rawOf(blank), await maskOf(lidShape), true));

  await writeSheet("moon", [
    await fromRaw(body),
    await layer(noMouth, svg('<ellipse cx="285" cy="266" rx="11" ry="13" fill="#4a1020"/><ellipse cx="285" cy="272" rx="7" ry="6" fill="#f0607a"/>')),
    await layer(blank, svg(line("M166 216L218 238L168 262") + line("M382 188L332 211L384 234") + line("M256 272q10 -14 20 0t20 0t20 0", 8))),
    await layer(noEyes, svg(line("M156 252Q192 200 230 246", 11) + line("M318 224Q352 172 390 214", 11))),
    await layer(
      noMouth,
      lids,
      svg(
        line("M152 242L234 217", 7) + line("M314 191L394 215", 7) + line("M262 282Q285 256 309 276", 8) +
          '<path d="M160 282q-13 20 0 27q14 -6 0 -27z" fill="#8fd0ff" stroke="#5aa9ee" stroke-width="2"/>',
      ),
    ),
    parts.armL,
    parts.armR,
    parts.footL,
    parts.footR,
  ]);
}

async function robot() {
  const source = await rawOf(path.join(ROOT, "public/luna/robot/avatar.png"));
  const discMask = await maskOf('<rect x="0" y="446" width="512" height="66" fill="#fff"/>');
  const disc = await fromRaw(cut(source, discMask, true));
  const body = cut(source, discMask, false);
  const face = ellipse(215, 272, 38, 42) + ellipse(334, 272, 38, 42) + ellipse(276, 316, 42, 22);
  const screen = await fromRaw(inpaint(body, await maskOf(face)));

  // Same light as on the original screen: cyan shapes with a blue glow.
  const glow = '<filter id="g" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6"/></filter>';
  const lit = (shapes) =>
    svg(`<g filter="url(#g)" color="#1f7bff">${shapes}</g><g color="#8ff3ff">${shapes}</g>`, glow);
  const eye = (cx, cy, rx, ry, extra = "") => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="currentColor" ${extra}/>`;
  const line = (d, w = 10) =>
    `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

  await writeSheet("robot", [
    await fromRaw(body),
    await layer(screen, lit(eye(224, 258, 15, 20) + eye(343, 258, 15, 20) + line("M264 316H292", 8))),
    await layer(screen, lit(line("M196 252L234 272L196 292") + line("M354 252L316 272L354 292") + line("M248 318l10 -9l12 9l12 -9l12 9l10 -9", 7))),
    await layer(screen, lit(line("M194 284Q215 240 237 284", 12) + line("M312 284Q334 240 356 284", 12) + '<path d="M248 304H304Q276 346 248 304Z" fill="currentColor"/>')),
    await layer(
      screen,
      lit(
        '<path d="M196 276L234 256Q240 296 215 297Q199 297 196 276Z" fill="currentColor"/>' +
          '<path d="M353 276L315 256Q309 296 334 297Q350 297 353 276Z" fill="currentColor"/>' +
          line("M256 324Q276 304 297 324", 8),
      ),
    ),
    disc,
  ]);
}

await moon();
await robot();
