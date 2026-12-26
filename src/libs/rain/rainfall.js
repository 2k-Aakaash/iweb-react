// The falling rain: drops at three depths (far, middle, near), each drawn as a streak whose
// length is how far it falls while the eye takes it in, so the near, fast drops are long and
// bright and the far ones short, faint and many. Every drop has its own speed and length, and
// starts wherever the wind will carry it into view, so nothing repeats.
//
// Kept in typed arrays sized once (the most any quality level can ask for) and stepped in
// place: nothing is allocated per frame or per drop. Pure and seeded (tested in rain.test.js).
//
// How many fall is the caller's to say each step (`count`): the first `count` drops are kept
// falling, and those past it finish their fall and aren't started again, so the rain thins and
// thickens without drops vanishing mid-air. Each drop's depth is fixed by its index (a golden-
// ratio sequence), so the first `count` always have the depths' shares.
//
// The wind slants the rain (weather.js: `slope`, its sideways speed over its falling speed). The
// far, small drops slant a little more than the near, heavy ones, as the same wind carries a
// slower drop further aside; that difference is part of what gives the rain its depth.

import { seeded } from '../ambience/random.js';

export const DEPTHS = Object.freeze([
  Object.freeze({ id: 'far', share: 0.45, speed: [560, 760], slant: 1.18 }),
  Object.freeze({ id: 'mid', share: 0.35, speed: [880, 1180], slant: 1 }),
  Object.freeze({ id: 'near', share: 0.2, speed: [1300, 1750], slant: 0.86 }),
]);
const SLANT = DEPTHS.map((d) => d.slant);
const EXPOSURE = 0.021; // s: a drop's streak is as long as it falls in this time
export const REF_HEIGHT = 900; // the speeds are for a 900 px tall screen; others scale with it
const PHI = 0.6180339887498949;

/** The depth of drop `i`: 0 far, 1 middle, 2 near, in their shares over any first n. */
export function depthOf(i) {
  const f = (i * PHI) % 1;
  return f < DEPTHS[0].share ? 0 : f < DEPTHS[0].share + DEPTHS[1].share ? 1 : 2;
}

/** The screen's scale for the rain: its height against 900 px, within reason. */
export const rainScale = (vh) => Math.min(1.6, Math.max(0.55, vh / REF_HEIGHT));

export function createRainfall(capacity, seed = 3) {
  const rng = seeded(seed);
  const x = new Float32Array(capacity);
  const y = new Float32Array(capacity);
  const v = new Float32Array(capacity); // falling speed, px/s
  const len = new Float32Array(capacity); // streak length, px
  const live = new Uint8Array(capacity);
  const depth = new Uint8Array(capacity);
  for (let i = 0; i < capacity; i += 1) depth[i] = depthOf(i);

  let vw = 1;
  let vh = 1;
  let scale = 1;
  let high = 0; // one past the last drop that may be live
  let slope = 0;
  let band = 0; // the phase of the slow bands of heavier and lighter rain across the screen
  let live0 = 0;

  // Where a drop starts across the screen: anywhere the wind will carry it into view from, a
  // little more often in the denser bands of rain that drift slowly across.
  function spawnX() {
    const travel = vh * slope * 1.25;
    const lo = -Math.max(0, travel) - 24;
    const hi = vw + Math.max(0, -travel) + 24;
    let px = lo + rng() * (hi - lo);
    for (let tries = 0; tries < 2; tries += 1) {
      const w = 0.78 + 0.22 * Math.sin((px / vw) * 5.2 + band);
      if (rng() < w) break;
      px = lo + rng() * (hi - lo);
    }
    return px;
  }

  // Starts drop `i`: above the top (staggered, so new drops don't arrive in a line), or
  // anywhere on the screen (`fill`: the rain is already falling when it's first seen still).
  function spawn(i, fill) {
    const d = DEPTHS[depth[i]];
    v[i] = (d.speed[0] + (d.speed[1] - d.speed[0]) * rng()) * scale;
    len[i] = v[i] * EXPOSURE * (0.78 + 0.5 * rng());
    x[i] = spawnX();
    y[i] = fill ? rng() * (vh + len[i]) : -len[i] - rng() * vh * 0.3;
    if (fill) x[i] += (y[i] / vh) * vh * slope * SLANT[depth[i]];
    live[i] = 1;
  }

  return {
    capacity,
    x,
    y,
    len,
    live,
    depth,
    /** The screen's size (CSS px). Drops already falling keep their place, scaled. */
    resize(w, h) {
      const sx = w / vw;
      const sy = h / vh;
      const next = rainScale(h);
      const sv = next / scale;
      for (let i = 0; i < high; i += 1) {
        if (!live[i]) continue;
        x[i] *= sx;
        y[i] *= sy;
        v[i] *= sv;
        len[i] *= sv;
      }
      vw = w;
      vh = h;
      scale = next;
    },
    /**
     * Moves the rain on by `dt` seconds in a wind of `slope`, keeping `count` drops falling.
     * Returns how many are falling.
     */
    step(dt, count, windSlope = 0) {
      slope = windSlope;
      band += dt * 0.07;
      const n = Math.max(0, Math.min(capacity, Math.round(count)));
      if (n > high) high = n;
      const margin = 40 + vh * Math.abs(slope) * 1.4;
      let alive = 0;
      for (let i = 0; i < high; i += 1) {
        if (live[i]) {
          const fall = v[i] * dt;
          y[i] += fall;
          x[i] += fall * slope * SLANT[depth[i]];
          if (y[i] - len[i] > vh || x[i] < -margin || x[i] > vw + margin) {
            if (i < n) spawn(i, false);
            else live[i] = 0;
          }
        } else if (i < n) spawn(i, false);
        alive += live[i];
      }
      while (high > n && high > 0 && !live[high - 1]) high -= 1;
      live0 = alive;
      return alive;
    },
    /** Fills the screen with `count` drops at once, as if it had been raining (a still start). */
    fill(count, windSlope = 0) {
      slope = windSlope;
      const n = Math.max(0, Math.min(capacity, Math.round(count)));
      for (let i = 0; i < capacity; i += 1) live[i] = 0;
      for (let i = 0; i < n; i += 1) spawn(i, true);
      high = n;
      live0 = n;
      return n;
    },
    /** No drops at all. */
    clear() {
      live.fill(0);
      high = 0;
      live0 = 0;
    },
    /** One past the last drop that may be live (the renderer looks no further). */
    get high() {
      return high;
    },
    /** How many were falling after the last step. */
    get falling() {
      return live0;
    },
    get slope() {
      return slope;
    },
    get scale() {
      return scale;
    },
    /** The slant of a drop at depth `d` (its sideways travel per pixel fallen). */
    slant: (d) => slope * SLANT[d],
  };
}
