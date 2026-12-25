// The snow's settings and its saved world. This file (and status.js) is all of the snow that
// loads with iWeb: the engine (engine.js and the rest of libs/winter) is fetched only when an
// experience that's on asks for snow (the Seasonal Engine's snow effect,
// components/winter/snowEffect.js).
//
// Both are stored prefs (libs/prefs/storedPref.js): kept in iWebDB with a localStorage copy for
// the first frame, and included in backups.

import { createStoredPref } from '../prefs/storedPref.js';

export const INTENSITIES = [
  { id: 'light', label: 'Light' },
  { id: 'moderate', label: 'Moderate' },
  { id: 'heavy', label: 'Heavy' },
  { id: 'blizzard', label: 'Blizzard' },
];

export const QUALITIES = [
  { id: 'auto', label: 'Automatic' },
  { id: 'low', label: 'Low' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'high', label: 'High' },
  { id: 'ultra', label: 'Ultra' },
];

export const TERRAINS = [
  { id: 'auto', label: 'Follow the wallpaper' },
  { id: 'bottom', label: 'Along the bottom of the screen' },
];

export const WINTER_DEFAULTS = Object.freeze({
  enabled: false,
  paused: false,
  intensity: 'moderate',
  wind: 35, // 0–100
  accumulation: 50, // 0–100: how fast snow settles (0: it doesn't)
  depth: 60, // 0–100: how far back the snowfall reaches (size and speed spread, haze)
  foreground: true, // large, close flakes, out of focus, in front of everything
  interactiveSnow: true, // flakes part around the pointer
  cursorWind: true, // moving the pointer stirs a breeze
  rolling: true, // roll snowballs on the ground
  snowman: true, // stack snowballs into a snowman, decorate it
  throwing: true, // drag on the sky to throw snowballs
  quality: 'auto', // 3.5's; since 3.6 the Seasonal Engine's quality (carried over once, then unused)
  terrain: 'auto', // where snowballs roll: the wallpaper's ground, or the bottom of the screen
  sceneSnow: true, // snow settles on everything in the wallpaper (tops of hills, trees, figures)
  widgetSnow: true, // snow gathers on top of the Dock and widgets (and falls when touched)
  island: true, // 3.5's; since 3.6 the Seasonal Engine's island setting (carried over once, then unused)
});

const pick = (v, list, fallback) => (list.some((x) => x.id === v) ? v : fallback);
const pct = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(100, Math.max(0, v))) : fallback);
const bool = (v, fallback) => (typeof v === 'boolean' ? v : fallback);

/** Valid settings from anything (each unknown or broken field takes its default). */
export function normalizeWinter(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const d = WINTER_DEFAULTS;
  return {
    enabled: bool(v.enabled, d.enabled),
    paused: bool(v.paused, d.paused),
    intensity: pick(v.intensity, INTENSITIES, d.intensity),
    wind: pct(v.wind, d.wind),
    accumulation: pct(v.accumulation, d.accumulation),
    depth: pct(v.depth, d.depth),
    foreground: bool(v.foreground, d.foreground),
    interactiveSnow: bool(v.interactiveSnow, d.interactiveSnow),
    cursorWind: bool(v.cursorWind, d.cursorWind),
    rolling: bool(v.rolling, d.rolling),
    snowman: bool(v.snowman, d.snowman),
    throwing: bool(v.throwing, d.throwing),
    quality: pick(v.quality, QUALITIES, d.quality),
    terrain: pick(v.terrain, TERRAINS, d.terrain),
    sceneSnow: bool(v.sceneSnow, d.sceneSnow),
    widgetSnow: bool(v.widgetSnow, d.widgetSnow),
    island: bool(v.island, d.island),
  };
}

export const winterPref = createStoredPref({
  key: 'winter_settings',
  mirrorKey: 'iweb:winter',
  fallback: { ...WINTER_DEFAULTS },
  normalize: normalizeWinter,
  debounceMs: 400, // sliders: saved once they settle
});

/** Changes some settings. */
export const setWinter = (patch) => winterPref.set((cur) => ({ ...cur, ...patch }));

// ── The saved world ────────────────────────────────────────────────────────────────────────
// What is kept of a winter scene: the snowballs (and so the snowman), its accessories and the
// snow on the ground. Never the falling snow: that is made again on start.
//
//   { v: 1,
//     balls: [{ x, r, on, a }],   x: 0–1 across the screen; r: radius in scale units (scale 1 is
//                                 a 1440 × 900 screen); on: index of the ball it sits on, or -1;
//                                 a: rolled angle
//     dress: { eyes, nose, mouth, arms, scarf, hat },
//     snow: 'base64' | null,      the snow's depth along the ground (0–255 of the most it holds)
//     at: time saved }

export const WORLD_VERSION = 1;
export const MAX_BALLS = 8;
export const DRESS_KEYS = ['eyes', 'nose', 'mouth', 'arms', 'scarf', 'hat'];
export const EMPTY_DRESS = Object.freeze({ eyes: false, nose: false, mouth: false, arms: false, scarf: false, hat: false });
export const EMPTY_WORLD = Object.freeze({ v: WORLD_VERSION, balls: [], dress: EMPTY_DRESS, snow: null, at: 0 });

const B64 = /^[A-Za-z0-9+/]*={0,2}$/;

/** A valid saved world from anything; a broken or unknown one starts afresh. */
export function normalizeWorld(v) {
  if (!v || typeof v !== 'object' || v.v !== WORLD_VERSION) return { ...EMPTY_WORLD };
  const raw = Array.isArray(v.balls) ? v.balls.slice(0, MAX_BALLS) : [];
  const balls = [];
  for (const b of raw) {
    if (!b || typeof b !== 'object') continue;
    const x = Number(b.x);
    const r = Number(b.r);
    if (!Number.isFinite(x) || !Number.isFinite(r) || r < 4 || r > 140) continue;
    balls.push({ x: Math.min(1, Math.max(0, x)), r, on: Number.isInteger(b.on) ? b.on : -1, a: Number.isFinite(Number(b.a)) ? Number(b.a) % (Math.PI * 2) : 0 });
  }
  // A ball sits only on an earlier, larger ball (so stacks are acyclic and saved base first).
  balls.forEach((b, i) => {
    if (b.on < 0 || b.on >= i || balls[b.on].r <= b.r || balls.some((o, j) => j !== i && o.on === b.on && j < i)) b.on = -1;
  });
  const dress = { ...EMPTY_DRESS };
  if (v.dress && typeof v.dress === 'object') for (const k of DRESS_KEYS) dress[k] = v.dress[k] === true;
  const snow = typeof v.snow === 'string' && v.snow.length <= 2048 && B64.test(v.snow) ? v.snow : null;
  return { v: WORLD_VERSION, balls, dress, snow, at: Number.isFinite(v.at) ? v.at : 0 };
}

// Written through (the engine saves at most every 2 s, and when the page is hidden or closed).
export const worldPref = createStoredPref({
  key: 'winter_world',
  mirrorKey: 'iweb:winterWorld',
  fallback: { ...EMPTY_WORLD },
  normalize: normalizeWorld,
});

/**
 * The saved world, newest of iWebDB's copy and the localStorage copy (by its time): a save
 * made as the page closed may have reached only localStorage.
 */
export async function loadWorld() {
  let mirror;
  try {
    mirror = normalizeWorld(JSON.parse(localStorage.getItem('iweb:winterWorld')));
  } catch {
    mirror = null;
  }
  await worldPref.load();
  const stored = normalizeWorld(worldPref.get());
  if (mirror && mirror.at > stored.at) {
    worldPref.set(mirror);
    return mirror;
  }
  return stored;
}

// Changes made outside the engine (Settings → Seasons → Your Snow Scene's buttons, with the
// engine running or not). The engine listens and applies them to the live scene.
export const WINTER_COMMAND = 'winter:command';

function command(name, apply) {
  worldPref.set((w) => ({ ...apply(normalizeWorld(w)), at: Date.now() }));
  window.dispatchEvent(new CustomEvent(WINTER_COMMAND, { detail: { name } }));
}

export const clearSnow = () => command('clear-snow', (w) => ({ ...w, snow: null }));
export const removeSnowman = () => command('remove-snowman', (w) => ({ ...w, balls: [], dress: { ...EMPTY_DRESS } }));
export const resetWinter = () => command('reset', () => ({ ...EMPTY_WORLD, at: Date.now() }));
