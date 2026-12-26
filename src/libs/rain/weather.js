// The weather the rain falls in: the wind that slants it, the spells that make it heavier or
// lighter for a while, and (when it's switched on) the occasional flicker of distant lightning.
// Pure and seeded, stepped by the rain's own frame (no timers, no loop of its own), so it's
// tested without a browser.
//
//   slope   how far the rain slants: the wind's sideways speed over the rain's falling speed
//           (tan of its angle from the vertical; + is towards the right). It drifts towards a new
//           target every several seconds and swells with gusts, never jumping: a change of
//           direction passes slowly through still air.
//   spell   how heavy the rain is now, as a share of the user's rainfall (about 0.65–1.4):
//           mostly steady, now and then a heavier spell or a lull, eased over several seconds.
//   flash   distant lightning's brightness now (0–1), and where (flashX, 0–1 across the
//           screen). At most two soft pulses, at least half a minute apart.

import { seeded } from '../ambience/random.js';

const MAX_SLOPE = 0.5; // the steadiest wind at its strongest: about 27° from the vertical
const MAX_GUST = 0.2; // what a gust adds at its strongest

export const FLASH_GAP = Object.freeze({ min: 35, max: 110 }); // seconds between flashes
const PULSE_RISE = 0.06; // s
const PULSE_FALL = 0.24; // s

export function createWeather(seed = 11) {
  const rng = seeded(seed);
  let t = 0;
  // Wind.
  let dir = rng() < 0.5 ? -1 : 1;
  let slope = 0;
  let target = 0;
  let nextChange = 0;
  let gust = 0;
  let gustTarget = 0;
  let nextGust = 4 + rng() * 6;
  // Spells.
  let spell = 0.9;
  let spellTarget = 0.9;
  let nextSpell = 12 + rng() * 18;
  // Lightning: pulses [start, peak] in time, ahead.
  let nextFlash = Infinity;
  const pulses = []; // { at, peak }
  let flash = 0;
  let flashX = 0.5;

  function scheduleFlash() {
    nextFlash = t + FLASH_GAP.min + rng() * (FLASH_GAP.max - FLASH_GAP.min);
  }

  return {
    /**
     * Advances by `dt` seconds. `wind`: 0–1 (the user's setting); `lightning`: whether distant
     * lightning may come (its switch, and nothing held still).
     */
    step(dt, { wind = 0.3, lightning = false } = {}) {
      if (!(dt > 0)) return;
      t += dt;
      const w = Math.min(1, Math.max(0, wind));

      // The wind: a new target now and then; now and then it turns round (slowly, through calm).
      if (t >= nextChange) {
        if (rng() < 0.1) dir = -dir;
        target = dir * w * MAX_SLOPE * (0.35 + 0.65 * rng());
        nextChange = t + 6 + rng() * 9;
      }
      if (t >= nextGust) {
        gustTarget = dir * w * MAX_GUST * (0.45 + 0.55 * rng());
        nextGust = t + 7 + rng() * 13;
      }
      // Gusts swell over a second or two and die away over a few.
      gust += (gustTarget - gust) * Math.min(1, dt * 0.8);
      gustTarget *= Math.exp(-dt / 3);
      slope += (target - slope) * Math.min(1, dt / 4);

      // Spells: mostly steady; a heavier spell or a lull now and then.
      if (t >= nextSpell) {
        const r = rng();
        if (r < 0.22) spellTarget = 1.22 + rng() * 0.18; // a heavier spell
        else if (r < 0.36) spellTarget = 0.62 + rng() * 0.14; // a lull
        else spellTarget = 0.85 + rng() * 0.2;
        nextSpell = t + (spellTarget > 1.1 ? 14 + rng() * 22 : 18 + rng() * 30);
      }
      spell += (spellTarget - spell) * Math.min(1, dt / 7);

      // Distant lightning: scheduled only while it may come; switched off, it's forgotten.
      if (!lightning) {
        nextFlash = Infinity;
        pulses.length = 0;
        flash = 0;
      } else {
        if (nextFlash === Infinity) scheduleFlash();
        if (t >= nextFlash) {
          flashX = 0.15 + rng() * 0.7;
          pulses.push({ at: t, peak: 0.6 + rng() * 0.4 });
          if (rng() < 0.6) pulses.push({ at: t + 0.13 + rng() * 0.14, peak: 0.3 + rng() * 0.35 });
          scheduleFlash();
        }
        flash = 0;
        for (let i = pulses.length - 1; i >= 0; i -= 1) {
          const age = t - pulses[i].at;
          if (age < 0) continue;
          if (age > PULSE_RISE + PULSE_FALL) {
            pulses.splice(i, 1);
            continue;
          }
          const k = age < PULSE_RISE ? age / PULSE_RISE : 1 - (age - PULSE_RISE) / PULSE_FALL;
          flash = Math.max(flash, pulses[i].peak * k);
        }
      }
    },
    get slope() {
      return slope + gust;
    },
    get spell() {
      return spell;
    },
    get flash() {
      return flash;
    },
    get flashX() {
      return flashX;
    },
    /** For tests: the seconds until the next flash (Infinity: none due). */
    get nextFlashIn() {
      return nextFlash - t;
    },
  };
}
