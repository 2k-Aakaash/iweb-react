// iWeb's Seasonal Engine: the one instance, with the experiences and effects iWeb ships with,
// and what the homepage reads from it.
//
// Loaded with the page: this file, the engine and its data (a few kB, no dependencies). The
// effects' code (the snow's engine, WebGL renderer and physics; the rain's engine and WebGL
// renderer) and each experience's own module (Christmas's lights) are fetched only while
// something that's on needs them.
//
//   seasonal          the engine (engine.js): seasonal.start() once the desktop is idle
//                     (SeasonalHost), seasonal.preview(id), dismiss(), restore(fallback)
//   useSeasonal()     its state, for components (re-renders when it changes)
//   greetingFor, islandInfo, activeProviders   what the homepage shows from that state
//   turnSeasonalOff, turnSeasonalOn            the switch on the island and in Control Center
//
// This is the one place that names iWeb's own experiences and effects (it registers them).
// Components go by what's registered and what's on, never by name; an effect's own controls
// are registered beside it, by its id, in components/seasonal (homeParts, controlParts,
// settingsParts).

import { useSyncExternalStore } from 'react';
import { createEffectRegistry, createExperienceRegistry } from './registry.js';
import { createSeasonalEngine } from './engine.js';
import { createBudget } from './budget.js';
import { ownerCost } from './frames.js';
import { registerExperiences } from './experiences/index.js';
import { addDays, compareDates, fromISO, nextOccurrence, occurrenceOn, toISO } from './calendar.js';
import { seasonContext } from './regions.js';
import { SEASONAL_DEFAULTS, normalizeSeasonal, seasonalPref, setExperience, setSeasonal } from './prefs.js';
import { SNOW_AUTO_CEILING, SNOW_EFFECTS, SNOW_FRAME_RATES, SNOW_INTERACTIONS, snowConfig } from '../winter/effectConfig.js';
import { setWinter, winterPref } from '../winter/prefs.js';
import { RAIN_AUTO_CEILING, RAIN_EFFECTS, RAIN_FRAME_RATES, rainConfig } from '../rain/effectConfig.js';
import { rainPref } from '../rain/prefs.js';
import { holidayRegionPref } from '../calendar/calendarPrefs.js';
import { cachedWeather, isFallbackPlace, savedCity } from '../weather/weatherData.js';
import { notifyOnce } from '../notifications/notifications.js';
import { ATMOSPHERE_SCENE_EVENT } from '../ambience/store.js';

export const WINTER_WONDERLAND = 'winter-wonderland';
// What turning seasonal experiences on brings when the calendar has nothing on today.
const TURN_ON_FALLBACK = WINTER_WONDERLAND;

// ── What iWeb has ──
export const seasonalExperiences = createExperienceRegistry();
export const seasonalEffects = createEffectRegistry();

registerExperiences(seasonalExperiences, {
  christmas: () => import('../../components/seasonal/christmas/module.js'),
});

seasonalEffects.register({
  id: 'snow',
  name: 'Snow',
  provides: SNOW_EFFECTS,
  interactions: SNOW_INTERACTIONS,
  frameRates: SNOW_FRAME_RATES, // it draws with WebGL, or Canvas 2D where WebGL isn't available
  autoCeiling: SNOW_AUTO_CEILING,
  settings: winterPref, // the snow's own settings (Settings → Seasons → Snow)
  load: () => import('../../components/winter/snowEffect.js'),
  configure: snowConfig,
});

seasonalEffects.register({
  id: 'rain',
  name: 'Rain',
  provides: RAIN_EFFECTS,
  frameRates: RAIN_FRAME_RATES, // it draws with WebGL, or Canvas 2D where WebGL isn't available
  autoCeiling: RAIN_AUTO_CEILING,
  settings: rainPref, // the rain's own settings (Settings → Seasons → Rain)
  load: () => import('../../components/rain/rainEffect.js'),
  configure: rainConfig,
});

// ── The frame budget every effect shares (budget.js) ──
export const seasonalBudget = createBudget({
  requirements: (owner) => seasonalEffects.get(owner),
  cost: ownerCost,
});

// ── The user's choices ──
// Winter Wonderland's switch stays the snow's own setting (winter_settings.enabled, as in 3.5),
// so turning it on or off anywhere is the same switch.
const prefs = {
  get() {
    const p = seasonalPref.get();
    const own = p.experiences[WINTER_WONDERLAND] || {};
    return { ...p, experiences: { ...p.experiences, [WINTER_WONDERLAND]: { ...own, on: Boolean(winterPref.get().enabled) } } };
  },
  subscribe(fn) {
    const stops = [seasonalPref.subscribe(fn), winterPref.subscribe(fn), holidayRegionPref.subscribe(fn)];
    return () => stops.forEach((stop) => stop());
  },
  set: (patch) => setSeasonal(patch),
  setOn: (id, on) => (id === WINTER_WONDERLAND ? setWinter({ enabled: Boolean(on) }) : setExperience(id, { on: Boolean(on) })),
};

/** Switches an experience the user turns on by hand (schedule 'manual') on or off. */
export const setExperienceOn = (id, on) => prefs.setOn(id, on);
/** Whether the user has an experience switched on by hand. */
export const experienceOn = (id) => Boolean(prefs.get().experiences[id]?.on);
/** The same, re-rendering when it changes (Settings' switch). */
export const useExperienceOn = (id) => useSyncExternalStore(prefs.subscribe, () => experienceOn(id), () => experienceOn(id));

// What the automatic region goes by: only what the user has told iWeb (regions.js), most
// deliberate first. A city searched in the Weather widget says where they are; a holiday country
// chosen in Calendar says which country's year they keep; the Weather widget's own current
// location (from the browser or the network) is the last resort, and never its stand-in, New
// York, used when no location could be found. A Weather place comes with its country when the
// lookup gave one, so it's read the same way as that country (regions.js: detectRegion).
function signals() {
  const city = savedCity();
  if (city) return { latitude: city.lat, longitude: city.lon, country: city.country, from: { kind: 'city', label: city.name } };
  const country = holidayRegionPref.get();
  if (typeof country === 'string' && /^[A-Z]{2}$/.test(country)) return { country, from: { kind: 'holidays', label: country } };
  const place = cachedWeather()?.place;
  if (place && !isFallbackPlace(place)) {
    return { latitude: Number(place.lat), longitude: Number(place.lon), country: place.country, from: { kind: 'location', label: place.name } };
  }
  return {};
}

export const seasonal = createSeasonalEngine({
  registry: seasonalExperiences,
  effects: seasonalEffects,
  prefs,
  signals,
  services: { budget: seasonalBudget },
});
seasonal.evaluate('load'); // what's on, for the first frame (nothing is loaded or started)

// ── Starting (SeasonalHost, once the desktop is idle) ──
// Two settings were the snow's own before 3.6 and are the Seasonal Engine's since (they're for
// every experience): its quality, and whether it shows in the Dynamic Island. On the first
// start, a choice made there carries over, once.
//
// "Never set in Seasons" can't be read from the saved row alone: any setting saves its defaults
// the first time something reads it (storedPref.js), and the Dynamic Island reads this one as
// the page mounts, before the engine starts. So a row that's only the defaults, with no
// localStorage copy (which only a change writes), still counts as never set.
const DEFAULTS_JSON = JSON.stringify(normalizeSeasonal(SEASONAL_DEFAULTS));
const startMirror = (() => {
  try {
    return typeof localStorage === 'undefined' ? undefined : JSON.parse(localStorage.getItem('iweb:seasonal'));
  } catch {
    return undefined; // unreadable: nothing to carry over
  }
})();

/**
 * What carries over from the snow's settings. `mirror`: the Seasons settings' localStorage copy
 * as the page loaded (null: none); `stored`: as saved (null: never); `winter`: the snow's
 * settings; `current`: the Seasons settings now. Only ever what the user hasn't set in Seasons.
 */
export function carriedOver({ mirror, stored, winter, current }) {
  const untouched = stored === null || JSON.stringify(stored) === DEFAULTS_JSON;
  const firstRun = mirror === null && untouched;
  const islandUnset = mirror ? typeof mirror.island !== 'boolean' : untouched;
  const patch = {};
  if (firstRun && winter.quality && winter.quality !== 'auto' && current.quality === 'auto') patch.quality = winter.quality;
  if (islandUnset && winter.island === false) patch.island = false;
  return patch;
}

/** Carries the snow's island and quality over, if they're to be (startSeasonal does it, once). */
export async function carryOver(mirror = startMirror) {
  if (mirror === undefined) return;
  const stored = await seasonalPref.getStored(); // null: never saved
  await winterPref.load();
  const patch = carriedOver({ mirror, stored, winter: winterPref.get(), current: seasonalPref.get() });
  if (Object.keys(patch).length) await setSeasonal(patch);
}

let starting = null;
/** Starts the Seasonal Engine (idempotent). */
export function startSeasonal() {
  if (!starting) {
    starting = carryOver()
      .catch((err) => console.warn('[seasonal] Couldn’t carry the snow’s settings over:', err))
      .then(() => {
        seasonal.start();
        seasonal.subscribe(suggestSoundscape);
        suggestSoundscape();
      });
  }
  return starting;
}

// ── Turning it all off and on (Control Center's switch, the island) ──
/** Turns off what's on now (engine.js: dismiss). */
export const turnSeasonalOff = () => seasonal.dismiss();
/** Turns seasonal experiences back on: today's, or else Winter Wonderland (engine.js: restore). */
export const turnSeasonalOn = () => seasonal.restore(TURN_ON_FALLBACK);
/** What turnSeasonalOn would bring (today's Christmas, or Winter Wonderland), for a switch's words. */
export const turnOnExperiences = () => seasonal.wouldRestore(TURN_ON_FALLBACK).map((id) => seasonalExperiences.get(id)).filter(Boolean);

// ── Soundscapes: offered, never played by themselves ──
/** Plays an experience's soundscape (Atmosphere's scene). Call it from a click. */
export const playSoundscape = (scene) => window.dispatchEvent(new CustomEvent(ATMOSPHERE_SCENE_EVENT, { detail: { sceneId: scene } }));

// Once per occurrence, when the calendar brings an experience with a soundscape: a
// notification offering it (its button plays it, as a click).
function suggestSoundscape() {
  const s = seasonal.getState();
  if (!s?.soundscape || !seasonalPref.get().soundscapes) return;
  const top = s.occasion || s.base;
  if (!top || top.source !== 'calendar' || !top.key) return;
  notifyOnce(`seasonal:soundscape:${top.id}:${top.key}`, {
    app: 'atmosphere',
    title: s.soundscape.title || top.name,
    body: s.soundscape.body || '',
    action: { event: ATMOSPHERE_SCENE_EVENT, detail: { sceneId: s.soundscape.scene } },
  });
}

// ── For components ──
const getState = () => seasonal.getState();
/** The Seasonal Engine's state (engine.js: publish), re-rendering when it changes. */
export const useSeasonal = () => useSyncExternalStore(seasonal.subscribe, getState, getState);

let budgetState = seasonalBudget.state();
seasonalBudget.subscribe(() => {
  budgetState = seasonalBudget.state();
});
const getBudget = () => budgetState;
/** The frame budget's seats and its recent changes (budget.js: state), re-rendering on change. */
export const useSeasonalBudget = () => useSyncExternalStore(seasonalBudget.subscribe, getBudget, getBudget);

/**
 * The ids of the effect providers drawing what's on now ('snow', 'rain'), in the order of the
 * effects asked for (the base's before the occasion's).
 */
export const activeProviders = (state) => seasonalEffects.plan(state?.effects || []).providers.map((p) => p.provider.id);

/** The experiences that use an effect provider (for "Used by Christmas and Winter Wonderland"). */
export function experiencesUsing(providerId) {
  const provides = seasonalEffects.get(providerId)?.provides || [];
  return seasonalExperiences.list().filter((e) => e.effects.some((x) => provides.includes(x)));
}

/** Today's greeting from what's on ('Merry Christmas'), or null. */
export const greetingFor = (state) => state?.greeting || null;

/**
 * What the Dynamic Island says about what's on, from the top experience that has anything for
 * it (the occasion's, else the base's): { id, title, icon, day, daysLeft, until, preview }, or
 * null. `day`: today's name ('Christmas Eve'); `daysLeft`: days until its countdown day, while
 * the calendar has it on and before that day (counted across the new year); `until`: the last
 * day the calendar has it on (ISO), or null.
 */
export function islandInfo(state) {
  const layer = [state?.occasion, state?.base].find((e) => e?.island);
  if (!layer) return null;
  return {
    id: layer.id,
    title: layer.island.title,
    icon: layer.island.icon,
    day: layer.day?.name ?? null,
    daysLeft: layer.countdown?.days ?? null,
    until: layer.source === 'calendar' ? layer.end : null,
    preview: layer.source === 'preview',
  };
}

/**
 * Where an experience with a calendar stands today: { on, snoozed, start, end } (on: today is
 * in an occurrence; snoozed: that occurrence was turned off by hand; start and end: today's
 * occurrence, or the next one, as ISO dates like the engine's state).
 */
export function calendarStatus(id, state, p = seasonalPref.get()) {
  const config = seasonalExperiences.get(id);
  const date = fromISO(state?.today);
  if (!config || config.schedule.type === 'manual' || !date) return null;
  const ctx = seasonContext(state.region?.id || 'north');
  const occ = occurrenceOn(config.schedule, date, ctx);
  const next = occ || nextOccurrence(config.schedule, date, ctx);
  return { on: Boolean(occ), snoozed: Boolean(occ && p.snoozed?.[id] === occ.key), start: next ? toISO(next.start) : null, end: next ? toISO(next.end) : null };
}

/**
 * When an experience with a calendar comes in a year: its occurrences in the year from today's
 * (or the next) one, in order, as ISO dates ([{ start, end }]). Two where the region's season
 * comes twice a year (the equatorial monsoons, East Africa's long and short rains); one for most.
 */
export function calendarWindows(id, state) {
  const config = seasonalExperiences.get(id);
  const date = fromISO(state?.today);
  if (!config || config.schedule.type === 'manual' || !date) return [];
  const ctx = seasonContext(state.region?.id || 'north');
  const first = occurrenceOn(config.schedule, date, ctx) || nextOccurrence(config.schedule, date, ctx);
  if (!first) return [];
  const last = addDays(first.start, 364);
  const out = [];
  for (let occ = first; occ && compareDates(occ.start, last) <= 0 && out.length < 4; occ = nextOccurrence(config.schedule, occ.end, ctx)) {
    out.push({ start: toISO(occ.start), end: toISO(occ.end) });
  }
  return out;
}

// Development: the engine owns the page's seasonal layers, WebGL context and timers, so an edit
// to it (or to an effect or decoration it loads) reloads the page, after the old engine has
// given everything back. Hot-swapping it would leave one engine running and the new one idle.
if (import.meta.hot) {
  import.meta.hot.dispose(() => seasonal.stop());
  import.meta.hot.accept(() => window.location.reload());
}

/** For tests and diagnostics (DEV): the engine, its registries and the frame budget. */
if (import.meta.env?.DEV && typeof window !== 'undefined') window.__iwebSeasonal = { seasonal, seasonalExperiences, seasonalEffects, seasonalBudget };
