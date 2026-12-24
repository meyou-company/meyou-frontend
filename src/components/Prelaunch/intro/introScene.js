import { CITIES, LINKS, drawLandMask, landLookup, toVector } from './earthMap';
import { ARCS, EARTH, LIGHTS, STARS } from './introShaders';
import { INTRO_TIMES, stageAt } from './introTimeline';

const ARC_STEPS = 40;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Same picture at every start. */
function randomFrom(seed) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('logo image'));
    img.src = src;
  });
}

/** Points and colours of the real logo picture. */
async function sampleLogo(src, count, random) {
  const img = await loadImage(src);
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);
  const solid = [];
  for (let i = 0; i < size * size; i += 1) if (data[i * 4 + 3] > 150) solid.push(i);
  if (!solid.length) throw new Error('logo pixels');
  return Array.from({ length: count }, () => {
    const i = solid[Math.floor(random() * solid.length)];
    return [
      ((i % size) + random()) / size,
      (Math.floor(i / size) + random()) / size,
      data[i * 4] / 255,
      data[i * 4 + 1] / 255,
      data[i * 4 + 2] / 255,
    ];
  });
}

function buildLights(logo, isLand, random) {
  const { links, detach } = INTRO_TIMES;
  const out = new Float32Array(logo.length * 12);
  logo.forEach((target, n) => {
    let lon;
    let lat;
    const isCity = n < CITIES.length;
    if (isCity) {
      [lon, lat] = CITIES[n];
    } else {
      // Most people live around the cities, the rest anywhere on land.
      const nearCity = random() < 0.62;
      for (let tries = 0; tries < 12; tries += 1) {
        if (nearCity) {
          const city = CITIES[Math.floor(random() * CITIES.length)];
          const spread = 2 + random() * 9;
          lon = city[0] + (random() + random() - 1) * spread * 1.3;
          lat = city[1] + (random() + random() - 1) * spread;
        } else {
          lon = random() * 360 - 180;
          lat = (Math.asin(random() * 1.8 - 0.86) * 180) / Math.PI;
        }
        if (isLand(((lon + 540) % 360) - 180, lat)) break;
      }
    }
    // A few lights first; the many others only shortly before they leave.
    const appear = isCity
      ? links - 0.2 + random() * 1.5
      : n < logo.length * 0.16
        ? links + 0.3 + random() * 2.2
        : detach - 0.9 + random() * 0.9;
    const size = isCity ? 0.8 + random() * 0.4 : random() ** 3 * 0.55;
    out.set(
      [...toVector(lon, lat), ...target, appear, random() * 0.6, size, random()],
      n * 12,
    );
  });
  return out;
}

function buildArcs(random) {
  const { links, detach } = INTRO_TIMES;
  const rows = [];
  LINKS.forEach(([a, b], n) => {
    const from = toVector(...CITIES[a]);
    const to = toVector(...CITIES[b]);
    const start = links + 0.35 + (n / LINKS.length) * (detach - links - 1.5) + random() * 0.2;
    const tint = random();
    const vertex = (i, side) => [...from, ...to, i / ARC_STEPS, side, start, tint];
    for (let i = 0; i < ARC_STEPS; i += 1) {
      rows.push(vertex(i, -1), vertex(i, 1), vertex(i + 1, -1));
      rows.push(vertex(i + 1, -1), vertex(i, 1), vertex(i + 1, 1));
    }
  });
  return new Float32Array(rows.flat());
}

function program(gl, { vertex, fragment }) {
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  };
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl.VERTEX_SHADER, vertex));
  gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fragment));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(`intro shader: ${gl.getProgramInfoLog(p)}`);
  }
  const uniforms = {};
  return {
    use: () => gl.useProgram(p),
    attribute: (name) => gl.getAttribLocation(p, name),
    /** `set('uGlobe', [x, y, r])` or a plain number. */
    set(name, value) {
      uniforms[name] ??= gl.getUniformLocation(p, name);
      const list = Array.isArray(value) ? value : [value];
      gl[`uniform${list.length}f`](uniforms[name], ...list);
    },
  };
}

/** Interleaved float buffer: `parts` = [[attribute, size], …]. */
function mesh(gl, prog, data, parts) {
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const stride = parts.reduce((sum, [, size]) => sum + size, 0);
  const locations = parts.map(([name]) => prog.attribute(name));
  return {
    count: data.length / stride,
    draw(mode) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      let offset = 0;
      parts.forEach(([, size], i) => {
        gl.enableVertexAttribArray(locations[i]);
        gl.vertexAttribPointer(locations[i], size, gl.FLOAT, false, stride * 4, offset * 4);
        offset += size;
      });
      gl.drawArrays(mode, 0, this.count);
      locations.forEach((l) => gl.disableVertexAttribArray(l));
    },
  };
}

/**
 * Plays the intro once on `canvas`.
 * @param {object} o
 * @param {string} o.logoSrc picture of the logo symbol
 * @param {() => DOMRect} o.getLogoRect where the page will show that symbol
 * @param {(stage: string) => void} o.onStage `logo` … `ready`; `ready` always comes, also after a failure
 * @returns {Promise<() => void>} stop and free the graphics memory
 */
export async function playIntro(canvas, { logoSrc, getLogoRect, onStage }) {
  const gl = canvas.getContext('webgl', {
    alpha: true,
    antialias: false,
    depth: false,
    premultipliedAlpha: true,
    powerPreference: 'default',
    // Drawing without the graphics chip would only stutter and heat the device.
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) throw new Error('no WebGL');

  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  const random = randomFrom(20261222);
  const logo = await sampleLogo(logoSrc, small ? 4200 : 8200, random);
  const mask = drawLandMask(small ? 1024 : 2048);

  const earth = program(gl, EARTH);
  const stars = program(gl, STARS);
  const arcs = program(gl, ARCS);
  const lights = program(gl, LIGHTS);
  const quad = mesh(gl, earth, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), [['aPos', 2]]);
  const starMesh = mesh(
    gl,
    stars,
    Float32Array.from({ length: (small ? 160 : 340) * 4 }, (_, i) => (i % 4 === 2 ? random() ** 4 : random())),
    [['aStar', 4]],
  );
  const arcMesh = mesh(gl, arcs, buildArcs(random), [['aFrom', 3], ['aTo', 3], ['aArc', 2], ['aTime', 2]]);
  const lightMesh = mesh(gl, lights, buildLights(logo, landLookup(mask), random), [
    ['aHome', 3],
    ['aLogo', 2],
    ['aColor', 3],
    ['aSeed', 4],
  ]);

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, mask);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.enable(gl.BLEND);

  let dpr = Math.min(window.devicePixelRatio || 1, small ? 2 : 1.75);
  let width = 0;
  let height = 0;
  let logoRect = null;
  const resize = () => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    const box = canvas.getBoundingClientRect();
    const rect = getLogoRect();
    logoRect = [rect.left - box.left, rect.top - box.top, rect.width, rect.height];
  };
  resize();

  let frame = 0;
  let stopped = false;
  let time = 0;
  let last = 0;
  let stage = 'scene';
  let slow = 0;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', resize);
    canvas.removeEventListener('webglcontextlost', finish);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
  function finish() {
    stop();
    onStage('ready');
  }

  const draw = () => {
    const { detach, logo: logoTime, end } = INTRO_TIMES;
    const cx = width / 2;
    const cy = height * 0.46;
    const base = Math.min(width * 0.4, height * 0.33);
    const radius = base * (0.8 + 0.24 * smooth(-0.6, 4.4, time)) * (1 - 0.22 * smooth(detach + 0.1, detach + 1.6, time));
    const globe = [cx, cy, radius];
    const view = [width, height];
    // From America over Europe and Africa towards Asia.
    const spin = [((38 - time * 13.5) * Math.PI) / 180, (17 * Math.PI) / 180];
    const earthAlpha = smooth(0.05, 1.1, time) * (1 - smooth(detach + 0.25, detach + 1.55, time));

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.blendFunc(gl.ONE, gl.ONE);
    stars.use();
    stars.set('uView', view);
    stars.set('uTime', time);
    stars.set('uDpr', dpr);
    stars.set('uAlpha', smooth(0, 0.8, time) * (1 - smooth(end - 0.6, end, time)));
    starMesh.draw(gl.POINTS);

    if (earthAlpha > 0) {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      earth.use();
      earth.set('uView', view);
      earth.set('uGlobe', globe);
      earth.set('uSpin', spin);
      earth.set('uTime', time);
      earth.set('uAlpha', earthAlpha);
      quad.draw(gl.TRIANGLE_STRIP);

      gl.blendFunc(gl.ONE, gl.ONE);
      arcs.use();
      arcs.set('uView', view);
      arcs.set('uGlobe', globe);
      arcs.set('uSpin', spin);
      arcs.set('uTime', time);
      arcs.set('uAlpha', 1 - smooth(detach + 0.2, detach + 1.1, time));
      arcMesh.draw(gl.TRIANGLES);
    }

    const fade = 1 - smooth(logoTime + 0.25, logoTime + 1.1, time);
    if (fade > 0) {
      gl.blendFunc(gl.ONE, gl.ONE);
      lights.use();
      lights.set('uView', view);
      lights.set('uGlobe', globe);
      lights.set('uLogo', logoRect);
      lights.set('uSpin', spin);
      lights.set('uTime', time);
      lights.set('uDetach', detach);
      lights.set('uFade', fade);
      lights.set('uDpr', dpr);
      lights.set('uDot', logoRect[2] / (small ? 105 : 150));
      lightMesh.draw(gl.POINTS);
    }
  };

  const tick = (now) => {
    if (stopped) return;
    try {
      const passed = last ? (now - last) / 1000 : 0;
      last = now;
      // Too slow even at the lower resolution: show the finished page instead of a stutter.
      slow = passed > 0.05 && passed < 0.5 ? slow + 1 : Math.max(0, slow - 0.5);
      if (slow > 12) {
        if (dpr <= 1) return finish();
        dpr = 1;
        slow = 0;
        resize();
      }
      // A hidden tab pauses the intro instead of skipping it.
      time += Math.min(passed, 0.1);
      draw();
      const next = stageAt(time);
      if (next === 'ready') return finish();
      if (next !== stage) {
        stage = next;
        onStage(next);
      }
      frame = requestAnimationFrame(tick);
    } catch {
      finish();
    }
    return undefined;
  };

  window.addEventListener('resize', resize);
  canvas.addEventListener('webglcontextlost', finish);
  frame = requestAnimationFrame(tick);
  return stop;
}
