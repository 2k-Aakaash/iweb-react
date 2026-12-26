// The rain's look, shared by its two renderers (webgl.js, and draw.js where WebGL isn't
// available): the colours of the streaks, the sky and the lightning, where the clouds are, and
// the sprites made once when the rain starts (the cloud band, a drop on the glass, the glow).

import { seeded } from '../ambience/random.js';

// A streak at each depth (far, middle, near): its width (CSS px), its colour, and the alpha of
// its fainter tail and of its brighter head (the last HEAD of its length).
export const STREAKS = Object.freeze([
  Object.freeze({ width: 0.75, rgb: Object.freeze([210, 220, 234]), tail: 0.1, head: 0.24 }),
  Object.freeze({ width: 1, rgb: Object.freeze([217, 226, 239]), tail: 0.13, head: 0.32 }),
  Object.freeze({ width: 1.35, rgb: Object.freeze([224, 232, 243]), tail: 0.15, head: 0.4 }),
]);
export const HEAD = 0.42;

// The overcast: a vertical gradient over the whole screen, [at (0 top – 1 bottom), rgb, alpha].
// Subtle: the Dock, the widgets and the search bar are glass that shows the wallpaper as it is,
// so a dark sky would make them look like bright windows in it. Darkest at the very top, light
// behind the clock and greeting, and lightest where the Dock is.
export const SKY = Object.freeze([
  Object.freeze([0, Object.freeze([14, 19, 27]), 0.26]),
  Object.freeze([0.3, Object.freeze([18, 23, 31]), 0.12]),
  Object.freeze([0.62, Object.freeze([22, 27, 35]), 0.07]),
  Object.freeze([1, Object.freeze([22, 27, 35]), 0.08]),
]);

// The cloud bands, front first: each the cloud sprite stretched across 1.15 screens' width
// (tiling as it drifts), `height` of the screen tall from `top`. The one behind is mirrored, so
// the two never line up, and fainter.
export const BAND_WIDTH = 1.15;
export const BANDS = Object.freeze([
  Object.freeze({ height: 0.5, top: 0, alpha: 1, mirrored: false }),
  Object.freeze({ height: 0.62, top: -0.04, alpha: 0.55, mirrored: true }),
]);

// Distant lightning: a soft, cool glow high in the clouds, [at (0 middle – 1 edge), rgb, alpha],
// across `width` × `height` of the screen, its middle at `flashX` across and `top` + half its
// height down; drawn at the flash's brightness × ALPHA.
export const GLOW = Object.freeze([
  Object.freeze([0, Object.freeze([226, 232, 255]), 1]),
  Object.freeze([0.4, Object.freeze([204, 212, 248]), 0.42]),
  Object.freeze([1, Object.freeze([190, 200, 240]), 0]),
]);
export const GLOW_RECT = Object.freeze({ width: 0.95, height: 0.7, top: -0.42 });
export const GLOW_ALPHA = 0.13;

export const rgba = ([r, g, b], a) => `rgba(${r}, ${g}, ${b}, ${a})`;

export const CLOUD_W = 512; // powers of two: WebGL repeats it across
export const CLOUD_H = 128;
export const DROP_SPRITE = 48;
export const GLOW_SPRITE = 128;

export const defaultMakeCanvas = (w, h) => {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

/** A canvas's pixels go when it's zero-sized, without waiting for garbage collection. */
export function release(c) {
  try {
    c.width = 0;
    c.height = 0;
  } catch {
    // An OffscreenCanvas that's already gone.
  }
}

/**
 * The cloud band: soft, dark cloud with a few lighter tops, tiling across, fading out below. Drawn
 * small, so it's soft when it's stretched over the sky, with no blur filter.
 */
export function makeClouds(makeCanvas, seed) {
  const c = makeCanvas(CLOUD_W, CLOUD_H);
  const g = c.getContext('2d');
  const rng = seeded(seed);
  for (let k = 0; k < 30; k += 1) {
    const cx = rng() * CLOUD_W;
    const cy = CLOUD_H * (0.06 + rng() ** 1.4 * 0.55);
    const rad = CLOUD_H * (0.16 + rng() * 0.3);
    const light = rng() < 0.22;
    const alpha = light ? 0.04 + rng() * 0.04 : 0.12 + rng() * 0.14;
    const col = light ? '205, 214, 228' : '16, 21, 29';
    const stretch = 1.6 + rng() * 1.1;
    for (const ox of [-CLOUD_W, 0, CLOUD_W]) {
      g.save();
      g.translate(cx + ox, cy);
      g.scale(stretch, 1);
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, rad);
      grad.addColorStop(0, `rgba(${col}, ${alpha})`);
      grad.addColorStop(0.55, `rgba(${col}, ${alpha * 0.55})`);
      grad.addColorStop(1, `rgba(${col}, 0)`);
      g.fillStyle = grad;
      g.fillRect(-rad, -rad, rad * 2, rad * 2);
      g.restore();
    }
  }
  // Fading out downwards: no edge where the band ends.
  g.globalCompositeOperation = 'destination-in';
  const fade = g.createLinearGradient(0, 0, 0, CLOUD_H);
  fade.addColorStop(0, 'rgba(0, 0, 0, 1)');
  fade.addColorStop(0.45, 'rgba(0, 0, 0, 0.85)');
  fade.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, CLOUD_W, CLOUD_H);
  g.globalCompositeOperation = 'source-over';
  return c;
}

/**
 * A drop on the glass: a lens of water, lit from above (a bright glint high on it, a soft light
 * gathered low in it), with a thin dark rim where it bends the light away.
 */
export function makeDrop(makeCanvas) {
  const S = DROP_SPRITE;
  const R = S / 2;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const body = g.createRadialGradient(R, R * 1.18, R * 0.08, R, R, R);
  body.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
  body.addColorStop(0.62, 'rgba(235, 242, 250, 0.07)');
  body.addColorStop(0.86, 'rgba(18, 24, 32, 0.26)');
  body.addColorStop(1, 'rgba(18, 24, 32, 0)');
  g.fillStyle = body;
  g.beginPath();
  g.arc(R, R, R, 0, Math.PI * 2);
  g.fill();
  const glint = g.createRadialGradient(R * 0.7, R * 0.62, 0, R * 0.7, R * 0.62, R * 0.32);
  glint.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
  glint.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = glint;
  g.fillRect(0, 0, S, S);
  const low = g.createRadialGradient(R * 1.08, R * 1.5, 0, R * 1.08, R * 1.5, R * 0.36);
  low.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
  low.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = low;
  g.fillRect(0, 0, S, S);
  return c;
}

/** Distant lightning's glow (Canvas 2D; WebGL works it out per pixel from GLOW). */
export function makeGlow(makeCanvas) {
  const S = GLOW_SPRITE;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  for (const [at, rgb, a] of GLOW) grad.addColorStop(at, rgba(rgb, a));
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  return c;
}

/**
 * The drops on the glass and their trails, packed for drawing: [x, y, radius, alpha] each, into
 * `out` (sized for the glass's drops and trails). Returns how many.
 */
export function packGlass(glass, out) {
  const { x, y, r, a, st } = glass;
  let n = 0;
  for (let i = 0; i < glass.capacity; i += 1) {
    if (!st[i] || a[i] <= 0.01 || r[i] <= 0.3) continue;
    const o = n * 4;
    out[o] = x[i];
    out[o + 1] = y[i];
    out[o + 2] = r[i];
    out[o + 3] = a[i];
    n += 1;
  }
  const t = glass.trail;
  for (let k = 0; k < t.capacity; k += 1) {
    if (t.life[k] <= 0) continue;
    const o = n * 4;
    out[o] = t.x[k];
    out[o + 1] = t.y[k];
    out[o + 2] = t.r[k];
    out[o + 3] = (t.life[k] / t.total[k]) * 0.85;
    n += 1;
  }
  return n;
}
