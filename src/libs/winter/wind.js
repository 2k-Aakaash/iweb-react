// The wind: a direction and strength that drift smoothly toward new targets every few
// seconds (never a fresh random value per frame), gusts that swell and fade, and the breeze
// the pointer stirs as it moves. `drift` is the wind integrated over time, which the falling
// snow is displaced by: flakes are positioned from it on the GPU, so a change in the wind bends
// their paths instead of moving them all at once.

import { seeded } from '../ambience/random.js';

const INTENSITY_WIND = { light: 0.7, moderate: 1, heavy: 1.35, blizzard: 3.2 };

export function createWind(seed = 7) {
  const rng = seeded(seed);
  let speed = 0; // px/s at the nearest depth, + is to the right
  let target = 0;
  let gust = 0;
  let gustTarget = 0;
  let nextChange = 0;
  let nextGust = 3;
  let dir = rng() < 0.5 ? -1 : 1;
  let cursor = 0; // the pointer's breeze, decaying
  let drift = 0;
  let t = 0;

  return {
    /** Advances by `dt` seconds. `strength` 0–1 (the setting), `intensity` the snowfall's. */
    step(dt, strength, intensity, scale = 1) {
      t += dt;
      const max = 70 * scale * (INTENSITY_WIND[intensity] ?? 1);
      if (t >= nextChange) {
        // Now and then the wind turns round; mostly it just changes strength.
        if (rng() < 0.12) dir = -dir;
        target = dir * strength * max * (0.35 + 0.65 * rng());
        nextChange = t + 4 + rng() * 6;
      }
      if (t >= nextGust) {
        gustTarget = dir * strength * max * (0.4 + rng() * 0.9) * (intensity === 'blizzard' ? 1.4 : 1);
        nextGust = t + 5 + rng() * 9;
      }
      // Gusts swell over ~1 s and die away over ~2.5 s.
      gust += (gustTarget - gust) * Math.min(1, dt * 1.1);
      gustTarget *= Math.exp(-dt / 2.5);
      speed += (target - speed) * Math.min(1, dt / 3);
      cursor *= Math.exp(-dt / 0.9);
      drift += (speed + gust + cursor) * dt;
      return this.value;
    },
    /** The pointer moved at `vx` px/s: a breeze along it (bounded). */
    stir(vx, scale = 1) {
      const add = Math.max(-1, Math.min(1, vx / 2400)) * 22 * scale;
      cursor = Math.max(-90 * scale, Math.min(90 * scale, cursor * 0.92 + add));
    },
    get value() {
      return speed + gust + cursor;
    },
    get drift() {
      return drift;
    },
    get gusting() {
      return Math.abs(gust) + Math.abs(cursor);
    },
  };
}
