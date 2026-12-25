// Christmas lights along the top of the Dock: a string of bulbs standing on its edge.
//
// A few dozen small elements styled in seasonal-christmas.css: no canvas, no SVG. Lighting up
// and going out are CSS transitions, staggered by a delay on each bulb: they come on from left
// to right and go out from right to left.
//
// The twinkle is each lit bulb's glow fading between 38% and 100%, on a paused Web Animation
// whose time is set about 8 times a second, in frames the snow draws anyway (requestDrawnFrame,
// libs/seasonal/frames.js). It used to be an endless CSS animation, which had the compositor
// redraw the page at the display's full rate (about 100 frames a second, against the snow's 25)
// and the page restyle every frame. Set this way, the page is redrawn only when the snow draws
// (docs/SEASONAL.md, "Performance, measured"). With no snow drawing, the twinkle gets a frame of
// its own every 100 ms.
//
// The string follows the Dock: a ResizeObserver watches it, and a check every 2 s confirms it's
// still there and where. While the pointer is over the Dock, the string steps aside, because
// the Dock's icons magnify up through it.
//
// How many bulbs are lit follows Christmas's level: some from 15 December, all of them on
// Christmas Eve and Christmas Day, half on Boxing Day. They're always the same ones (a shuffle
// seeded by the year), so more come on each day as Christmas nears.

import { seeded } from '../../../libs/ambience/random.js';
import { dockMagnificationPref, magnificationPx } from '../../../libs/dock/dockPrefs.js';
import { cancelDrawnFrame, requestDrawnFrame } from '../../../libs/seasonal/frames.js';

export const LIGHT_STYLES = ['colour', 'warm', 'off'];
const COLOURS = ['#ff4b4b', '#ffcf3a', '#36d97f', '#4aa8ff', '#ff7bd0', '#ff9a36'];
const WARM = ['#ffd49a', '#ffe4b8', '#ffc977'];
const SPACING = 26; // px between bulbs, for a Dock of the default size
const CHECK_MS = 2000;
const TWINKLE = [{ opacity: 0.38 }, { opacity: 1 }];
const TWINKLE_MS = 100; // the twinkle's time is set at most this often

function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/**
 * `style`: 'colour' | 'warm' | 'off'. `level` 0–1: how many are lit. `still`: no twinkle and no
 * sequence (Reduce Motion, or Seasonal animations off). `seed`: which bulbs are lit first.
 */
export function createDockLights({ style = 'colour', level = 1, still = false, seed = 1, doc = document, win = window } = {}) {
  const root = doc.createElement('div');
  root.className = 'xl-string';
  root.setAttribute('aria-hidden', 'true');
  root.hidden = true;
  root.classList.toggle('is-still', still);
  doc.body.appendChild(root);

  let dock = null;
  let glass = null;
  let bulbs = [];
  let order = [];
  let rect = null;
  let on = false; // lit: activated and not deactivated
  let aside = false;
  let paused = false;
  let disposed = false;
  let checkTimer = 0;
  let measureTimer = 0;
  let offTimer = 0;
  let tick = 0; // the twinkle's next turn (requestDrawnFrame)
  let timing = []; // each bulb's twinkle: { duration, offset } in ms
  const twinkles = new Map(); // lit bulb → its paused Web Animation
  const animates = typeof doc.createElement('i').animate === 'function';
  const clock = () => (win.performance?.now ? win.performance.now() : Date.now());
  const timers = new Set();
  const ro = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(() => measureSoon()) : null;

  const later = (fn, ms) => {
    const t = win.setTimeout(() => {
      timers.delete(t);
      if (!disposed) fn();
    }, ms);
    timers.add(t);
    return t;
  };
  const wait = (ms) => new Promise((resolve) => {
    const t = win.setTimeout(() => {
      timers.delete(t);
      resolve();
    }, ms);
    timers.add(t);
  });

  // ── The Dock: where it is, and the pointer over it ──
  function onEnter() {
    // With magnification off, its icons stay put: the lights can stay too.
    if (magnificationPx(100, dockMagnificationPref.get()) <= 0) return;
    aside = true;
    root.classList.add('is-aside');
    sync();
  }
  function onLeave() {
    aside = false;
    // Back once the Dock has settled from magnifying (it's wider while it does).
    later(() => {
      if (aside) return;
      rect = null;
      measure();
      root.classList.remove('is-aside');
      sync();
    }, 280);
  }
  function find() {
    const el = doc.querySelector('[data-iw="dock"]');
    if (el === dock) return;
    if (dock) {
      ro?.disconnect();
      dock.removeEventListener('pointerenter', onEnter);
      dock.removeEventListener('pointerleave', onLeave);
    }
    dock = el;
    glass = el ? el.querySelector('.glass-host') || el : null;
    rect = null;
    aside = false;
    root.classList.remove('is-aside');
    if (dock) {
      ro?.observe(glass);
      dock.addEventListener('pointerenter', onEnter);
      dock.addEventListener('pointerleave', onLeave);
    }
    sync();
  }

  function measureSoon() {
    if (aside || measureTimer || disposed) return; // magnifying: measured again when it's done
    measureTimer = later(() => {
      measureTimer = 0;
      measure();
    }, 120);
  }

  function measure() {
    if (disposed) return;
    find();
    const r = glass?.getBoundingClientRect();
    if (!r || r.width < 80 || r.height < 24 || style === 'off') {
      rect = null;
      show(false);
      return;
    }
    show(true);
    if (rect && rect.left === r.left && rect.top === r.top && rect.width === r.width && rect.height === r.height) return;
    rect = { left: r.left, top: r.top, width: r.width, height: r.height };
    const radius = parseFloat(win.getComputedStyle(glass).borderTopLeftRadius) || 0;
    const s = Math.min(1.3, Math.max(0.75, r.height / 68));
    // On the flat of the top edge, clear of the rounded corners.
    const inset = Math.min(r.width / 4, radius * 0.8 + 4 * s);
    const width = r.width - inset * 2;
    const h = 26 * s;
    root.style.left = `${r.left + inset}px`;
    root.style.top = `${r.top - h + 1.5}px`; // the wire lies on the edge
    root.style.width = `${width}px`;
    root.style.height = `${h}px`;
    root.style.setProperty('--s', s.toFixed(3));
    const count = Math.max(3, Math.round(width / (SPACING * s)));
    if (count !== bulbs.length) build(count);
  }

  function show(visible) {
    if (root.hidden !== visible) return;
    root.hidden = !visible;
    sync();
  }

  // ── The string: a wire lying along the Dock's top edge, the bulbs standing on it ──
  function wire() {
    const w = doc.createElement('i');
    w.className = 'xl-wire';
    return w;
  }

  function paint() {
    const colours = style === 'warm' ? WARM : COLOURS;
    bulbs.forEach((b, i) => b.style.setProperty('--c', colours[i % colours.length]));
  }

  function build(count) {
    const rng = seeded(seed);
    order = shuffle([...Array(count).keys()], rng);
    releaseAll();
    root.textContent = '';
    root.appendChild(wire());
    bulbs = [];
    timing = [];
    for (let i = 0; i < count; i += 1) {
      const b = doc.createElement('span');
      b.className = 'xl-bulb';
      b.style.left = `${(((i + 0.5) / count) * 100).toFixed(3)}%`;
      b.style.setProperty('--t', `${((rng() - 0.5) * 18).toFixed(1)}deg`);
      // 1.3–3 s each way, each bulb at its own point in it.
      timing.push({ duration: Math.round((1.3 + rng() * 1.7) * 100) * 10, offset: Math.round(rng() * 300) * 10 });
      const halo = doc.createElement('i');
      halo.className = 'xl-halo';
      const bulbGlass = doc.createElement('i');
      bulbGlass.className = 'xl-glass';
      b.append(halo, bulbGlass);
      root.appendChild(b);
      bulbs.push(b);
    }
    paint();
    void root.offsetWidth; // laid out unlit first, so the ones lit now fade in
    apply(0);
  }

  // Which are lit at this level: the first of the seeded order.
  function litSet() {
    const k = level > 0 ? Math.max(1, Math.round(Math.min(1, level) * bulbs.length)) : 0;
    return new Set(order.slice(0, k));
  }

  /** Lights (or puts out) the bulbs that should change, one after another. Returns how many. */
  function apply(stagger, reverse = false) {
    const lit = on ? litSet() : new Set();
    const changing = [];
    bulbs.forEach((b, i) => {
      if (lit.has(i) !== b.classList.contains('is-lit')) changing.push(i);
    });
    const seq = reverse ? changing.reverse() : changing;
    seq.forEach((i, rank) => bulbs[i].style.setProperty('--delay', `${Math.round(rank * stagger)}ms`));
    for (const i of seq) bulbs[i].classList.toggle('is-lit', lit.has(i));
    sync();
    return seq.length;
  }

  // ── The twinkle ──
  // Whether the lit bulbs twinkle: still (Animations off, Reduce Motion), out of the way, or
  // going out, they rest at the glow's own opacity (seasonal-christmas.css).
  const twinkling = () => animates && on && !still && !aside && !disposed;

  function release(b) {
    const a = twinkles.get(b);
    if (!a) return;
    a.cancel();
    twinkles.delete(b);
  }
  function releaseAll() {
    for (const a of twinkles.values()) a.cancel();
    twinkles.clear();
  }

  /** Each lit bulb's glow at `time`, on its own paused animation (no inline style, no repaint). */
  function update(time) {
    bulbs.forEach((b, i) => {
      if (!b.classList.contains('is-lit')) {
        release(b);
        return;
      }
      let a = twinkles.get(b);
      if (!a) {
        a = b.firstChild.animate(TWINKLE, { duration: timing[i].duration, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
        a.pause();
        twinkles.set(b, a);
      }
      a.currentTime = time + timing[i].offset;
    });
  }

  /** Starts, keeps or stops the twinkle to match the state; called whenever that changes. */
  function sync(time = clock()) {
    if (!twinkling()) {
      if (tick) cancelDrawnFrame(tick);
      tick = 0;
      releaseAll();
      return;
    }
    if (paused || root.hidden) {
      // A hidden tab or string: nothing to see, so nothing to set. Each glow keeps its value.
      if (tick) cancelDrawnFrame(tick);
      tick = 0;
      return;
    }
    update(time);
    if (!tick) tick = requestDrawnFrame(onTick, 'christmas-lights', { minIntervalMs: TWINKLE_MS });
  }
  function onTick(time) {
    tick = 0;
    sync(time);
  }

  function startChecks() {
    if (!checkTimer && !paused && !disposed) checkTimer = win.setInterval(measure, CHECK_MS);
  }
  function stopChecks() {
    win.clearInterval(checkTimer);
    checkTimer = 0;
  }

  const onResize = () => measureSoon();
  win.addEventListener('resize', onResize);
  measure();
  startChecks();

  return {
    get element() {
      return root;
    },
    get stats() {
      return { bulbs: bulbs.length, lit: bulbs.filter((b) => b.classList.contains('is-lit')).length, twinkling: twinkles.size, hidden: root.hidden, aside, on, style };
    },
    /** The string fades in and its bulbs light one by one; resolves after `duration` ms. */
    activate(duration = 1200) {
      on = true;
      if (offTimer) {
        // Back while it was going: it stays.
        win.clearTimeout(offTimer);
        timers.delete(offTimer);
        offTimer = 0;
      }
      measure();
      void root.offsetWidth;
      root.classList.add('is-on');
      const count = litSet().size;
      const stagger = still ? 0 : Math.min(110, Math.max(0, (duration - 450) / Math.max(1, count)));
      apply(stagger);
      return wait(still ? 0 : duration);
    },
    /** The bulbs go out one by one (in reverse), then the string fades; resolves when it's gone. */
    deactivate(duration = 1600) {
      on = false;
      const count = bulbs.filter((b) => b.classList.contains('is-lit')).length;
      const stagger = still ? 0 : Math.min(110, (duration * 0.6) / Math.max(1, count));
      apply(stagger, true);
      if (still) {
        root.classList.remove('is-on');
        return wait(0);
      }
      offTimer = later(() => {
        offTimer = 0;
        root.classList.remove('is-on');
      }, Math.max(0, duration - 500));
      return wait(duration);
    },
    /** New settings while it's up: { style, level, still }. */
    set(next = {}) {
      if (next.still !== undefined && Boolean(next.still) !== still) {
        still = Boolean(next.still);
        root.classList.toggle('is-still', still);
        sync();
      }
      if (next.style !== undefined && next.style !== style && LIGHT_STYLES.includes(next.style)) {
        style = next.style;
        paint();
        rect = null;
        measure();
      }
      if (next.level !== undefined && next.level !== level) {
        level = next.level;
        if (on) apply(still ? 0 : 140);
      }
    },
    pause() {
      paused = true;
      stopChecks();
      sync();
    },
    resume() {
      if (!paused) return;
      paused = false;
      measure();
      startChecks();
      sync();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      sync(); // stops the twinkle
      stopChecks();
      for (const t of timers) win.clearTimeout(t);
      timers.clear();
      ro?.disconnect();
      win.removeEventListener('resize', onResize);
      if (dock) {
        dock.removeEventListener('pointerenter', onEnter);
        dock.removeEventListener('pointerleave', onLeave);
      }
      root.remove();
      bulbs = [];
      dock = null;
      glass = null;
    },
  };
}
