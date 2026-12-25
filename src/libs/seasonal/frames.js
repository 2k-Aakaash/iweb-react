// One animation frame for every seasonal effect. Effects ask for their next frame here instead
// of calling requestAnimationFrame themselves, so however many are running (snow now; rain or
// falling leaves later), the browser is asked once per frame, and everything drawn in it shares
// the frame's timestamp. Nothing is asked for while nothing needs a frame: an effect that's
// idle (still snow, a hidden tab) simply doesn't ask.
//
// It also measures how long each frame's seasonal work takes, in all (frameStats, for
// diagnostics and performance measurements) and by owner (ownerCost: the frame budget's
// measure of which effect costs the most; budget.js).
//
// Followers (requestDrawnFrame): small effects that need an update now and then, not every
// frame, such as the twinkle of Christmas's Dock lights. They run in a frame that's being drawn
// anyway (one where the snow called markDrawn), so they don't make frames of their own: the
// screen is redrawn as often as the snow draws, not at the display's rate. With nothing drawing
// (snow off, paused or stalled), a follower gets a frame of its own after a while instead.

let raf = 0;
let nextId = 1;
const queue = new Map(); // id → { cb, owner }
const stats = { frames: 0, busyMs: 0, worstMs: 0, lastMs: 0 };
const owners = new Map(); // owner → { frames, busyMs, windowMs, windowStart, perSecond, lastAt }
const IDLE_MS = 2000; // an owner that hasn't drawn for this long costs nothing now
const followers = new Map(); // id → { cb, owner, due, timer, frame }: requestDrawnFrame
let drawnThisFrame = false;
let lastDrawnAt = -Infinity;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// Each owner's work, in milliseconds per second of time, over a smoothed one-second window.
function account(owner, ms, at) {
  let o = owners.get(owner);
  if (!o) {
    o = { frames: 0, busyMs: 0, windowMs: 0, windowStart: at, perSecond: 0, lastAt: at };
    owners.set(owner, o);
  }
  if (at - o.lastAt > IDLE_MS) {
    // Back from a pause: measure afresh rather than averaging the pause in.
    o.windowMs = 0;
    o.windowStart = at;
    o.perSecond = 0;
  }
  o.lastAt = at;
  o.frames += 1;
  o.busyMs += ms;
  o.windowMs += ms;
  const elapsed = at - o.windowStart;
  if (elapsed >= 1000) {
    const rate = (o.windowMs * 1000) / elapsed;
    o.perSecond = o.perSecond ? o.perSecond * 0.7 + rate * 0.3 : rate;
    o.windowMs = 0;
    o.windowStart = at;
  }
}

function call(cb, owner, time, t) {
  try {
    cb(time);
  } catch (err) {
    console.error('[seasonal] A frame callback failed:', err);
  }
  const t1 = now();
  account(owner, t1 - t, t1);
  return t1;
}

function run(time) {
  raf = 0;
  drawnThisFrame = false;
  const callbacks = [...queue.values()];
  queue.clear();
  const t0 = now();
  let t = t0;
  for (const { cb, owner } of callbacks) t = call(cb, owner, time, t);
  // Something was drawn in this frame: the followers that are due take their turn in it.
  if (drawnThisFrame && followers.size) {
    for (const [id, f] of [...followers]) {
      if (t < f.due || !followers.has(id)) continue;
      drop(id, f);
      t = call(f.cb, f.owner, time, t);
    }
  }
  drawnThisFrame = false;
  const ms = t - t0;
  stats.frames += 1;
  stats.busyMs += ms;
  stats.lastMs = ms;
  if (ms > stats.worstMs) stats.worstMs = ms;
}

/**
 * Like requestAnimationFrame: calls `cb(time)` in the next frame, its time counted to `owner`
 * (an effect's id). Returns an id for cancelFrame.
 */
export function requestFrame(cb, owner = 'seasonal') {
  const id = nextId;
  nextId += 1;
  queue.set(id, { cb, owner });
  if (!raf) raf = requestAnimationFrame(run);
  return id;
}

/** Like cancelAnimationFrame. With nothing left to draw, the frame request itself is withdrawn. */
export function cancelFrame(id) {
  queue.delete(id);
  if (!queue.size && raf) {
    cancelAnimationFrame(raf);
    raf = 0;
  }
}

/**
 * Marks the current frame as one that's drawn (the snow calls it when it renders), so the
 * followers that are due run in it.
 */
export function markDrawn() {
  drawnThisFrame = true;
  lastDrawnAt = now();
}

function drop(id, f) {
  followers.delete(id);
  clearTimeout(f.timer);
  if (f.frame) cancelFrame(f.frame);
}

/**
 * Calls `cb(time)` once, in the first drawn frame (markDrawn) at least `minIntervalMs` from now,
 * its time counted to `owner`. If no frame is drawn by then (nothing drawing, or the snow has
 * paused or stalled), it gets a frame of its own: after `minIntervalMs` when nothing has drawn
 * for `maxWaitMs`, otherwise after `maxWaitMs`. Returns an id for cancelDrawnFrame.
 */
export function requestDrawnFrame(cb, owner = 'seasonal', { minIntervalMs = 100, maxWaitMs = 250 } = {}) {
  const id = nextId;
  nextId += 1;
  const at = now();
  const f = { cb, owner, due: at + minIntervalMs - 1.5, timer: 0, frame: 0 };
  const waitMs = at - lastDrawnAt > maxWaitMs ? minIntervalMs : Math.max(minIntervalMs, maxWaitMs);
  f.timer = setTimeout(() => {
    f.timer = 0;
    if (!followers.has(id)) return;
    f.frame = requestFrame((time) => {
      f.frame = 0;
      if (!followers.has(id)) return;
      followers.delete(id);
      cb(time);
    }, owner);
  }, waitMs);
  followers.set(id, f);
  return id;
}

/** Withdraws a requestDrawnFrame, its fallback timer and frame with it. */
export function cancelDrawnFrame(id) {
  const f = followers.get(id);
  if (f) drop(id, f);
}

/**
 * How much frame time `owner`'s work takes: milliseconds per second. 0 when it hasn't drawn,
 * or hasn't for a couple of seconds (paused snow costs nothing, whatever it cost before).
 */
export function ownerCost(owner) {
  const o = owners.get(owner);
  if (!o || now() - o.lastAt > IDLE_MS) return 0;
  return o.perSecond;
}

/**
 * { frames, busyMs, worstMs, lastMs, pending, owners: { [owner]: { frames, busyMs, perSecond } } }:
 * seasonal work per frame since the last reset.
 */
export const frameStats = () => ({
  ...stats,
  pending: queue.size,
  following: followers.size,
  owners: Object.fromEntries([...owners].map(([k, o]) => [k, { frames: o.frames, busyMs: o.busyMs, perSecond: o.perSecond }])),
});
export function resetFrameStats() {
  stats.frames = 0;
  stats.busyMs = 0;
  stats.worstMs = 0;
  stats.lastMs = 0;
  owners.clear();
}
