// What the running rain tells the rest of iWeb (the Dynamic Island, Control Center, Settings): a
// small store the rain writes to only when something changes (it starts, its quality changes, it
// holds still), never per frame, so the UI re-renders on events only.

import { useSyncExternalStore } from 'react';

const IDLE = Object.freeze({
  running: false,
  renderer: null, // 'webgl', 'canvas' (Canvas 2D), or 'none' (neither could be had)
  // Why it isn't WebGL: 'unavailable' (none here, or it wouldn't work), 'shared' (another seasonal
  // effect's WebGL layer was still on the page as it started), 'lost' (the GPU dropped it); or null
  why: null,
  quality: null, // the profile in use (quality.js)
  still: false, // holding still: Reduce Motion, or Seasonal animations off
  paused: false, // the user paused it
});

let state = IDLE;
const listeners = new Set();
const emit = () => {
  for (const fn of [...listeners]) fn();
};

export const getRainStatus = () => state;

/** Changes some fields; listeners hear of it only if one actually changed. */
export function setRainStatus(patch) {
  if (!Object.keys(patch).some((k) => state[k] !== patch[k])) return;
  state = { ...state, ...patch };
  emit();
}

/** Back to idle (the rain was given back). */
export function resetRainStatus() {
  if (state === IDLE) return;
  state = IDLE;
  emit();
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const useRainStatus = () => useSyncExternalStore(subscribe, getRainStatus, getRainStatus);

/** What Settings says the rain draws with, and, when it isn't WebGL, why. */
export function rendererText({ renderer, why } = {}) {
  if (renderer === 'webgl') return 'Drawing with WebGL';
  if (renderer === 'canvas') {
    if (why === 'lost') return 'Drawing with Canvas (the GPU dropped WebGL)';
    if (why === 'shared') return 'Drawing with Canvas (WebGL was still in use as it started)';
    return 'Drawing with Canvas (no WebGL here)';
  }
  if (renderer === 'none') return 'Not drawing (neither WebGL nor Canvas 2D is available)';
  return '';
}
