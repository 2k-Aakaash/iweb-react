// Interface sounds a theme brings (tokens.json "sounds"): windows, panels, menus, switches,
// alerts and notifications. iWeb itself has none, so nothing plays without a theme that has
// them, or with Settings → Appearance → Theme Sounds off. The user can put their own file in
// place of any of them (ownSounds.js).
//
// What was done on the page is heard in uiSoundEvents.js; windows, panels, alerts and
// notifications report themselves. One action often asks for several (a click, then the window
// it opens), so requests gather for a moment and the one that says most is played.
//
// One AudioContext for all of them, created on the first sound (after the user has clicked
// or typed, as browsers require; a sound before that is skipped). Each sound is decoded once.
import { createStoredPref, toBoolean } from '../prefs/storedPref.js';
import { focusPref } from '../controlcenter/ccPrefs.js';
import { createOverrides } from './overrides.js';

// From the least to the most telling: of two at once, the later one in this list is played.
export const SOUND_EVENTS = Object.freeze([
  'move', 'select', 'back', 'switchOff', 'switchOn', 'panelClose', 'panelOpen',
  'minimize', 'close', 'open', 'notification', 'alert', 'error',
]);
const rank = (event) => SOUND_EVENTS.indexOf(event);

const GATHER_MS = 20; // how long requests gather: too short to hear
const SAME_ACTION_MS = 300; // a sound this soon after another belongs to the same action
const MOVE_EVERY_MS = 85; // at most about 12 a second
const INPUT_MS = 1000; // in Focus: how long after a click or key a sound still answers it
const LEVEL = { move: 0.5 };

export const themeSoundsPref = createStoredPref({
  key: 'theme_sounds',
  mirrorKey: 'iweb:themeSounds',
  fallback: true,
  normalize: toBoolean,
});

/** 0 to 1. */
export const themeVolumePref = createStoredPref({
  key: 'theme_sound_volume',
  mirrorKey: 'iweb:themeSoundVolume',
  fallback: 0.6,
  normalize: (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : null),
  debounceMs: 300,
});

/** event -> blob: URL of the active theme's sound (set by engine.js). */
export const themedSounds = createOverrides();
/** event -> blob: URL of the user's own sound for it (set by ownSounds.js). */
export const ownSounds = createOverrides();

/** Only a theme with sounds makes any, the user's own included. */
const hasSounds = () => Object.keys(themedSounds.all()).length > 0;
const urlFor = (event) => (hasSounds() ? ownSounds.get(event) || themedSounds.get(event) : undefined);

let ctx = null;
const buffers = new Map(); // url -> Promise<AudioBuffer | null>

function context() {
  if (ctx) return ctx;
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return null;
  ctx = new AC({ latencyHint: 'interactive' });
  return ctx;
}

function decode(url) {
  if (!buffers.has(url)) {
    buffers.set(url, fetch(url)
      .then((r) => r.arrayBuffer())
      .then((data) => context()?.decodeAudioData(data))
      .catch(() => null));
  }
  return buffers.get(url);
}

/** Forgets decoded sounds (the theme changed; its URLs are revoked). */
export function resetSounds() {
  buffers.clear();
}

/** Length in seconds of an audio file's bytes, or null when the browser can't play it. */
export async function soundLength(bytes) {
  const buffer = await context()?.decodeAudioData(bytes).catch(() => null);
  return buffer ? buffer.duration : null;
}

let lastInput = -Infinity;
/** The user clicked or pressed a key. The first time, the sounds are made ready. */
export function noteInput() {
  const first = lastInput === -Infinity;
  lastInput = performance.now();
  if (first && hasSounds() && themeSoundsPref.get()) SOUND_EVENTS.map(urlFor).filter(Boolean).forEach(decode);
}

let playing = null; // { event, at, gain } of the newest sound

function start(event, url, at) {
  const ac = context();
  if (!ac) return;
  if (ac.state === 'suspended') ac.resume().catch(() => {});
  const entry = { event, at, gain: null };
  playing = entry;
  decode(url).then((buffer) => {
    if (!buffer || playing !== entry || urlFor(event) !== url) return;
    const source = ac.createBufferSource();
    const gain = ac.createGain();
    gain.gain.value = themeVolumePref.get() * (LEVEL[event] ?? 1);
    source.buffer = buffer;
    source.connect(gain).connect(ac.destination);
    source.start();
    entry.gain = gain;
  });
}

/** Ends a sound that a more telling one of the same action replaces, without a click. */
function fade({ gain }) {
  if (!gain) return;
  const t = ctx.currentTime;
  gain.gain.setValueAtTime(gain.gain.value, t);
  gain.gain.linearRampToValueAtTime(0, t + 0.03);
}

let pending = null;
let lastMove = -Infinity;

function flush() {
  const event = pending;
  pending = null;
  const url = urlFor(event);
  if (!url) return;
  const now = performance.now();
  if (playing && now - playing.at < SAME_ACTION_MS && playing.event !== 'move') {
    if (rank(event) < rank(playing.event)) return;
    fade(playing);
  }
  start(event, url, now);
}

/** Plays the sound for `event`, if there is one and theme sounds are on. */
export function playUiSound(event) {
  if (!urlFor(event) || !themeSoundsPref.get() || !themeVolumePref.get()) return;
  // Browsers only allow sound once the user has interacted with the page.
  if (typeof navigator !== 'undefined' && navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  const now = performance.now();
  // Focus: only what answers a click or a key.
  if (focusPref.get() && (event === 'move' || event === 'notification' || now - lastInput > INPUT_MS)) return;
  if (event === 'move') {
    if (now - lastMove < MOVE_EVERY_MS) return;
    lastMove = now;
  }
  if (pending) {
    if (rank(event) > rank(pending)) pending = event;
    return;
  }
  pending = event;
  setTimeout(flush, GATHER_MS);
}

/** Plays one in Settings, whatever else is going on. */
export function previewUiSound(event) {
  const url = urlFor(event);
  if (!url) return;
  if (playing) fade(playing);
  start(event, url, performance.now());
}

/** For tests. */
export function _resetSounds() {
  buffers.clear();
  ctx = null;
  playing = null;
  pending = null;
  lastInput = -Infinity;
  lastMove = -Infinity;
}
