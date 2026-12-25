import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cancelFrame, frameStats, ownerCost, requestFrame, resetFrameStats } from '../frames.js';

describe('the one frame every seasonal effect shares', () => {
  let pending;
  let asked;
  let clock;
  let ids;

  beforeEach(() => {
    pending = null;
    asked = 0;
    clock = 0;
    ids = [];
    vi.stubGlobal('requestAnimationFrame', (fn) => {
      asked += 1;
      pending = fn;
      return asked;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {
      pending = null;
    });
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    resetFrameStats();
  });

  afterEach(() => {
    for (const id of ids) cancelFrame(id);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const ask = (cb, owner) => {
    const id = requestFrame(cb, owner);
    ids.push(id);
    return id;
  };
  const frame = () => {
    const fn = pending;
    pending = null;
    fn?.(clock);
  };

  it('asks the browser once, however many effects want a frame', () => {
    const times = [];
    ask((t) => times.push(['snow', t]), 'snow');
    ask((t) => times.push(['rain', t]), 'rain');
    expect(asked).toBe(1);
    clock = 16;
    frame();
    expect(times).toEqual([
      ['snow', 16],
      ['rain', 16],
    ]);
  });

  it('withdraws the request when nothing wants a frame any more', () => {
    const a = ask(() => {}, 'snow');
    const b = ask(() => {}, 'rain');
    cancelFrame(a);
    expect(pending).not.toBe(null);
    cancelFrame(b);
    expect(pending).toBe(null);
    expect(frameStats().pending).toBe(0);
  });

  it('keeps going when one effect’s frame fails', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ran = vi.fn();
    ask(() => {
      throw new Error('boom');
    }, 'snow');
    ask(ran, 'rain');
    frame();
    expect(ran).toHaveBeenCalled();
    expect(err).toHaveBeenCalled();
  });

  it('measures what each effect costs, so the budget knows which to lower', () => {
    // Snow's work takes 2 ms a frame, the other's 0.5 ms, at 60 frames a second, for 3 s.
    const loop = (owner, ms) => {
      const draw = () => {
        clock += ms;
        ask(draw, owner);
      };
      return draw;
    };
    ask(loop('snow', 2), 'snow');
    ask(loop('rain', 0.5), 'rain');
    for (let i = 0; i < 180; i += 1) {
      frame();
      clock += 1000 / 60 - 2.5;
    }
    expect(ownerCost('snow')).toBeGreaterThan(110);
    expect(ownerCost('snow')).toBeLessThan(130);
    expect(ownerCost('rain')).toBeGreaterThan(27);
    expect(ownerCost('rain')).toBeLessThan(33);
    expect(ownerCost('nobody')).toBe(0);
    const stats = frameStats();
    expect(stats.frames).toBe(180);
    expect(stats.owners.snow.frames).toBe(180);
    expect(stats.owners.snow.busyMs).toBeCloseTo(360, 6);
    expect(stats.worstMs).toBeCloseTo(2.5, 6);
  });

  it('counts an effect that stopped drawing as costing nothing', () => {
    const draw = () => {
      clock += 3;
      ask(draw, 'snow');
    };
    ask(draw, 'snow');
    for (let i = 0; i < 120; i += 1) {
      frame();
      clock += 13.67;
    }
    expect(ownerCost('snow')).toBeGreaterThan(150);
    for (const id of ids) cancelFrame(id);
    clock += 2500; // paused
    expect(ownerCost('snow')).toBe(0);
    resetFrameStats();
    expect(frameStats().owners).toEqual({});
  });
});
