// The rain's engine on a fake page: its canvas, its frames in the shared frame (driven by hand
// here), its seat in the frame budget, arriving and leaving, holding still, a hidden tab, and
// giving everything back. The page is injected (startRain's env), so nothing global is touched.
// The page has Canvas 2D only, unless it's given WebGL (a fake context, fakeGL.js).
import { describe, expect, it, vi } from 'vitest';
import { startRain } from '../engine.js';
import { RAIN_EFFECTS, RAIN_AUTO_CEILING, RAIN_FRAME_RATES, rainConfig } from '../effectConfig.js';
import { RAIN_DEFAULTS } from '../prefs.js';
import { getRainStatus, rendererText } from '../status.js';
import { GLOW_ALPHA } from '../sprites.js';
import { createBudget } from '../../seasonal/budget.js';
import { fakeGL } from './fakeGL.js';

// A 2D context that counts what's drawn.
function fakeContext() {
  const calls = {};
  const count = (name) => {
    calls[name] = (calls[name] || 0) + 1;
  };
  const gradient = () => ({ addColorStop() {} });
  const ctx = {
    calls,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    lineWidth: 1,
    lineCap: 'butt',
    strokeStyle: '',
    fillStyle: '',
    createLinearGradient: gradient,
    createRadialGradient: gradient,
  };
  for (const name of ['save', 'restore', 'translate', 'scale', 'setTransform', 'fillRect', 'clearRect', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'fill', 'arc', 'drawImage']) {
    ctx[name] = () => count(name);
  }
  return ctx;
}

// A canvas. Given `webgl` (true, or fakeGL's options), it has a WebGL context; once it has, it
// has no 2D one (as in a browser).
function fakeCanvas(onPage, { noContext = false, webgl = null } = {}) {
  const ctx = fakeContext();
  let gl = null;
  const handlers = {};
  const c = {
    ctx,
    get gl() {
      return gl;
    },
    className: '',
    style: {},
    dataset: {},
    width: 0,
    height: 0,
    attrs: {},
    setAttribute(k, v) {
      c.attrs[k] = v;
    },
    getContext: (kind) => {
      if (kind === 'webgl' && webgl) {
        gl ??= fakeGL(webgl === true ? {} : webgl);
        return gl;
      }
      return kind === '2d' && !noContext && !gl ? ctx : null;
    },
    addEventListener: (type, fn) => {
      handlers[type] = fn;
    },
    removeEventListener: (type, fn) => {
      if (handlers[type] === fn) delete handlers[type];
    },
    /** The GPU drops the context, say. */
    fire: (type) => handlers[type]?.({ preventDefault() {} }),
    remove: () => onPage?.delete(c),
  };
  return c;
}

// The page: a window and document with countable listeners, timers by hand, the shared frame
// by hand, and Reduce Motion as a switch. `otherWebGL`: another effect's WebGL layer is on it.
function fakePage({ width = 1440, height = 900, dpr = 1, reduced = false, noContext = false, webgl = null, otherWebGL = false } = {}) {
  const made = []; // every rain canvas made, in order
  const onPage = new Set();
  const listeners = new Set();
  const listen = (target) => ({
    addEventListener: (type, fn) => listeners.add(`${target}:${type}`) && (handlers[`${target}:${type}`] = fn),
    removeEventListener: (type) => listeners.delete(`${target}:${type}`),
  });
  const handlers = {};
  const timers = new Map();
  let timerId = 1;
  let clock = 0;
  const mqListeners = new Set();
  const mq = { matches: reduced, addEventListener: (t, fn) => mqListeners.add(fn), removeEventListener: (t, fn) => mqListeners.delete(fn) };
  const window = {
    innerWidth: width,
    innerHeight: height,
    devicePixelRatio: dpr,
    ...listen('window'),
    setTimeout: (fn, ms) => {
      const id = timerId++;
      timers.set(id, { fn, at: clock + ms });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
    matchMedia: () => mq,
    getComputedStyle: () => ({ opacity: '0' }),
  };
  const document = {
    hidden: false,
    body: { appendChild: (c) => onPage.add(c) },
    createElement: () => {
      const c = fakeCanvas(onPage, { noContext, webgl });
      made.push(c);
      return c;
    },
    querySelector: (selector) => (otherWebGL && selector.includes('data-renderer="webgl"') ? { className: 'winter-sky' } : null),
    ...listen('document'),
  };
  const queue = new Map();
  let frameId = 1;
  let drawn = 0;
  let now = 1000;
  const env = {
    window,
    document,
    requestFrame: (cb, owner) => {
      const id = frameId++;
      queue.set(id, { cb, owner });
      return id;
    },
    cancelFrame: (id) => queue.delete(id),
    markDrawn: () => {
      drawn += 1;
    },
    makeCanvas: () => fakeCanvas(null),
  };
  return {
    env,
    made,
    onPage,
    listeners,
    handlers,
    timers,
    mq,
    get drawn() {
      return drawn;
    },
    get pending() {
      return queue.size;
    },
    get owners() {
      return [...queue.values()].map((q) => q.owner);
    },
    /** Runs the shared frame `n` times, `ms` apart (a display's refresh), with the timers. */
    frames(n, ms = 1000 / 60) {
      for (let k = 0; k < n; k += 1) {
        now += ms;
        clock += ms;
        for (const [id, t] of [...timers]) {
          if (t.at <= clock) {
            timers.delete(id);
            t.fn();
          }
        }
        const due = [...queue.values()];
        queue.clear();
        for (const { cb } of due) cb(now);
      }
    },
    /** Time passes with no frames (a hidden tab): only the timers run. */
    wait(ms) {
      clock += ms;
      now += ms;
      for (const [id, t] of [...timers]) {
        if (t.at <= clock) {
          timers.delete(id);
          t.fn();
        }
      }
    },
    setReduced(on) {
      mq.matches = on;
      for (const fn of [...mqListeners]) fn();
    },
    setHidden(on) {
      document.hidden = on;
      handlers['document:visibilitychange']?.();
    },
    get mqListeners() {
      return mqListeners.size;
    },
  };
}

const config = (o = {}, settings = {}) => rainConfig({ effects: RAIN_EFFECTS, level: 1, quality: 'high', animations: true, settings: { ...RAIN_DEFAULTS, ...settings }, ...o });
const budgetFor = () => createBudget({ requirements: () => ({ frameRates: RAIN_FRAME_RATES, autoCeiling: RAIN_AUTO_CEILING }), log: () => {} });
const canvasOf = (page) => [...page.onPage][0];

describe('the rain', () => {
  it('starts with its one canvas on the page, under everything, and nothing drawn or asked for', () => {
    const page = fakePage();
    const rain = startRain(config(), {}, page.env);
    expect(page.onPage.size).toBe(1);
    const c = canvasOf(page);
    expect(c.className).toBe('rain-layer');
    expect(c.attrs['aria-hidden']).toBe('true');
    expect(c.style.zIndex).toBe('1');
    expect(c.style.opacity).toBe('0');
    expect(page.pending).toBe(0);
    expect(c.ctx.calls.stroke).toBeUndefined();
    expect(getRainStatus()).toMatchObject({ running: true, renderer: 'canvas', quality: 'high', still: false, paused: false });
    rain.dispose();
  });

  it('arrives over its transition: the rain begins at the top and fills in, under a darkening sky', async () => {
    const page = fakePage();
    const rain = startRain(config(), {}, page.env);
    let arrived = false;
    rain.show(6000).then(() => {
      arrived = true;
    });
    page.frames(60); // a second
    const early = rain.state();
    expect(early.presence).toBeGreaterThan(0.1);
    expect(early.presence).toBeLessThan(0.3);
    page.frames(60 * 6);
    await Promise.resolve();
    expect(arrived).toBe(true);
    const s = rain.state();
    expect(s.presence).toBe(1);
    expect(s.falling).toBeGreaterThan(early.falling);
    expect(s.falling).toBeGreaterThan(300);
    const c = canvasOf(page);
    expect(c.style.opacity).toBe('1');
    expect(c.ctx.calls.stroke).toBeGreaterThan(0); // the streaks
    expect(c.ctx.calls.fillRect).toBeGreaterThan(0); // the overcast
    expect(c.ctx.calls.drawImage).toBeGreaterThan(0); // the clouds and the drops on the glass
    expect(page.owners).toEqual(['rain']); // in the shared frame, as 'rain'
    rain.dispose();
  });

  it('draws at its quality’s frame rate, not the display’s, and marks each drawn frame', () => {
    const page = fakePage();
    const rain = startRain(config(), {}, page.env);
    rain.show(0);
    const c = canvasOf(page);
    page.frames(2);
    const before = c.ctx.calls.clearRect || 0;
    const marked = page.drawn;
    page.frames(120, 1000 / 120); // a second of a 120 Hz display
    const drawnFrames = (c.ctx.calls.clearRect || 0) - before;
    expect(drawnFrames).toBeGreaterThanOrEqual(28);
    expect(drawnFrames).toBeLessThanOrEqual(31); // 30 at High
    expect(page.drawn - marked).toBe(drawnFrames); // followers (the Dock lights' twinkle) ride on them
    rain.dispose();
  });

  it('takes a seat in the shared frame budget as “rain”, and gives it back', () => {
    const page = fakePage();
    const budget = budgetFor();
    const rain = startRain(config({ quality: 'auto' }), { budget }, page.env);
    // Automatic starts at Balanced with Canvas 2D (it costs more), at High with WebGL.
    expect(budget.state().seats).toEqual([expect.objectContaining({ owner: 'rain', level: 'balanced', auto: true, ceiling: 'high' })]);
    rain.dispose();
    expect(budget.state().seats).toEqual([]);
    const withGL = startRain(config({ quality: 'auto' }), { budget }, fakePage({ webgl: true }).env);
    expect(budget.state().seats).toEqual([expect.objectContaining({ owner: 'rain', level: 'high', auto: true })]);
    withGL.dispose();
    // Another can take it now.
    expect(() => budget.join('rain', {})).not.toThrow();
  });

  it('follows the quality: a chosen level holds, at its pixel ratio and with its share of drops', () => {
    const page = fakePage({ dpr: 2 });
    const budget = budgetFor();
    const rain = startRain(config({ quality: 'ultra' }), { budget }, page.env);
    const c = canvasOf(page);
    expect(c.width).toBe(1440 * 1.25); // Canvas 2D: above the CSS pixels only at Ultra
    expect(c.dataset.quality).toBe('ultra');
    rain.show(0);
    page.frames(60 * 4);
    const ultra = rain.state().falling;
    rain.update(config({ quality: 'low' }));
    page.frames(60 * 4);
    expect(c.width).toBe(1440);
    expect(c.dataset.quality).toBe('low');
    expect(getRainStatus().quality).toBe('low');
    expect(rain.state().falling).toBeLessThan(ultra * 0.5);
    expect(budget.state().seats[0]).toMatchObject({ level: 'low', auto: false });
    rain.dispose();
  });

  for (const hz of [60, 100, 120, 144]) {
    it(`draws 30 frames a second on a ${hz} Hz display (on schedule, whatever the refresh)`, () => {
      const page = fakePage();
      const rain = startRain(config(), {}, page.env);
      rain.show(0);
      const c = canvasOf(page);
      page.frames(3, 1000 / hz);
      const before = c.ctx.calls.clearRect;
      page.frames(hz * 2, 1000 / hz); // two seconds
      const drawnFrames = c.ctx.calls.clearRect - before;
      expect(drawnFrames).toBeGreaterThanOrEqual(59);
      expect(drawnFrames).toBeLessThanOrEqual(61);
      rain.dispose();
    });
  }

  it('rains harder when the user asks for heavy rain, and lighter for light or a drizzle', () => {
    const run = (intensity) => {
      const page = fakePage();
      const rain = startRain(config({}, { intensity }), {}, page.env);
      rain.show(0);
      page.frames(60 * 4);
      const n = rain.state().falling;
      rain.dispose();
      return n;
    };
    const [drizzle, light, moderate, heavy] = ['drizzle', 'light', 'moderate', 'heavy'].map(run);
    expect(drizzle).toBeLessThan(light);
    expect(light).toBeLessThan(moderate);
    expect(moderate).toBeLessThan(heavy);
  });

  it('is slanted by the wind the user sets', () => {
    const slopes = (wind) => {
      const page = fakePage();
      const rain = startRain(config({}, { wind }), {}, page.env);
      rain.show(0);
      let most = 0;
      for (let k = 0; k < 60; k += 1) {
        page.frames(60);
        most = Math.max(most, Math.abs(rain.state().slope));
      }
      rain.dispose();
      return most;
    };
    expect(slopes(0)).toBe(0);
    expect(slopes(100)).toBeGreaterThan(0.15);
  });

  for (const [why, start] of [
    ['Reduce Motion', (page) => startRain(config(), {}, page.env)],
    ['Seasonal animations off', (page) => startRain(config({ animations: false }), {}, page.env)],
    ['paused', (page) => startRain(config({}, { paused: true }), {}, page.env)],
  ]) {
    it(`holds still (${why}): drawn once, as if it had been raining, then no frames`, async () => {
      const page = fakePage({ reduced: why === 'Reduce Motion' });
      const rain = start(page);
      let arrived = false;
      rain.show(1200).then(() => {
        arrived = true;
      });
      const c = canvasOf(page);
      // It fades in as a whole: one CSS transition, nothing per frame.
      expect(c.style.transition).toBe('opacity 1200ms ease');
      expect(c.style.opacity).toBe('1');
      page.frames(3);
      expect(c.ctx.calls.clearRect).toBe(1);
      expect(c.ctx.calls.stroke).toBeGreaterThan(0);
      expect(rain.state().falling).toBeGreaterThan(200); // the screen is full of (still) rain
      expect(page.pending).toBe(0);
      page.frames(80); // past the fade
      expect(c.ctx.calls.clearRect).toBe(1); // nothing more drawn
      await Promise.resolve();
      expect(arrived).toBe(true);
      expect(getRainStatus().still || getRainStatus().paused).toBe(true);
      rain.dispose();
    });
  }

  it('follows Reduce Motion live: it stops, and carries on when it’s turned off', () => {
    const page = fakePage();
    const rain = startRain(config(), {}, page.env);
    rain.show(0);
    page.frames(30);
    expect(page.pending).toBe(1);
    page.setReduced(true);
    page.frames(3);
    expect(page.pending).toBe(0);
    expect(rain.state().still).toBe(true);
    expect(getRainStatus().still).toBe(true);
    page.setReduced(false);
    expect(page.pending).toBe(1);
    page.frames(30);
    expect(rain.state().moving).toBe(true);
    rain.dispose();
  });

  it('asks for no frames in a hidden tab, and carries on when it’s shown again', () => {
    const page = fakePage();
    const rain = startRain(config(), {}, page.env);
    rain.show(0);
    page.frames(30);
    page.setHidden(true);
    expect(page.pending).toBe(0);
    page.wait(5000);
    expect(page.pending).toBe(0);
    const c = canvasOf(page);
    const drawn = c.ctx.calls.clearRect;
    page.setHidden(false);
    expect(page.pending).toBe(1);
    page.frames(10);
    expect(c.ctx.calls.clearRect).toBeGreaterThan(drawn);
    rain.dispose();
  });

  it('stops entirely while suspended (the engine pauses it), and resumes', () => {
    const page = fakePage();
    const rain = startRain(config(), {}, page.env);
    rain.show(0);
    page.frames(10);
    rain.suspend();
    expect(page.pending).toBe(0);
    page.frames(30);
    expect(page.pending).toBe(0);
    rain.resume();
    expect(page.pending).toBe(1);
    rain.dispose();
  });

  it('leaves over its transition: no new drops start, the sky clears, and then nothing is drawn or asked for', async () => {
    const page = fakePage();
    const rain = startRain(config(), {}, page.env);
    rain.show(0);
    page.frames(60 * 3);
    let gone = false;
    rain.hide(4000).then(() => {
      gone = true;
    });
    page.frames(60 * 2);
    expect(rain.state().presence).toBeGreaterThan(0.4);
    expect(rain.state().presence).toBeLessThan(0.6);
    page.frames(60 * 2.2);
    await Promise.resolve();
    expect(gone).toBe(true);
    expect(rain.state()).toMatchObject({ presence: 0, falling: 0, glass: 0 });
    expect(page.pending).toBe(0);
    const c = canvasOf(page);
    const cleared = c.ctx.calls.clearRect;
    page.frames(60);
    expect(c.ctx.calls.clearRect).toBe(cleared);
    rain.dispose();
  });

  it('still leaves, on time, in a hidden tab (no frames come)', async () => {
    const page = fakePage();
    const rain = startRain(config(), {}, page.env);
    rain.show(0);
    page.frames(30);
    page.setHidden(true);
    let gone = false;
    rain.hide(2000).then(() => {
      gone = true;
    });
    page.wait(3100);
    await Promise.resolve();
    expect(gone).toBe(true);
    expect(rain.state().presence).toBe(0);
    rain.dispose();
  });

  it('comes back if it’s asked to while it leaves, without a second canvas', async () => {
    const page = fakePage();
    const rain = startRain(config(), {}, page.env);
    rain.show(0);
    page.frames(60);
    rain.hide(4000);
    page.frames(60);
    rain.show(2000);
    page.frames(60 * 3);
    expect(rain.state().presence).toBe(1);
    expect(page.onPage.size).toBe(1);
    rain.dispose();
  });

  it('flickers with distant lightning only when it’s switched on, and never while it holds still', () => {
    const flashes = (settings, o = {}) => {
      const page = fakePage();
      const rain = startRain(config(o, settings), {}, page.env);
      rain.show(0);
      let seen = 0;
      for (let k = 0; k < 30 * 300; k += 1) {
        // Five minutes at 30 fps, looking at every frame (a flash is over in half a second).
        page.frames(1, 1000 / 30);
        if (rain.state().flash > 0) seen += 1;
      }
      rain.dispose();
      return seen;
    };
    expect(flashes({ lightning: false })).toBe(0);
    expect(flashes({ lightning: true })).toBeGreaterThan(0); // in 5 minutes, at least one
    expect(flashes({ lightning: true }, { animations: false })).toBe(0);
  });

  it('gives everything back: its canvas, listeners, timers, frames, seat and status', () => {
    const page = fakePage();
    const budget = budgetFor();
    const rain = startRain(config({ quality: 'auto' }), { budget }, page.env);
    rain.show(1000);
    page.frames(30);
    page.handlers['window:resize']?.(); // a resize waiting to happen
    expect(page.listeners.size).toBeGreaterThan(0);
    rain.dispose();
    expect(page.onPage.size).toBe(0);
    expect(page.listeners.size).toBe(0);
    expect(page.mqListeners).toBe(0);
    expect(page.timers.size).toBe(0);
    expect(page.pending).toBe(0);
    expect(budget.state().seats).toEqual([]);
    expect(getRainStatus().running).toBe(false);
    rain.dispose(); // twice is fine
  });

  it('started and stopped again and again, leaves nothing behind', () => {
    const page = fakePage();
    const budget = budgetFor();
    for (let k = 0; k < 12; k += 1) {
      const rain = startRain(config({ quality: 'auto' }), { budget }, page.env);
      rain.show(500);
      page.frames(10);
      if (k % 3 === 0) rain.hide(300);
      page.frames(5);
      rain.dispose();
    }
    expect(page.onPage.size).toBe(0);
    expect(page.listeners.size).toBe(0);
    expect(page.timers.size).toBe(0);
    expect(page.pending).toBe(0);
    expect(budget.state().seats).toEqual([]);
  });

  it('a start that fails part-way gives back what it took', () => {
    const page = fakePage({ noContext: true });
    const budget = budgetFor();
    expect(() => startRain(config(), { budget }, page.env)).toThrow();
    expect(page.onPage.size).toBe(0);
    expect(page.listeners.size).toBe(0);
    expect(budget.state().seats).toEqual([]);
    expect(getRainStatus().running).toBe(false);
  });

  it('a start that fails once it has its WebGL context gives the context back', () => {
    const page = fakePage({ webgl: true });
    const budget = budgetFor();
    const taken = budget.join('rain', {}); // its seat is somehow taken
    expect(() => startRain(config(), { budget }, page.env)).toThrow();
    expect(page.made).toHaveLength(1);
    expect(page.made[0].gl.lost).toBe(true);
    expect(page.onPage.size).toBe(0);
    expect(page.listeners.size).toBe(0);
    expect(getRainStatus().running).toBe(false);
    taken.leave();
  });

  it('follows a resize: the canvas takes the new size', () => {
    const page = fakePage();
    const rain = startRain(config({ quality: 'low' }), {}, page.env);
    rain.show(0);
    page.frames(10);
    page.env.window.innerWidth = 1000;
    page.env.window.innerHeight = 700;
    page.handlers['window:resize']();
    page.frames(12); // past the debounce
    const c = canvasOf(page);
    expect([c.width, c.height]).toEqual([1000, 700]);
    rain.dispose();
  });
});

describe('the rain with WebGL', () => {
  it('draws with WebGL where it can, says so, and gives the context back when it stops', () => {
    const page = fakePage({ webgl: true });
    const rain = startRain(config(), {}, page.env);
    const c = canvasOf(page);
    expect(page.onPage.size).toBe(1);
    expect(c.gl).not.toBeNull();
    expect(c.dataset.renderer).toBe('webgl');
    expect(rain.state().renderer).toBe('webgl');
    expect(getRainStatus()).toMatchObject({ running: true, renderer: 'webgl', quality: 'high' });
    rain.show(0);
    page.frames(60 * 3);
    const kinds = new Set(c.gl.draws.map((d) => d.kind));
    expect(kinds).toEqual(new Set(['arrays', 'instanced'])); // the sky, then the rain and the glass
    expect(Math.max(...c.gl.draws.filter((d) => d.kind === 'instanced').map((d) => d.instances))).toBeGreaterThan(400);
    expect(c.ctx.calls.clearRect).toBeUndefined(); // nothing drawn with Canvas 2D
    rain.dispose();
    expect(c.gl.lost).toBe(true); // given back now, not when it's collected
    expect(page.onPage.size).toBe(0);
    expect(getRainStatus().running).toBe(false);
  });

  it('asks more of WebGL than of Canvas 2D (measured: its cost stays flat with more drops)', () => {
    const falling = (o) => {
      const page = fakePage({ dpr: 2, ...o });
      const rain = startRain(config({ quality: 'high' }), {}, page.env);
      const width = canvasOf(page).width;
      rain.show(0);
      page.frames(60 * 4);
      const n = rain.state().falling;
      rain.dispose();
      return { n, width };
    };
    const gl = falling({ webgl: true });
    const twoD = falling({});
    expect(gl.width).toBe(1440 * 1.25); // High: 1.25× on a 2× screen
    expect(twoD.width).toBe(1440); // Canvas 2D: its CSS pixels
    expect(gl.n).toBeGreaterThan(twoD.n * 1.3);
  });

  it('carries on with Canvas 2D on a new canvas, in the old one’s place, when the GPU drops the context', () => {
    const page = fakePage({ webgl: true });
    const budget = budgetFor();
    const rain = startRain(config({ quality: 'auto' }), { budget }, page.env);
    rain.show(0);
    page.frames(60);
    const first = canvasOf(page);
    first.fire('webglcontextlost');
    expect(page.onPage.size).toBe(1);
    const second = canvasOf(page);
    expect(second).not.toBe(first);
    expect(second).toMatchObject({ className: 'rain-layer', style: { zIndex: '1', opacity: '1' } });
    expect(second.dataset.renderer).toBe('canvas');
    expect(rain.state().renderer).toBe('canvas');
    expect(getRainStatus().renderer).toBe('canvas');
    expect([first.width, first.height]).toEqual([0, 0]); // the old one's pixels given back
    expect(page.pending).toBe(1); // still one frame asked for, not two
    page.frames(30);
    expect(second.ctx.calls.stroke).toBeGreaterThan(0); // raining on
    expect(rain.state().falling).toBeGreaterThan(200);
    expect(budget.state().seats).toHaveLength(1);
    rain.dispose();
    expect(page.onPage.size).toBe(0);
    expect(page.listeners.size).toBe(0);
    expect(budget.state().seats).toEqual([]);
  });

  it('falls back to Canvas 2D on a new canvas when WebGL won’t work, giving that context back', () => {
    const page = fakePage({ webgl: { instancing: false } });
    const rain = startRain(config(), {}, page.env);
    expect(page.made).toHaveLength(2);
    expect(page.made[0].gl.lost).toBe(true);
    expect(page.onPage.has(page.made[0])).toBe(false);
    expect([...page.onPage]).toEqual([page.made[1]]);
    expect(rain.state().renderer).toBe('canvas');
    rain.show(0);
    page.frames(30);
    expect(page.made[1].ctx.calls.stroke).toBeGreaterThan(0);
    rain.dispose();
    expect(page.onPage.size).toBe(0);
  });

  it('draws with Canvas 2D while another seasonal effect’s WebGL layer is on the page (never two WebGL contexts at once)', () => {
    const page = fakePage({ webgl: true, otherWebGL: true });
    const rain = startRain(config(), {}, page.env);
    expect(page.made).toHaveLength(1);
    expect(canvasOf(page).gl).toBeNull(); // WebGL never asked for
    expect(rain.state().renderer).toBe('canvas');
    rain.dispose();
  });

  it('holds still with WebGL too: drawn once, then no frames', () => {
    const page = fakePage({ webgl: true, reduced: true });
    const rain = startRain(config(), {}, page.env);
    rain.show(800);
    page.frames(70);
    const c = canvasOf(page);
    expect(c.gl.calls.clear).toBe(1);
    expect(page.pending).toBe(0);
    rain.dispose();
  });
});

describe('the rain, as its settings and the page change', () => {
  it('pauses when the user pauses it (drawn once, then held), and carries on when it’s resumed', () => {
    const page = fakePage();
    const rain = startRain(config(), {}, page.env);
    rain.show(0);
    page.frames(60);
    const c = canvasOf(page);
    rain.update(config({}, { paused: true }));
    expect(getRainStatus().paused).toBe(true);
    page.frames(2);
    expect(page.pending).toBe(0);
    const held = { cleared: c.ctx.calls.clearRect, falling: rain.state().falling };
    page.frames(120);
    expect(c.ctx.calls.clearRect).toBe(held.cleared); // nothing more drawn
    expect(rain.state()).toMatchObject({ still: true, moving: false, frame: false, falling: held.falling });
    rain.update(config({}, { paused: false }));
    expect(getRainStatus().paused).toBe(false);
    expect(page.pending).toBe(1);
    page.frames(30);
    expect(c.ctx.calls.clearRect).toBeGreaterThan(held.cleared);
    expect(rain.state().moving).toBe(true);
    rain.dispose();
  });

  it('leaves while it holds still as one CSS fade, asking for no frames, and is cleared once it’s gone', async () => {
    const page = fakePage({ reduced: true });
    const rain = startRain(config(), {}, page.env);
    rain.show(0);
    page.frames(3);
    const c = canvasOf(page);
    const drawn = c.ctx.calls.clearRect;
    let gone = false;
    rain.hide(1200).then(() => {
      gone = true;
    });
    expect(c.style).toMatchObject({ transition: 'opacity 1200ms ease', opacity: '0' });
    page.frames(3);
    expect(page.pending).toBe(0);
    page.frames(80); // past the fade
    await Promise.resolve();
    expect(gone).toBe(true);
    expect(rain.state()).toMatchObject({ presence: 0, falling: 0, glass: 0 });
    expect(c.ctx.calls.clearRect).toBe(drawn + 2); // drawn as it was for the fade, then cleared
    expect(page.pending).toBe(0);
    rain.dispose();
  });

  it('keeps its lightning faint even at its brightest', () => {
    const page = fakePage({ webgl: true });
    const rain = startRain(config({}, { lightning: true }), {}, page.env);
    rain.show(0);
    const c = canvasOf(page);
    let brightest = 0;
    for (let k = 0; k < 30 * 300; k += 1) {
      page.frames(1, 1000 / 30);
      brightest = Math.max(brightest, c.gl.uniforms.uFlash?.[0] ?? 0);
      expect(rain.state().flash).toBeLessThanOrEqual(1);
    }
    expect(brightest).toBeGreaterThan(0); // a flash came in five minutes
    expect(brightest).toBeLessThanOrEqual(GLOW_ALPHA);
    rain.dispose();
  });

  it('ends a flash of lightning under way as it holds still: the still frame has none', () => {
    const page = fakePage({ webgl: true });
    const rain = startRain(config({}, { lightning: true }), {}, page.env);
    rain.show(0);
    for (let k = 0; k < 30 * 300 && !(rain.state().flash > 0.05); k += 1) page.frames(1, 1000 / 30);
    const c = canvasOf(page);
    expect(c.gl.uniforms.uFlash[0]).toBeGreaterThan(0);
    page.setReduced(true);
    page.frames(2);
    expect(page.pending).toBe(0);
    expect(rain.state().flash).toBe(0);
    expect(c.gl.uniforms.uFlash).toEqual([0]);
    rain.dispose();
  });

  it('follows its switches: no drops on the glass with them off, and no sky without the overcast', () => {
    const page = fakePage();
    const rain = startRain(config(), {}, page.env);
    rain.show(0);
    page.frames(60 * 10);
    expect(rain.state().glass).toBeGreaterThan(0);
    expect(canvasOf(page).ctx.calls.fillRect).toBeGreaterThan(0);
    rain.dispose();

    const off = fakePage();
    const dry = startRain(config({}, { drops: false, overcast: false }), {}, off.env);
    dry.show(0);
    off.frames(60 * 10);
    expect(dry.state().glass).toBe(0);
    expect(canvasOf(off).ctx.calls.fillRect).toBeUndefined();
    expect(canvasOf(off).ctx.calls.stroke).toBeGreaterThan(0); // still raining
    dry.dispose();

    const gl = fakePage({ webgl: true });
    const clear = startRain(config({}, { overcast: false }), {}, gl.env);
    clear.show(0);
    gl.frames(60 * 3);
    const kinds = new Set(canvasOf(gl).gl.draws.map((d) => d.kind));
    expect(kinds).toEqual(new Set(['instanced'])); // no sky pass
    clear.dispose();
  });

  it('never resizes its canvas in a frame: only when the screen or its quality changes', () => {
    const page = fakePage();
    const rain = startRain(config(), {}, page.env);
    rain.show(0);
    const c = canvasOf(page);
    expect(c.ctx.calls.setTransform).toBe(1);
    page.frames(60 * 3);
    expect(c.ctx.calls.setTransform).toBe(1);
    rain.update(config({ quality: 'low' }));
    page.frames(3);
    expect(c.ctx.calls.setTransform).toBe(2);
    page.frames(60);
    expect(c.ctx.calls.setTransform).toBe(2);
    rain.dispose();
  });

  it('draws a new quality level in the frame it takes it (resizing the canvas clears it), not a frame later', () => {
    const page = fakePage();
    const rain = startRain(config(), {}, page.env);
    rain.show(0);
    page.frames(10);
    const c = canvasOf(page);
    // Just after a drawn frame: at 30 frames a second on a 60 Hz display, the next isn't due.
    let before = c.ctx.calls.clearRect;
    for (let k = 0; k < 3 && c.ctx.calls.clearRect === before; k += 1) page.frames(1);
    before = c.ctx.calls.clearRect;
    rain.update(config({ quality: 'low' }));
    page.frames(1);
    expect(c.dataset.quality).toBe('low');
    expect(c.ctx.calls.clearRect).toBe(before + 1);
    // Then on at its new rate: 24 frames a second.
    const at = c.ctx.calls.clearRect;
    page.frames(120);
    expect(c.ctx.calls.clearRect - at).toBeGreaterThanOrEqual(47);
    expect(c.ctx.calls.clearRect - at).toBeLessThanOrEqual(49);
    rain.dispose();
  });

  it('held still, it’s drawn again after a resize and after the GPU drops its context, and nothing more', () => {
    const page = fakePage({ reduced: true });
    const rain = startRain(config(), {}, page.env);
    rain.show(0);
    page.frames(3);
    const c = canvasOf(page);
    expect(c.ctx.calls.clearRect).toBe(1);
    page.env.window.innerWidth = 1000;
    page.handlers['window:resize']();
    page.frames(12); // past the debounce
    expect(c.width).toBe(1000);
    expect(c.ctx.calls.clearRect).toBe(2);
    expect(page.pending).toBe(0);
    rain.dispose();

    const glPage = fakePage({ webgl: true, reduced: true });
    const glRain = startRain(config(), {}, glPage.env);
    glRain.show(0);
    glPage.frames(3);
    const first = canvasOf(glPage);
    expect(first.gl.calls.clear).toBe(1);
    first.fire('webglcontextlost');
    glPage.frames(3);
    const second = canvasOf(glPage);
    expect(second).not.toBe(first);
    expect(second.ctx.calls.clearRect).toBe(1);
    expect(second.ctx.calls.stroke).toBeGreaterThan(0);
    expect(glPage.pending).toBe(0);
    glRain.dispose();
  });

  it('held still and fading in as the GPU drops its context: the new canvas fades on for the time left', () => {
    const page = fakePage({ webgl: true, reduced: true });
    let t = 0;
    page.env.window.performance = { now: () => t };
    const rain = startRain(config(), {}, page.env);
    rain.show(1200);
    page.frames(2);
    const first = canvasOf(page);
    expect(first.style).toMatchObject({ opacity: '1', transition: 'opacity 1200ms ease' });
    t = 500;
    first.fire('webglcontextlost');
    const second = canvasOf(page);
    expect(second).not.toBe(first);
    expect(second.style).toMatchObject({ opacity: '1', transition: 'opacity 700ms ease' });
    rain.dispose();
  });

  it('a start that fails after its listeners are on gives them back too', () => {
    for (const webgl of [null, true]) {
      const page = fakePage({ webgl });
      page.env.window.matchMedia = () => {
        throw new Error('no media queries here');
      };
      const budget = budgetFor();
      expect(() => startRain(config(), { budget }, page.env)).toThrow('no media queries here');
      expect(page.onPage.size).toBe(0);
      expect(page.listeners.size).toBe(0);
      expect(page.timers.size).toBe(0);
      expect(page.pending).toBe(0);
      expect(budget.state().seats).toEqual([]);
      expect(getRainStatus().running).toBe(false);
      if (webgl) expect(page.made[0].gl.lost).toBe(true);
    }
  });

  it('Automatic steps down when its frames run long, but not when it draws more slowly on purpose', () => {
    // Frames 100 ms apart: well past Balanced's 33 ms.
    const slow = fakePage();
    const budget = budgetFor();
    const rain = startRain(config({ quality: 'auto' }), { budget }, slow.env);
    rain.show(0);
    expect(budget.state().seats[0].level).toBe('balanced');
    slow.frames(100, 100);
    expect(budget.state().seats[0].level).toBe('low');
    expect(canvasOf(slow).dataset.quality).toBe('low');
    rain.dispose();
    // Only a sky (no rainfall asked for): drawn at 12 frames a second on purpose, on time.
    const sky = fakePage();
    const skyBudget = budgetFor();
    const skyOnly = startRain(config({ quality: 'auto', effects: RAIN_EFFECTS.filter((e) => e !== 'rainfall') }), { budget: skyBudget }, sky.env);
    expect(skyOnly.state().amount).toBe(0);
    skyOnly.show(0);
    sky.frames(60 * 30); // half a minute on a 60 Hz display
    expect(skyBudget.state().seats[0].level).toBe('balanced');
    skyOnly.dispose();
  });

  it('turns the clouds’ drift slowly when the wind turns round, never at once', () => {
    const page = fakePage();
    const rain = startRain(config({ effects: ['overcast'] }, { wind: 100 }), {}, page.env);
    rain.show(0);
    page.frames(6, 1000 / 30);
    let prev = rain.state().drift;
    let step = 0;
    let fastest = 0;
    let turned = 0;
    for (let k = 0; k < 30 * 600; k += 1) {
      page.frames(1, 1000 / 30);
      const d = rain.state().drift;
      step = Math.max(step, Math.abs(d - prev));
      fastest = Math.max(fastest, Math.abs(d));
      if (prev !== 0 && Math.sign(d) === -Math.sign(prev)) turned += 1;
      prev = d;
    }
    expect(turned).toBeGreaterThan(0); // the wind turned round in ten minutes
    expect(step).toBeLessThan(fastest * 0.05);
    rain.dispose();
  });

  it('says what it draws with, and when it isn’t WebGL, why', () => {
    for (const [o, renderer, why, text] of [
      [{ webgl: true }, 'webgl', null, 'Drawing with WebGL'],
      [{}, 'canvas', 'unavailable', 'Drawing with Canvas (no WebGL here)'],
      [{ webgl: { instancing: false } }, 'canvas', 'unavailable', 'Drawing with Canvas (no WebGL here)'],
      [{ webgl: true, otherWebGL: true }, 'canvas', 'shared', 'Drawing with Canvas (WebGL was still in use as it started)'],
    ]) {
      const page = fakePage(o);
      const rain = startRain(config(), {}, page.env);
      expect(getRainStatus()).toMatchObject({ running: true, renderer, why });
      expect(rendererText(getRainStatus())).toBe(text);
      rain.dispose();
      expect(getRainStatus()).toMatchObject({ running: false, renderer: null, why: null });
    }
    const page = fakePage({ webgl: true });
    const rain = startRain(config(), {}, page.env);
    canvasOf(page).fire('webglcontextlost');
    expect(getRainStatus()).toMatchObject({ renderer: 'canvas', why: 'lost' });
    expect(rendererText(getRainStatus())).toBe('Drawing with Canvas (the GPU dropped WebGL)');
    rain.dispose();
    expect(rendererText({ renderer: 'none', why: 'lost' })).toMatch(/^Not drawing/);
    expect(rendererText(getRainStatus())).toBe('');
  });

  it('with neither WebGL nor Canvas 2D left, asks for no frames and says so', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const page = fakePage({ webgl: true, noContext: true });
    const rain = startRain(config(), {}, page.env);
    rain.show(0);
    page.frames(30);
    canvasOf(page).fire('webglcontextlost');
    page.frames(5);
    expect(page.pending).toBe(0);
    expect(rain.state()).toMatchObject({ renderer: 'none', moving: false });
    expect(getRainStatus()).toMatchObject({ running: true, renderer: 'none', why: 'lost' });
    expect(warn).toHaveBeenCalledTimes(1);
    rain.dispose();
    expect(page.onPage.size).toBe(0);
    expect(page.listeners.size).toBe(0);
    warn.mockRestore();
  });
});
