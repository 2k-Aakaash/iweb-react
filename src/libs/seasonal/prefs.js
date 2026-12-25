// The Seasonal Engine's settings: one stored pref (libs/prefs/storedPref.js), kept in iWebDB with
// a localStorage copy for the first frame, and included in backups.
//
//   { v: 1,
//     mode: 'auto' | 'manual' | 'off',
//     manual: experience id          (what Manual shows)
//     region: 'auto' | region id     (the seasonal calendar: regions.js)
//     animations, interactions, soundscapes: booleans
//     island: boolean                (what's on shows in the Dynamic Island)
//     quality: 'auto' | 'low' | 'balanced' | 'high' | 'ultra'   (for every effect)
//     experiences: { [id]: { enabled?, on?, …its own settings } }
//     snoozed: { [id]: 'YYYY-MM-DD' }  an occurrence turned off by hand (this year's Christmas):
//                                      it comes back with the next one }
//
// Never the falling snow, or anything else that's made again on start. The snow's own settings
// and the snowman are the snow effect's (libs/winter/prefs.js).
//
// Every field is checked on its own: a broken or unknown value takes its default and the rest
// is kept. Older versions are brought up to date by MIGRATIONS; a newer one (a backup from a
// later iWeb) keeps what this version understands.

import { createStoredPref } from '../prefs/storedPref.js';
import { fromISO, toISO } from './calendar.js';

export const SEASONAL_VERSION = 1;

export const MODES = [
  { id: 'auto', label: 'Automatic' },
  { id: 'manual', label: 'Manual' },
  { id: 'off', label: 'Off' },
];

export const QUALITIES = [
  { id: 'auto', label: 'Automatic' },
  { id: 'low', label: 'Low' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'high', label: 'High' },
  { id: 'ultra', label: 'Ultra' },
];

export const SEASONAL_DEFAULTS = Object.freeze({
  v: SEASONAL_VERSION,
  mode: 'auto',
  manual: 'christmas',
  region: 'auto',
  animations: true,
  interactions: true,
  soundscapes: true,
  island: true,
  quality: 'auto',
  experiences: Object.freeze({}),
  snoozed: Object.freeze({}),
});

const ID = /^[a-z][a-z0-9-]{1,40}$/;
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const bool = (v, d) => (typeof v === 'boolean' ? v : d);
const oneOf = (v, list, d) => (list.some((x) => x.id === v) ? v : d);

// Each step takes a version-n settings object and returns version n + 1.
export const MIGRATIONS = {
  // 0: before versions were written (no such settings were ever saved; kept as the pattern).
  0: (v) => ({ ...v, v: 1 }),
};

/** An experience's own settings: up to 16 simple values (booleans, short strings, numbers). */
function cleanOwn(v) {
  if (!isObject(v)) return null;
  const out = {};
  for (const [k, x] of Object.entries(v).slice(0, 16)) {
    if (!/^[a-zA-Z][a-zA-Z0-9]{0,30}$/.test(k)) continue;
    if (typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x)) || (typeof x === 'string' && x.length <= 40)) out[k] = x;
  }
  return out;
}

/** Valid settings from anything (each unknown or broken field takes its default). */
export function normalizeSeasonal(raw) {
  if (!isObject(raw)) return null;
  let v = raw;
  let version = Number.isInteger(v.v) ? v.v : 0;
  while (version < SEASONAL_VERSION && MIGRATIONS[version]) {
    v = MIGRATIONS[version](v);
    version += 1;
  }
  const d = SEASONAL_DEFAULTS;
  const experiences = {};
  if (isObject(v.experiences)) {
    for (const [id, own] of Object.entries(v.experiences).slice(0, 32)) {
      const clean = ID.test(id) && cleanOwn(own);
      if (clean) experiences[id] = clean;
    }
  }
  const snoozed = {};
  if (isObject(v.snoozed)) {
    for (const [id, key] of Object.entries(v.snoozed).slice(0, 32)) {
      const date = fromISO(key);
      if (ID.test(id) && date) snoozed[id] = toISO(date);
    }
  }
  return {
    v: SEASONAL_VERSION,
    mode: oneOf(v.mode, MODES, d.mode),
    manual: typeof v.manual === 'string' && ID.test(v.manual) ? v.manual : d.manual,
    region: typeof v.region === 'string' && (v.region === 'auto' || ID.test(v.region)) ? v.region : d.region,
    animations: bool(v.animations, d.animations),
    interactions: bool(v.interactions, d.interactions),
    soundscapes: bool(v.soundscapes, d.soundscapes),
    island: bool(v.island, d.island),
    quality: oneOf(v.quality, QUALITIES, d.quality),
    experiences,
    snoozed,
  };
}

export const seasonalPref = createStoredPref({
  key: 'seasonal_settings',
  mirrorKey: 'iweb:seasonal',
  fallback: normalizeSeasonal(SEASONAL_DEFAULTS),
  normalize: normalizeSeasonal,
});

/** Changes some settings. */
export const setSeasonal = (patch) => seasonalPref.set((cur) => ({ ...cur, ...patch }));

/** Changes experience `id`'s own settings ({ enabled }, { lights }, …). */
export const setExperience = (id, patch) => seasonalPref.set((cur) => ({
  ...cur,
  experiences: { ...cur.experiences, [id]: { ...cur.experiences[id], ...patch } },
}));
