// What the running winter scene tells the rest of iWeb (the Dynamic Island, the desktop
// controls, Settings): a small store the engine writes to only when something changes, so the
// UI re-renders on events (a snowman finished), never per frame.

import { useSyncExternalStore } from 'react';

const IDLE = Object.freeze({
  running: false,
  renderer: null, // 'webgl' | 'canvas'
  quality: null, // the profile in use
  stage: 'none', // 'none' | 'rolling' | 'base' | 'middle' | 'complete'
  balls: 0,
  snowman: null, // { x, top, bottom, dress } in CSS px, when complete
  reducedMotion: false,
});

let state = IDLE;
const listeners = new Set();

export const getWinterStatus = () => state;

export function setWinterStatus(patch) {
  let changed = false;
  for (const k of Object.keys(patch)) {
    if (JSON.stringify(state[k]) !== JSON.stringify(patch[k])) {
      changed = true;
      break;
    }
  }
  if (!changed) return;
  state = { ...state, ...patch };
  for (const fn of [...listeners]) fn();
}

export const resetWinterStatus = () => {
  state = IDLE;
  for (const fn of [...listeners]) fn();
};

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const useWinterStatus = () => useSyncExternalStore(subscribe, getWinterStatus, getWinterStatus);

// The desktop controls and the island act on the running scene through this (set by the
// engine while it runs; null otherwise).
let controller = null;
export const setWinterController = (c) => {
  controller = c;
};
export const winterController = () => controller;
