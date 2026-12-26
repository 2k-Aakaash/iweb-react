// The rain's settings (Settings → Seasons → Rain, and Control Center's Seasons module). This
// file, status.js and effectConfig.js are all of the rain that loads with iWeb: the rain itself
// (engine.js and the rest of libs/rain) is fetched only when an experience that's on asks for it
// (the Seasonal Engine's rain effect, components/rain/rainEffect.js).
//
// A stored pref (libs/prefs/storedPref.js): kept in iWebDB with a localStorage copy for the first
// frame, and included in backups (backupService.js imports this module).

import { createStoredPref } from '../prefs/storedPref.js';

// Four, as the snow has (Control Center's segmented control has four places).
export const RAIN_INTENSITIES = [
  { id: 'drizzle', label: 'Drizzle' },
  { id: 'light', label: 'Light' },
  { id: 'moderate', label: 'Moderate' },
  { id: 'heavy', label: 'Heavy' },
];

export const RAIN_DEFAULTS = Object.freeze({
  paused: false, // the rain holds still where it is
  intensity: 'moderate', // how hard it rains (it still comes and goes: now and then a heavier spell)
  wind: 30, // 0–100: how far the wind slants the rain, and how gusty it is
  overcast: true, // a soft, darker sky over the wallpaper, with clouds drifting in it
  drops: true, // a few raindrops gathering on the glass near the edges of the screen
  lightning: false, // now and then, a faint flicker of distant lightning in the clouds
});

const pick = (v, list, fallback) => (list.some((x) => x.id === v) ? v : fallback);
const pct = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(100, Math.max(0, v))) : fallback);
const bool = (v, fallback) => (typeof v === 'boolean' ? v : fallback);

/** Valid settings from anything (each unknown or broken field takes its default), or null. */
export function normalizeRain(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const d = RAIN_DEFAULTS;
  return {
    paused: bool(v.paused, d.paused),
    intensity: pick(v.intensity, RAIN_INTENSITIES, d.intensity),
    wind: pct(v.wind, d.wind),
    overcast: bool(v.overcast, d.overcast),
    drops: bool(v.drops, d.drops),
    lightning: bool(v.lightning, d.lightning),
  };
}

export const rainPref = createStoredPref({
  key: 'rain_settings',
  mirrorKey: 'iweb:rain',
  fallback: { ...RAIN_DEFAULTS },
  normalize: normalizeRain,
  debounceMs: 400, // the wind slider: saved once it settles
});

/** Changes some settings. */
export const setRain = (patch) => rainPref.set((cur) => ({ ...cur, ...patch }));
