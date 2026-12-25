// Quality profiles and the performance manager.
//
// A profile sets how many flakes fall (the GPU draws them all in one call: a flake costs a few
// dozen pixels of fill, so even the largest count is cheap; a few hundred is what it takes for
// snowfall to have depth instead of looking like stars), how many close, out-of-focus flakes
// drift in front of everything (moved on the CPU), the canvases' pixel ratio, and the frame
// rate the snow is drawn at. "Automatic" starts from what the device tells us (pixel count,
// pixel ratio, WebGL limits: never the user agent) and then follows measured frame times: it
// steps down when frames run long and, more cautiously, back up when there is plenty of room.

import { SNOW_AUTO_CEILING, SNOW_FRAME_RATES } from './effectConfig.js';

export const PROFILES = {
  low: { id: 'low', flakes: 180, foreground: 4, dpr: 1, fps: SNOW_FRAME_RATES.low },
  balanced: { id: 'balanced', flakes: 420, foreground: 6, dpr: 1.25, fps: SNOW_FRAME_RATES.balanced },
  high: { id: 'high', flakes: 700, foreground: 8, dpr: 1.5, fps: SNOW_FRAME_RATES.high },
  ultra: { id: 'ultra', flakes: 1100, foreground: 10, dpr: 2, fps: SNOW_FRAME_RATES.ultra },
};
export const ORDER = ['low', 'balanced', 'high', 'ultra'];
export const MAX_FLAKES = PROFILES.ultra.flakes;

/**
 * Where Automatic starts. `info`: { width, height, dpr, webgl, maxTexture }.
 * Many device pixels mean a lot of fill work; no WebGL means the Canvas 2D fallback.
 */
export function initialProfile({ width, height, dpr = 1, webgl = true, maxTexture = 4096 } = {}) {
  if (!webgl) return 'low';
  const devicePixels = width * height * dpr * dpr;
  if (maxTexture < 4096) return 'low';
  if (devicePixels > 8.3e6) return 'balanced'; // beyond 4K's worth of pixels
  return 'high';
}

/** The pixel ratio a canvas is drawn at: the profile's cap, never above the screen's. */
export const canvasDpr = (profile, screenDpr = 1) => Math.max(1, Math.min(PROFILES[profile].dpr, screenDpr || 1));

/** The play and front layers' (snowballs, the snowman, snow on the Dock): a little sharper. */
export const playDpr = (profile, screenDpr = 1) => Math.max(1, Math.min(PROFILES[profile].dpr + 0.25, 2, screenDpr || 1));

/** The most often the play layer is redrawn while something moves (fps). */
export const PLAY_FPS = 60;

/**
 * Follows frame times and says when Automatic should change profile.
 * `sample(ms)` takes the time between two drawn frames of the falling snow; it returns
 * 'down', 'up' or null.
 *
 * Running as a seasonal effect, the snow takes a seat in the Seasonal Engine's shared frame
 * budget instead (libs/seasonal/budget.js), which does the same for one effect and shares
 * the budget fairly between several. This is the snow on its own (tests, or no engine).
 */
export function createPerformanceManager({ profile = 'balanced', auto = true, ceiling = SNOW_AUTO_CEILING } = {}) {
  let current = profile;
  let slow = 0;
  let fast = 0;
  let avg = 0;
  let cooldown = 0;
  return {
    get profile() {
      return current;
    },
    get average() {
      return avg;
    },
    set(next) {
      current = next;
      slow = 0;
      fast = 0;
      cooldown = 60;
    },
    /** Automatic adapts the profile to how the frames keep up; a chosen quality stays put. */
    setAuto(on) {
      auto = Boolean(on);
      avg = 0;
      slow = 0;
      fast = 0;
    },
    get auto() {
      return auto;
    },
    sample(ms) {
      if (!auto || !(ms > 0) || ms > 1000) return null; // a hidden tab's gap isn't a slow frame
      const budget = 1000 / PROFILES[current].fps;
      avg = avg ? avg * 0.9 + ms * 0.1 : ms;
      if (cooldown > 0) {
        cooldown -= 1;
        return null;
      }
      // Frames well past their budget for ~2 s: step down.
      if (avg > budget * 1.6) slow += 1;
      else slow = Math.max(0, slow - 1);
      // Frames right on budget for ~20 s: step up (to the ceiling Automatic may reach).
      if (avg < budget * 1.15) fast += 1;
      else fast = 0;
      const i = ORDER.indexOf(current);
      if (slow > PROFILES[current].fps * 2 && i > 0) {
        this.set(ORDER[i - 1]);
        return 'down';
      }
      if (fast > PROFILES[current].fps * 20 && i < ORDER.indexOf(ceiling)) {
        this.set(ORDER[i + 1]);
        return 'up';
      }
      return null;
    },
  };
}
