// A snow start that fails part-way gives back what it took, so the next one can start: above
// all its seat in the shared frame budget (budget.js refuses a second seat for the same effect).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBudget } from '../../seasonal/budget.js';
import { SNOW_AUTO_CEILING, SNOW_FRAME_RATES } from '../effectConfig.js';
import { WINTER_DEFAULTS } from '../prefs.js';

// Just enough of a page for the engine to get as far as its seat: canvases with a 2D context
// that accepts anything, and no WebGL (so it takes the Canvas 2D renderer).
function fakePage() {
  const onPage = new Set();
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx), set: (t, k, v) => ((t[k] = v), true) });
  const canvas = () => {
    const c = {
      className: '',
      style: {},
      width: 0,
      height: 0,
      setAttribute() {},
      getContext: (kind) => (kind === '2d' ? ctx : null),
      remove: () => onPage.delete(c),
    };
    return c;
  };
  const listeners = new Set();
  globalThis.window = {
    innerWidth: 1440,
    innerHeight: 900,
    devicePixelRatio: 1,
    addEventListener: (type, fn) => listeners.add(fn),
    removeEventListener: (type, fn) => listeners.delete(fn),
  };
  globalThis.document = { createElement: () => canvas(), body: { appendChild: (c) => onPage.add(c) } };
  return { onPage, listeners };
}

describe('a snow start that fails', () => {
  let saved;
  beforeEach(() => {
    saved = { window: globalThis.window, document: globalThis.document };
  });
  afterEach(() => {
    globalThis.window = saved.window;
    globalThis.document = saved.document;
  });

  it('gives back its seat in the frame budget and its canvases, so the next start can have them', async () => {
    const { startWinter } = await import('../engine.js');
    const page = fakePage();
    const budget = createBudget({ requirements: () => ({ frameRates: SNOW_FRAME_RATES, autoCeiling: SNOW_AUTO_CEILING }), log: () => {} });
    // The seat is taken, and then something goes wrong (a GPU in a bad state, say).
    const failing = {
      join: (owner, o) => {
        const seat = budget.join(owner, o);
        return new Proxy(seat, {
          get: (t, k) => {
            if (k === 'profile') throw new Error('the GPU is in a bad state');
            return Reflect.get(t, k);
          },
        });
      },
    };
    expect(() => startWinter({ ...WINTER_DEFAULTS, quality: 'high' }, { budget: failing })).toThrow('the GPU is in a bad state');
    expect(budget.state().seats).toEqual([]);
    expect(page.onPage.size).toBe(0); // its three canvases are gone too
    expect(page.listeners.size).toBe(0);
    // The next start (or any effect called 'snow') can take the seat.
    expect(() => budget.join('snow', { profile: 'high' })).not.toThrow();
  });
});
