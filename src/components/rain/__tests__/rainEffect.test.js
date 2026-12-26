// The rain as the Seasonal Engine runs it (components/rain/rainEffect.js): created with nothing
// showing, arriving, paused while the tab is hidden, given new config, leaving, and giving
// everything back. On a fake page, with the shared frame (libs/seasonal/frames.js) driven by hand
// through a stubbed requestAnimationFrame.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBudget } from '../../../libs/seasonal/budget.js';
import { frameStats, resetFrameStats } from '../../../libs/seasonal/frames.js';
import { RAIN_AUTO_CEILING, RAIN_EFFECTS, RAIN_FRAME_RATES, rainConfig } from '../../../libs/rain/effectConfig.js';
import { RAIN_DEFAULTS } from '../../../libs/rain/prefs.js';
import { getRainStatus } from '../../../libs/rain/status.js';

function fakePage() {
  const onPage = new Set();
  const listeners = new Set();
  // A 2D context that accepts anything (every method returns it, so gradients chain).
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx), set: (t, k, v) => ((t[k] = v), true) });
  const canvas = () => {
    const c = {
      className: '',
      style: {},
      dataset: {},
      width: 0,
      height: 0,
      setAttribute() {},
      getContext: (kind) => (kind === '2d' ? ctx : null),
      remove: () => onPage.delete(c),
    };
    return c;
  };
  const frames = new Map();
  let rafId = 1;
  let time = 1000;
  globalThis.requestAnimationFrame = (cb) => {
    const id = rafId++;
    frames.set(id, cb);
    return id;
  };
  globalThis.cancelAnimationFrame = (id) => frames.delete(id);
  globalThis.window = {
    innerWidth: 1440,
    innerHeight: 900,
    devicePixelRatio: 1,
    addEventListener: (type) => listeners.add(`window:${type}`),
    removeEventListener: (type) => listeners.delete(`window:${type}`),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
  };
  globalThis.document = {
    hidden: false,
    createElement: () => canvas(),
    body: { appendChild: (c) => onPage.add(c) },
    addEventListener: (type) => listeners.add(`document:${type}`),
    removeEventListener: (type) => listeners.delete(`document:${type}`),
  };
  return {
    onPage,
    listeners,
    get pending() {
      return frames.size;
    },
    /** `n` display frames, `ms` apart, with the timers. */
    run(n, ms = 1000 / 60) {
      for (let k = 0; k < n; k += 1) {
        time += ms;
        vi.advanceTimersByTime(ms);
        const due = [...frames.values()];
        frames.clear();
        for (const cb of due) cb(time);
      }
    },
  };
}

describe('the rain, as an effect of the Seasonal Engine', () => {
  let saved;
  beforeEach(() => {
    saved = { window: globalThis.window, document: globalThis.document, raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame };
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    resetFrameStats();
  });
  afterEach(() => {
    vi.useRealTimers();
    globalThis.window = saved.window;
    globalThis.document = saved.document;
    globalThis.requestAnimationFrame = saved.raf;
    globalThis.cancelAnimationFrame = saved.caf;
  });

  it('arrives, pauses and resumes, takes new config, leaves, and gives everything back', async () => {
    const page = fakePage();
    const { default: rainEffect } = await import('../rainEffect.js');
    const budget = createBudget({ requirements: () => ({ frameRates: RAIN_FRAME_RATES, autoCeiling: RAIN_AUTO_CEILING }), log: () => {} });
    const config = rainConfig({ effects: RAIN_EFFECTS, level: 0.75, quality: 'auto', animations: true, settings: RAIN_DEFAULTS });

    const rain = rainEffect.create({ id: 'effect:rain', config, services: { budget } });
    expect(page.onPage.size).toBe(1); // its one canvas
    expect([...page.onPage][0].className).toBe('rain-layer');
    expect(budget.state().seats).toEqual([expect.objectContaining({ owner: 'rain', auto: true, ceiling: 'high' })]);
    expect(page.pending).toBe(0); // nothing drawn until it's asked to arrive
    if (import.meta.env.DEV) expect(window.__iwebRain).toBe(rain.engine);

    let arrived = false;
    rain.activate({ duration: 1000 }).then(() => {
      arrived = true;
    });
    page.run(70);
    await Promise.resolve();
    expect(arrived).toBe(true);
    expect(rain.engine.state()).toMatchObject({ presence: 1, moving: true });
    expect(frameStats().owners.rain.frames).toBeGreaterThan(20); // in the shared frame, as 'rain'

    rain.pause(); // the tab is hidden
    expect(page.pending).toBe(0);
    page.run(30);
    expect(page.pending).toBe(0);
    rain.resume();
    expect(page.pending).toBe(1);

    rain.update({ ...config, intensity: 'heavy', quality: 'low' });
    page.run(30);
    expect(getRainStatus()).toMatchObject({ running: true, renderer: 'canvas', quality: 'low' });
    expect(budget.state().seats[0]).toMatchObject({ level: 'low', auto: false });

    let gone = false;
    rain.deactivate({ duration: 1000 }).then(() => {
      gone = true;
    });
    page.run(70);
    await Promise.resolve();
    expect(gone).toBe(true);
    expect(page.pending).toBe(0); // gone: nothing asked for

    rain.dispose();
    expect(page.onPage.size).toBe(0);
    expect(page.listeners.size).toBe(0);
    expect(budget.state().seats).toEqual([]);
    expect(getRainStatus().running).toBe(false);
    expect(window.__iwebRain).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a second rain after the first has gone takes the seat again, on one canvas', async () => {
    const page = fakePage();
    const { default: rainEffect } = await import('../rainEffect.js');
    const budget = createBudget({ requirements: () => ({ frameRates: RAIN_FRAME_RATES, autoCeiling: RAIN_AUTO_CEILING }), log: () => {} });
    const config = rainConfig({ effects: RAIN_EFFECTS, level: 1, quality: 'high', animations: true, settings: RAIN_DEFAULTS });
    for (let k = 0; k < 3; k += 1) {
      const rain = rainEffect.create({ id: 'effect:rain', config, services: { budget } });
      rain.activate({ duration: 200 });
      page.run(20);
      expect(page.onPage.size).toBe(1);
      rain.dispose();
    }
    expect(page.onPage.size).toBe(0);
    expect(page.pending).toBe(0);
    expect(budget.state().seats).toEqual([]);
  });
});
