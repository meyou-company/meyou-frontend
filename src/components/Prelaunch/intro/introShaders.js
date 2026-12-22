const NOISE = `
float hash(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
`;

/** Pixel coordinates (origin top left) → clip space. */
const TO_CLIP = `
uniform vec2 uView;
vec4 toClip(vec2 px){ return vec4(px.x / uView.x * 2. - 1., 1. - px.y / uView.y * 2., 0., 1.); }
`;

/** Earth axes → viewer axes: spin around the poles, then a tilt towards the viewer. */
const SPIN = `
uniform vec2 uSpin;
vec3 turn(vec3 v){
  float c = cos(uSpin.x), s = sin(uSpin.x);
  v = vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s);
  float d = cos(uSpin.y), e = sin(uSpin.y);
  return vec3(v.x, v.y * d - v.z * e, v.z * d + v.y * e);
}
`;

export const EARTH = {
  vertex: `
attribute vec2 aPos; uniform vec3 uGlobe; varying vec2 vP;
${TO_CLIP}
void main(){ vP = aPos * 1.7; gl_Position = toClip(uGlobe.xy + vec2(vP.x, -vP.y) * uGlobe.z); }`,
  fragment: `
precision highp float;
varying vec2 vP; uniform sampler2D uLand; uniform vec2 uSpin; uniform vec3 uGlobe; uniform float uAlpha, uTime;
${NOISE}
vec3 unturn(vec3 v){
  float d = cos(uSpin.y), e = sin(uSpin.y);
  v = vec3(v.x, v.y * d + v.z * e, v.z * d - v.y * e);
  float c = cos(uSpin.x), s = sin(uSpin.x);
  return vec3(v.x * c - v.z * s, v.y, v.z * c + v.x * s);
}
float land(vec3 g){
  g = normalize(g + (vec3(noise(g * 26.), noise(g * 26. + 9.), noise(g * 26. + 21.)) - .5) * .034);
  return texture2D(uLand, vec2(atan(g.x, g.z) / 6.2831853 + .5, .5 - asin(clamp(g.y, -1., 1.)) / 3.1415927)).r;
}
void main(){
  float r = length(vP), aa = 1.5 / uGlobe.z;
  vec3 pink = vec3(1., .24, .78), cyan = vec3(.16, .72, 1.), violet = vec3(.45, .28, 1.);
  vec3 sun = normalize(vec3(-.62, .5, .42));
  vec2 dir = vP / max(r, .001);
  float side = clamp(dot(dir, normalize(vec2(-.62, .5))) * .5 + .5, 0., 1.);
  vec3 rimColor = mix(cyan, mix(violet, pink, .7), side);
  vec3 color = vec3(0.); float alpha = 0.;
  if (r < 1.) {
    vec3 n = vec3(vP, sqrt(1. - r * r));
    vec3 g = unturn(n);
    float isLand = smoothstep(.3, .7, land(g));
    float relief = fbm(g * 7.);
    float ice = smoothstep(.86, .95, abs(g.y) + relief * .06);
    float day = smoothstep(-.25, .95, dot(n, sun));
    vec3 sea = mix(vec3(.010, .016, .075), vec3(.055, .19, .56), day) + fbm(g * 3.4 + 4.) * .035 * vec3(.3, .4, 1.);
    vec3 soil = mix(vec3(.050, .034, .150), mix(vec3(.27, .24, .72), vec3(.56, .46, .95), relief), day) * (.62 + relief * .75);
    soil = mix(soil, vec3(.72, .78, 1.) * (.2 + day), ice);
    color = mix(sea, soil, isLand);
    vec3 h = normalize(sun + vec3(0., 0., 1.));
    color += (1. - isLand) * pow(max(dot(n, h), 0.), 42.) * vec3(.42, .55, 1.) * .7;
    float cloud = smoothstep(.52, .82, fbm(g * vec3(3.4, 6.2, 3.4) + vec3(uTime * .03, 0., 2.)));
    color = mix(color, vec3(.66, .70, 1.) * (.12 + day * .95), cloud * .42);
    float fresnel = pow(1. - n.z, 2.6);
    color += rimColor * fresnel * (.55 + side * .95);
    alpha = smoothstep(1., 1. - aa, r);
    color *= alpha;
  }
  float halo = exp(-max(r - 1., 0.) * 8.5) * step(1. - aa, r) * (.28 + .62 * side) + exp(-max(r - 1., 0.) * 26.) * step(1. - aa, r) * .55;
  halo *= smoothstep(1.68, 1.2, r);
  color += rimColor * halo * (1. - alpha);
  gl_FragColor = vec4(color, alpha) * uAlpha;
}`,
};

/** Round soft light; `vColor` is already multiplied by its brightness. */
const DOT_FRAGMENT = `
precision mediump float; varying vec3 vColor;
void main(){
  float d = length(gl_PointCoord - .5) * 2.;
  float a = exp(-d * d * 5.) * smoothstep(1., .7, d) + smoothstep(.34, .1, d) * .6;
  gl_FragColor = vec4(vColor * a, 0.);
}`;

export const STARS = {
  vertex: `
attribute vec4 aStar; uniform float uTime, uAlpha, uDpr; varying vec3 vColor;
${TO_CLIP}
void main(){
  vec2 p = fract(aStar.xy + vec2(uTime * .0016 * aStar.z, 0.));
  gl_Position = toClip(p * uView);
  gl_PointSize = (1.2 + aStar.z * 2.6) * uDpr;
  float twinkle = .62 + .38 * sin(uTime * (1. + aStar.w * 2.) + aStar.w * 40.);
  vColor = mix(vec3(.72, .78, 1.), vec3(1., .66, .95), step(.72, aStar.w)) * twinkle * uAlpha * (.35 + aStar.z * .5);
}`,
  fragment: DOT_FRAGMENT,
};

/** Ribbon along a great circle, raised in the middle. aArc: from the start, side; aTime: start time, brightness. */
export const ARCS = {
  vertex: `
attribute vec3 aFrom, aTo; attribute vec2 aArc, aTime;
uniform vec3 uGlobe; uniform float uTime, uAlpha, uDpr; varying vec4 vLine; varying vec3 vColor; varying float vFront;
${TO_CLIP}${SPIN}
vec3 along(float t){
  float w = acos(clamp(dot(aFrom, aTo), -1., 1.));
  vec3 v = (sin((1. - t) * w) * aFrom + sin(t * w) * aTo) / max(sin(w), .001);
  return normalize(v) * (1.006 + sin(t * 3.14159) * min(.34, w * .24));
}
void main(){
  vec3 a = turn(along(aArc.x)), b = turn(along(min(aArc.x + .02, 1.02)));
  vec2 dir = b.xy - a.xy; dir /= max(length(dir), .0001);
  float width = 5.;
  vec2 px = uGlobe.xy + vec2(a.x, -a.y) * uGlobe.z + vec2(-dir.y, -dir.x) * aArc.y * width;
  gl_Position = toClip(px);
  vFront = a.z > 0. ? 1. : smoothstep(.98, 1.02, length(a.xy));
  float grow = clamp((uTime - aTime.x) / 1.05, 0., 1.);
  vLine = vec4(aArc.x, aArc.y, 1. - pow(1. - grow, 2.4), aTime.x);
  vColor = mix(vec3(1., .32, .86), vec3(.25, .82, 1.), fract(aTime.y * 7.3)) * uAlpha;
}`,
  fragment: `
precision highp float; varying vec4 vLine; varying vec3 vColor; varying float vFront; uniform float uTime;
void main(){
  if (vLine.x > vLine.z || vFront < .5) discard;
  float across = abs(vLine.y);
  float core = smoothstep(.34, .06, across), glow = pow(1. - across, 3.) * .36;
  float head = exp(-(vLine.z - vLine.x) * 16.) * step(vLine.z, .999);
  float pulse = exp(-pow((fract(uTime * .42 + vLine.w) - vLine.x) * 13., 2.));
  gl_FragColor = vec4((vColor * (core * .72 + glow) + vec3(1.) * core * (head + pulse * .55)) * 1.05, 0.);
}`,
};

/**
 * One light, three lives: a city light on the turning globe, a spark that leaves it, a point of the logo.
 * aHome: place on the globe; aLogo: place in the logo (0…1); aSeed: appear time, leave delay, size, random.
 */
export const LIGHTS = {
  vertex: `
attribute vec3 aHome; attribute vec2 aLogo; attribute vec3 aColor; attribute vec4 aSeed;
uniform vec3 uGlobe; uniform vec4 uLogo; uniform float uTime, uDetach, uFade, uDpr, uDot; varying vec3 vColor;
${TO_CLIP}${SPIN}
void main(){
  vec3 v = turn(aHome * 1.008);
  vec2 from = uGlobe.xy + vec2(v.x, -v.y) * uGlobe.z;
  vec2 to = uLogo.xy + aLogo * uLogo.zw;
  float t = clamp((uTime - uDetach - aSeed.y) / 1.45, 0., 1.);
  float e = t * t * t * (t * (t * 6. - 15.) + 10.);
  vec2 way = to - from;
  float arc = sin(3.14159 * e);
  vec2 center = uGlobe.xy;
  vec2 out_ = normalize(from - center + vec2(.01));
  vec2 px = mix(from, to, e);
  px += vec2(-way.y, way.x) * arc * (.10 + .26 * aSeed.w);
  px += out_ * arc * uGlobe.z * (.18 + .42 * fract(aSeed.w * 9.7));
  px += vec2(sin(uTime * 2.1 + aSeed.w * 50.), cos(uTime * 1.7 + aSeed.w * 70.)) * (1. - e) * t * 9.;
  gl_Position = toClip(px);
  float shown = smoothstep(aSeed.x, aSeed.x + .45, uTime);
  float front = mix(smoothstep(-.02, .16, v.z), 1., smoothstep(0., .12, t));
  float flash = exp(-pow((uTime - aSeed.x - .3) * 3.6, 2.));
  float pulse = .72 + .28 * sin(uTime * 3. + aSeed.w * 60.);
  gl_PointSize = mix((2.2 + aSeed.z * 5.2) * (1. + flash * .9), uDot * (1.5 + aSeed.w * .9), e) * uDpr;
  vec3 warm = mix(vec3(1., .80, .96), mix(vec3(1., .42, .86), vec3(.42, .82, 1.), step(.5, fract(aSeed.w * 5.3))), .55);
  vColor = mix(warm * (.55 + aSeed.z * .5) * pulse, aColor * .85, e) * shown * front * uFade * (1. + flash + arc * .55);
}`,
  fragment: DOT_FRAGMENT,
};
