// The rain's quality profiles: how many drops fall at most (in heavy rain, on a 1440 × 900
// screen; a larger screen gets more, a smaller one fewer, so the rain looks as dense on both, and
// a heavy spell adds to it), how many cloud bands drift in the overcast sky, how many drops
// gather on the glass, the canvas's pixel ratio and the frame rate it's drawn at. Its level comes
// from the Seasonal Engine's shared frame budget (libs/seasonal/budget.js), which starts it where
// the device suits it and follows its measured frames; this module only says what each level
// means, for each renderer.
//
// Measured (PHASE_01_2_IMPLEMENTATION_REPORT.md): with WebGL, the rain's cost stayed flat from
// 300 drops to 3000, so its counts are chosen for the look; with Canvas 2D, it grew with the drops
// and with the pixels, so the fallback has fewer drops, at the screen's CSS pixels, and is never
// drawn at 60 frames a second (Ultra there is chosen by hand only, and holds 30).

import { RAIN_FRAME_RATES } from './effectConfig.js';

export const PROFILES = Object.freeze({
  low: Object.freeze({ id: 'low', drops: 420, clouds: 1, glass: 0, dpr: 1, fps: RAIN_FRAME_RATES.low }),
  balanced: Object.freeze({ id: 'balanced', drops: 760, clouds: 2, glass: 6, dpr: 1, fps: RAIN_FRAME_RATES.balanced }),
  high: Object.freeze({ id: 'high', drops: 1000, clouds: 2, glass: 10, dpr: 1.25, fps: RAIN_FRAME_RATES.high }),
  ultra: Object.freeze({ id: 'ultra', drops: 1300, clouds: 2, glass: 14, dpr: 1.5, fps: RAIN_FRAME_RATES.ultra }),
});
export const CANVAS_PROFILES = Object.freeze({
  low: Object.freeze({ id: 'low', drops: 260, clouds: 1, glass: 0, dpr: 1, fps: RAIN_FRAME_RATES.low }),
  balanced: Object.freeze({ id: 'balanced', drops: 480, clouds: 2, glass: 6, dpr: 1, fps: RAIN_FRAME_RATES.balanced }),
  high: Object.freeze({ id: 'high', drops: 640, clouds: 2, glass: 10, dpr: 1, fps: RAIN_FRAME_RATES.high }),
  ultra: Object.freeze({ id: 'ultra', drops: 760, clouds: 2, glass: 14, dpr: 1.25, fps: 30 }),
});
export const ORDER = ['low', 'balanced', 'high', 'ultra'];

/** A level's profile for a renderer ('webgl' or 'canvas'). */
export const profileOf = (kind, level) => {
  const table = kind === 'webgl' ? PROFILES : CANVAS_PROFILES;
  return table[level] ?? table.balanced;
};

// The share of a profile's drops each rainfall setting has, and of its drops on the glass.
export const INTENSITY = Object.freeze({ drizzle: 0.24, light: 0.42, moderate: 0.68, heavy: 1 });
const GLASS_SHARE = Object.freeze({ drizzle: 0.4, light: 0.6, moderate: 1, heavy: 1 });
export const MAX_SPELL = 1.4;
const MAX_AREA = 1.6; // a screen's area against 1440 × 900, at most

/** The most drops any setting can ask for, with either renderer: the typed arrays' size. */
export const MAX_DROPS = Math.ceil(Math.max(...ORDER.map((l) => Math.max(PROFILES[l].drops, CANVAS_PROFILES[l].drops))) * MAX_SPELL * MAX_AREA);
export const MAX_GLASS = Math.max(PROFILES.ultra.glass, CANVAS_PROFILES.ultra.glass);

/** A screen's area against 1440 × 900 (the drop counts are for that), within reason. */
export const areaFactor = (vw, vh) => Math.min(MAX_AREA, Math.max(0.5, (vw * vh) / (1440 * 900)));

/**
 * Where Automatic starts, from what the device tells us (pixel count and ratio, and whether
 * WebGL is there; never the user agent). Many device pixels mean a lot to fill every frame; no
 * WebGL means Canvas 2D, which costs more.
 */
export function initialProfile({ width, height, dpr = 1, webgl = true } = {}) {
  if (!webgl) return 'balanced';
  const devicePixels = width * height * dpr * dpr;
  if (devicePixels > 8.3e6) return 'balanced'; // beyond 4K's worth of pixels
  return 'high';
}

/** The pixel ratio the canvas is drawn at: the profile's cap, never above the screen's. */
export const canvasDpr = (kind, level, screenDpr = 1) => Math.max(1, Math.min(profileOf(kind, level).dpr, screenDpr || 1));

/** How many drops may gather on the glass: the profile's, for the rainfall setting. */
export const glassCount = (kind, level, intensity = 'moderate') => Math.round(profileOf(kind, level).glass * (GLASS_SHARE[intensity] ?? 1));

/** How many drops fall: the profile's, for the screen, the rainfall setting and the weather. */
export function dropCount(kind, level, { vw, vh, intensity = 'moderate', amount = 1, spell = 1 }) {
  const p = profileOf(kind, level);
  return Math.round(p.drops * areaFactor(vw, vh) * (INTENSITY[intensity] ?? INTENSITY.moderate) * Math.min(MAX_SPELL, Math.max(0, spell)) * Math.min(1, Math.max(0, amount)));
}
