// The rain as an effect of the Seasonal Engine: what the experiences that are on ask of it,
// turned into its engine's config. Pure (tested in rain.test.js); the rain itself is fetched only
// when an experience needs it (components/rain/rainEffect.js).
//
// It draws these effects, in one canvas and one loop:
//   rainfall           the falling rain, slanted by a wind that shifts and gusts gently, and now
//                      and then a heavier spell
//   overcast           a soft, darker sky over the wallpaper, with clouds drifting in it
//   drops-on-glass     a few raindrops gathering on the glass near the edges of the screen; now
//                      and then one runs down
//   distant-lightning  now and then, a faint flicker in the clouds (only with its own switch,
//                      which is off by default, and never while anything is held still)
// It offers no interactions. Each effect also has the user's own switch in the rain's settings
// (prefs.js), except the rainfall itself.

import { RAIN_DEFAULTS } from './prefs.js';

export const RAIN_EFFECTS = ['rainfall', 'overcast', 'drops-on-glass', 'distant-lightning'];

// What the rain needs from the shared frame budget (libs/seasonal/budget.js): the frames a second
// it's drawn at, at each quality level (quality.js's profiles use these), and the highest level
// Automatic may take it to (Ultra only when chosen).
export const RAIN_FRAME_RATES = Object.freeze({ low: 24, balanced: 30, high: 30, ultra: 60 });
export const RAIN_AUTO_CEILING = 'high';

const clamp01 = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 1));

/**
 * `context` (from the Seasonal Engine): { effects, interactions, visual, level, quality,
 * animations, settings (rain_settings) }. Returns plain data:
 *   quality     the Seasonal Engine's ('auto', or a level the user chose)
 *   intensity   'drizzle' | 'light' | 'moderate' | 'heavy' (the user's)
 *   wind        0–1 (the user's)
 *   paused      the user paused it: it holds still
 *   rain        how much of the rainfall falls, 0–1 (0: no rainfall asked for). An experience
 *               settling in (a lower level) rains more lightly
 *   overcast    how dark the overcast sky is, 0–1 (0: none)
 *   drops       raindrops on the glass
 *   lightning   distant lightning (it also needs animations)
 *   animations  anything may move: the user's Seasonal animations and the system's Reduce Motion
 */
export function rainConfig({ effects = [], level = 1, quality = 'auto', animations = true, settings = null }) {
  const s = { ...RAIN_DEFAULTS, ...settings };
  const lvl = clamp01(level);
  return {
    quality,
    intensity: s.intensity,
    wind: s.wind / 100,
    paused: Boolean(s.paused),
    rain: effects.includes('rainfall') ? 0.6 + 0.4 * lvl : 0,
    overcast: effects.includes('overcast') && s.overcast ? 0.65 + 0.35 * lvl : 0,
    drops: effects.includes('drops-on-glass') && Boolean(s.drops),
    lightning: effects.includes('distant-lightning') && Boolean(s.lightning),
    animations: Boolean(animations),
  };
}
