// The snow lying on the ground: its depth along the ground in N columns (0–1 of the most it
// holds), which snowfall raises gradually (more where the wind carries it, less on slopes),
// rolling snowballs dig into (leaving a track), and thrown snowballs splat onto. The renderer
// draws it (snowfall.js: on the wallpaper's own ground, or as a drift along the bottom of the
// screen), from a small texture of these depths.

import { seeded } from '../ambience/random.js';

export const N = 240;
const RATE = { light: 0.0012, moderate: 0.0025, heavy: 0.005, blizzard: 0.0075 }; // of full, per second
const START = 0.35; // a fresh scene starts with a light covering, so snowballs can be made at once

function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 1) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function fromBase64(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i += 1) out[i] = s.charCodeAt(i);
  return out;
}

export function createSnowpack(seed = 11) {
  const rng = seeded(seed);
  const depth = new Float32Array(N);
  // How readily each stretch of ground holds snow, smoothed, so the blanket is uneven.
  let weight = Float32Array.from({ length: N }, () => 0.7 + rng() * 0.6);
  for (let pass = 0; pass < 3; pass += 1) {
    weight = Float32Array.from(weight, (_, i) => (weight[Math.max(0, i - 1)] + weight[i] * 2 + weight[Math.min(N - 1, i + 1)]) / 4);
  }
  // The edge's small bumps (px at full depth), fixed per column.
  const bumps = Float32Array.from({ length: N }, () => rng());
  const tmp = new Float32Array(N);
  let changed = 0;

  const pack = {
    depth,
    dirty: true,
    /** Fills with the starting cover. */
    fresh() {
      for (let i = 0; i < N; i += 1) depth[i] = START * weight[i];
      pack.dirty = true;
    },
    restore(b64) {
      try {
        const bytes = fromBase64(b64);
        if (bytes.length !== N) throw new Error('size');
        for (let i = 0; i < N; i += 1) depth[i] = bytes[i] / 255;
      } catch {
        pack.fresh();
      }
      pack.dirty = true;
    },
    serialize() {
      const bytes = new Uint8Array(N);
      for (let i = 0; i < N; i += 1) bytes[i] = Math.round(Math.min(1, Math.max(0, depth[i])) * 255);
      return toBase64(bytes);
    },
    clear() {
      depth.fill(0);
      pack.dirty = true;
    },
    get coverage() {
      let s = 0;
      for (let i = 0; i < N; i += 1) s += depth[i];
      return s / N;
    },
    /**
     * Snowfall for `dt` seconds. `amount` 0–2 (the setting), `wind` −1…1 (leeward side
     * gathers more), `slope(i)` the ground's slope at column i.
     */
    grow(dt, intensity, amount, wind = 0, slope = null) {
      if (amount <= 0) return;
      const base = (RATE[intensity] ?? RATE.moderate) * amount * dt;
      for (let i = 0; i < N; i += 1) {
        const u = i / (N - 1) - 0.5;
        const lee = 1 + wind * u * 0.6;
        const steep = slope ? 1 / (1 + 4 * Math.abs(slope(i))) : 1;
        const room = 1 - depth[i]; // settles more slowly as it deepens
        depth[i] = Math.min(1, depth[i] + base * weight[i] * lee * steep * (0.25 + 0.75 * room));
      }
      pack.settle(dt);
      changed += base;
      if (changed > 0.003) {
        changed = 0;
        pack.dirty = true;
      }
    },
    /** Snow slumps a little toward its neighbours (keeps the surface natural). */
    settle(dt) {
      const k = Math.min(0.5, dt * 0.6);
      for (let i = 0; i < N; i += 1) tmp[i] = (depth[Math.max(0, i - 1)] + depth[Math.min(N - 1, i + 1)]) / 2;
      for (let i = 0; i < N; i += 1) depth[i] += (tmp[i] - depth[i]) * k * 0.5;
    },
    /** The depth (0–1) at `x` of a `vw`-wide screen. */
    at(x, vw) {
      const f = Math.min(N - 1, Math.max(0, (x / vw) * (N - 1)));
      const i = Math.min(N - 2, Math.floor(f));
      return depth[i] + (depth[i + 1] - depth[i]) * (f - i);
    },
    /**
     * A snowball rolling `dist` px at `x`, `half` px either side touching the snow, takes snow
     * from under it (a track). Returns the depth it found there (0–1), before taking.
     */
    dig(x, half, dist, vw, strength = 1) {
      const from = Math.max(0, Math.floor(((x - half) / vw) * (N - 1)));
      const to = Math.min(N - 1, Math.ceil(((x + half) / vw) * (N - 1)));
      let found = 0;
      let count = 0;
      for (let i = from; i <= to; i += 1) {
        found += depth[i];
        count += 1;
        // Deepest under the ball's middle.
        const c = 1 - Math.abs((i - (from + to) / 2) / Math.max(1, (to - from) / 2 + 0.5));
        depth[i] = Math.max(0, depth[i] - depth[i] * Math.min(0.6, dist * 0.0045 * strength) * (0.4 + 0.6 * c));
      }
      if (count) pack.dirty = true;
      return count ? found / count : 0;
    },
    /** Snow added at `x` (a thrown snowball splatting): a small mound. */
    heap(x, half, amount, vw) {
      const mid = (x / vw) * (N - 1);
      const span = Math.max(1, (half / vw) * (N - 1));
      for (let i = Math.max(0, Math.floor(mid - span)); i <= Math.min(N - 1, Math.ceil(mid + span)); i += 1) {
        const c = 1 - Math.abs(i - mid) / span;
        if (c > 0) depth[i] = Math.min(1, depth[i] + amount * c);
      }
      pack.dirty = true;
    },
    bump: (i) => bumps[i],
  };
  return pack;
}
