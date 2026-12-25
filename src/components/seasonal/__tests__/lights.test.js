// The Dock lights' twinkle: each lit bulb's glow on a paused Web Animation, its time set now and
// then in frames the snow draws anyway (libs/seasonal/frames.js), and resting when it shouldn't
// move. A page just big enough for the lights: a Dock, and elements that keep their classes,
// children and animations.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDockLights } from '../christmas/lights.js';
import { cancelFrame, frameStats, markDrawn, requestFrame } from '../../../libs/seasonal/frames.js';

function element(tag, { animate = true } = {}) {
  const classes = new Set();
  const listeners = new Map();
  const e = {
    tagName: tag,
    children: [],
    hidden: false,
    offsetWidth: 0,
    animations: [],
    style: {
      setProperty(k, v) {
        this[k] = v;
      },
    },
    className: '',
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c) || e.className.split(' ').includes(c),
      toggle: (c, on = !classes.has(c)) => (on ? classes.add(c) : classes.delete(c), on),
    },
    get firstChild() {
      return e.children[0] ?? null;
    },
    set textContent(v) {
      e.children = [];
    },
    append: (...c) => e.children.push(...c),
    appendChild: (c) => (e.children.push(c), c),
    remove() {},
    setAttribute() {},
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type) => listeners.delete(type),
    fire: (type) => listeners.get(type)?.(),
    querySelector: () => null,
  };
  if (animate) {
    e.animate = (keyframes, options) => {
      const a = {
        keyframes,
        options,
        paused: false,
        cancelled: false,
        sets: 0,
        time: null,
        pause() {
          a.paused = true;
        },
        cancel() {
          a.cancelled = true;
        },
        get currentTime() {
          return a.time;
        },
        set currentTime(t) {
          a.sets += 1;
          a.time = t;
        },
      };
      e.animations.push(a);
      return a;
    };
  }
  return e;
}

function page({ animate = true } = {}) {
  const glass = element('div');
  glass.getBoundingClientRect = () => ({ left: 400, top: 820, width: 640, height: 68 });
  const dock = element('div');
  dock.querySelector = () => glass;
  const doc = {
    body: element('body'),
    createElement: (tag) => element(tag, { animate }),
    querySelector: (q) => (q === '[data-iw="dock"]' ? dock : null),
  };
  const win = {
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (t) => clearTimeout(t),
    setInterval: (fn, ms) => setInterval(fn, ms),
    clearInterval: (t) => clearInterval(t),
    getComputedStyle: () => ({ borderTopLeftRadius: '22px' }),
    addEventListener() {},
    removeEventListener() {},
    performance: { now: () => performance.now() },
  };
  return { doc, win, dock };
}

describe('the Dock lights’ twinkle', () => {
  let clock = 5e6; // only goes forward, like performance.now(), from test to test
  let pending;
  let asked;
  let snowIds;
  let drawn;
  let lights;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    clock += 1e5;
    pending = null;
    asked = 0;
    snowIds = [];
    drawn = new Set();
    vi.stubGlobal('requestAnimationFrame', (fn) => {
      asked += 1;
      pending = fn;
      return asked;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {
      pending = null;
    });
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
  });

  afterEach(() => {
    lights?.dispose();
    lights = null;
    for (const id of snowIds) cancelFrame(id);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // Snow drawing every 4th frame of a 100 Hz display (25 a second), as Christmas's does.
  const snow = () => {
    let n = 0;
    const draw = () => {
      n += 1;
      if (n % 4 === 0) {
        markDrawn();
        drawn.add(clock);
      }
      snowIds.push(requestFrame(draw, 'snow'));
    };
    snowIds.push(requestFrame(draw, 'snow'));
  };
  const run = (ms) => {
    for (let end = clock + ms; clock < end; ) {
      clock += 10;
      vi.advanceTimersByTime(10);
      const fn = pending;
      pending = null;
      fn?.(clock);
    }
  };
  const halos = () => lights.element.children.filter((c) => c.className === 'xl-bulb').map((b) => b.firstChild);
  const live = () => halos().flatMap((h) => h.animations).filter((a) => !a.cancelled);

  it('gives each lit bulb’s glow one paused animation, 0.38 to 1 and back', async () => {
    const { doc, win } = page();
    lights = createDockLights({ level: 0.5, doc, win });
    lights.activate(0);
    const { bulbs, lit } = lights.stats;
    expect(bulbs).toBeGreaterThan(10);
    expect(lit).toBe(Math.round(bulbs / 2));
    expect(live()).toHaveLength(lit);
    for (const a of live()) {
      expect(a.keyframes).toEqual([{ opacity: 0.38 }, { opacity: 1 }]);
      expect(a.options).toMatchObject({ iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
      expect(a.options.duration).toBeGreaterThanOrEqual(1300);
      expect(a.options.duration).toBeLessThanOrEqual(3000);
      expect(a.paused).toBe(true);
      expect(a.time).toBeGreaterThanOrEqual(clock);
    }
    // No inline opacity: that would repaint the glow each time.
    for (const h of halos()) expect(h.style.opacity).toBeUndefined();
    // The bulbs don't all keep the same time.
    expect(new Set(live().map((a) => a.time - clock)).size).toBeGreaterThan(3);
  });

  it('moves on about 8 times a second, in frames the snow draws, asking for none of its own', () => {
    const { doc, win } = page();
    snow();
    run(200);
    lights = createDockLights({ doc, win });
    lights.activate(0);
    const a = live()[0];
    const offset = a.time - clock;
    const before = a.sets;
    const askedBefore = asked;
    const at = [];
    let seen = a.sets;
    for (let i = 0; i < 100; i += 1) {
      run(10);
      if (a.sets !== seen) at.push(a.time - offset);
      seen = a.sets;
    }
    expect(a.sets - before).toBeGreaterThanOrEqual(7);
    expect(a.sets - before).toBeLessThanOrEqual(9);
    for (const t of at) expect(drawn.has(t)).toBe(true);
    expect(asked - askedBefore).toBe(100); // the snow's frames only
  });

  it('still twinkles with no snow, on frames of its own every 100 ms', () => {
    const { doc, win } = page();
    lights = createDockLights({ doc, win });
    lights.activate(0);
    const a = live()[0];
    const before = a.sets;
    run(1000);
    expect(a.sets - before).toBeGreaterThanOrEqual(8);
    expect(a.sets - before).toBeLessThanOrEqual(10);
  });

  it('rests when still (Animations off, Reduce Motion), and twinkles again when it may', () => {
    const { doc, win } = page();
    lights = createDockLights({ still: true, doc, win });
    lights.activate(0);
    expect(lights.stats.lit).toBeGreaterThan(0);
    expect(live()).toHaveLength(0);
    expect(frameStats().following).toBe(0);
    lights.set({ still: false });
    expect(live()).toHaveLength(lights.stats.lit);
    lights.set({ still: true });
    expect(live()).toHaveLength(0);
    expect(frameStats().following).toBe(0);
  });

  it('rests while it steps aside for the Dock’s magnifying icons', () => {
    const { doc, win, dock } = page();
    lights = createDockLights({ doc, win });
    lights.activate(0);
    expect(live().length).toBeGreaterThan(0);
    dock.fire('pointerenter');
    expect(live()).toHaveLength(0);
    expect(frameStats().following).toBe(0);
    dock.fire('pointerleave');
    run(300);
    expect(live()).toHaveLength(lights.stats.lit);
  });

  it('stops setting times while the tab is hidden, and picks up when it’s back', () => {
    const { doc, win } = page();
    lights = createDockLights({ doc, win });
    lights.activate(0);
    const a = live()[0];
    lights.pause();
    const sets = a.sets;
    run(1000);
    expect(a.sets).toBe(sets);
    expect(frameStats().following).toBe(0);
    lights.resume();
    expect(a.sets).toBe(sets + 1);
    expect(a.time).toBeGreaterThanOrEqual(clock);
  });

  it('puts the twinkle out when the lights go out, and leaves nothing behind', async () => {
    const { doc, win } = page();
    lights = createDockLights({ doc, win });
    lights.activate(0);
    const all = live();
    expect(all.length).toBeGreaterThan(0);
    const going = lights.deactivate(400);
    expect(live()).toHaveLength(0);
    expect(all.every((a) => a.cancelled)).toBe(true);
    run(500);
    await going;
    lights.activate(0);
    expect(live()).toHaveLength(lights.stats.lit);
    lights.dispose();
    expect(live()).toHaveLength(0);
    expect(frameStats().following).toBe(0);
  });

  it('stays still where Web Animations aren’t there', () => {
    const { doc, win } = page({ animate: false });
    lights = createDockLights({ doc, win });
    lights.activate(0);
    expect(lights.stats.lit).toBeGreaterThan(0);
    expect(lights.stats.twinkling).toBe(0);
    expect(frameStats().following).toBe(0);
  });
});
