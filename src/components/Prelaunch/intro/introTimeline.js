/** Seconds from the first frame. One place for the scene (WebGL) and the page (CSS classes). */
export const INTRO_TIMES = Object.freeze({
  /** Cities light up, lines connect them. */
  links: 1.0,
  /** Lights leave the Earth. */
  detach: 3.9,
  /** The particles have become the logo; the real logo fades in over them. */
  logo: 6.0,
  name: 6.8,
  slogan: 7.3,
  /** The page takes over. */
  end: 8.8,
});

/** What the page shows while the intro runs; `ready` = the normal screen. */
export const INTRO_STAGES = Object.freeze(['scene', 'logo', 'name', 'slogan', 'ready']);

export function stageAt(time) {
  if (time >= INTRO_TIMES.end) return 'ready';
  if (time >= INTRO_TIMES.slogan) return 'slogan';
  if (time >= INTRO_TIMES.name) return 'name';
  if (time >= INTRO_TIMES.logo) return 'logo';
  return 'scene';
}
