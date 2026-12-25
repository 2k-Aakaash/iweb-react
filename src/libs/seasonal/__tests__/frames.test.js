import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cancelDrawnFrame,
  cancelFrame,
  frameStats,
  markDrawn,
  ownerCost,
  requestDrawnFrame,
  requestFrame,
  resetFrameStats,
} from '../frames.js';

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

describe('a follower: an update now and then, in a frame that’s drawn anyway', () => {
  let pending;
  let clock = 1e6; // only goes forward, like performance.now(), from test to test
  let ids;
  let follows;
  let drawn;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    pending = null;
    clock += 1e5;
    ids = [];
    follows = [];
    drawn = new Set();
    vi.stubGlobal('requestAnimationFrame', (fn) => {
      pending = fn;
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {
      pending = null;
    });
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    resetFrameStats();
  });

  afterEach(() => {
    for (const id of ids) cancelFrame(id);
    for (const id of follows) cancelDrawnFrame(id);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const frame = () => {
    const fn = pending;
    pending = null;
    fn?.(clock);
  };
  const follow = (cb, opts) => {
    const id = requestDrawnFrame(cb, 'lights', opts);
    follows.push(id);
    return id;
  };
  // Snow that draws every `every`-th frame of a 100 Hz display, and asks for every frame.
  const snow = (every) => {
    let n = 0;
    const draw = () => {
      n += 1;
      if (n % every === 0) {
        markDrawn();
        drawn.add(clock);
      }
      ids.push(requestFrame(draw, 'snow'));
    };
    ids.push(requestFrame(draw, 'snow'));
  };
  const run = (ms) => {
    for (let end = clock + ms; clock < end; ) {
      clock += 10;
      vi.advanceTimersByTime(10);
      frame();
    }
  };

  it('runs only in frames the snow draws, and no more often than asked', () => {
    snow(4); // drawn every 40 ms
    run(100);
    const times = [];
    const tick = (t) => {
      times.push(t);
      follow(tick, { minIntervalMs: 100 });
    };
    follow(tick, { minIntervalMs: 100 });
    run(1000);
    expect(times.length).toBeGreaterThanOrEqual(7);
    expect(times.length).toBeLessThanOrEqual(9);
    for (const t of times) expect(drawn.has(t)).toBe(true); // each in a drawn frame
    for (let i = 1; i < times.length; i += 1) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(100);
  });

  it('asks for no frames of its own while the snow draws', () => {
    snow(4);
    run(100);
    let asked = 0;
    vi.stubGlobal('requestAnimationFrame', (fn) => {
      asked += 1;
      pending = fn;
      return asked;
    });
    const tick = () => follow(tick, { minIntervalMs: 100 });
    follow(tick, { minIntervalMs: 100 });
    run(1000);
    expect(asked).toBe(100); // the snow's frames, one a frame: nothing more
    expect(frameStats().following).toBe(1);
  });

  it('gets a frame of its own when nothing draws', () => {
    const times = [];
    const tick = (t) => {
      times.push(t);
      follow(tick, { minIntervalMs: 100 });
    };
    follow(tick, { minIntervalMs: 100 });
    run(1000);
    // Every 100 ms (and the frame after it): no snow to wait for.
    expect(times.length).toBeGreaterThanOrEqual(8);
    expect(times.length).toBeLessThanOrEqual(10);
    expect(frameStats().owners.lights.frames).toBe(times.length);
  });

  it('waits no longer than maxWaitMs for a frame when the snow stalls', () => {
    snow(4);
    const times = [];
    const tick = (t) => {
      times.push(t);
      follow(tick, { minIntervalMs: 100, maxWaitMs: 250 });
    };
    follow(tick, { minIntervalMs: 100, maxWaitMs: 250 });
    run(400);
    for (const id of ids) cancelFrame(id); // the snow stalls
    ids = [];
    const before = times.length;
    const stalledAt = clock;
    run(600);
    const during = times.slice(before);
    expect(during.length).toBeGreaterThanOrEqual(2);
    expect(during[0] - stalledAt).toBeLessThanOrEqual(260);
  });

  it('can be withdrawn, timer and all', () => {
    const cb = vi.fn();
    const id = follow(cb);
    cancelDrawnFrame(id);
    run(1000);
    expect(cb).not.toHaveBeenCalled();
    expect(frameStats().following).toBe(0);
    expect(pending).toBe(null);
  });

  it('keeps going when a follower fails', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    snow(1);
    const ran = vi.fn();
    follow(() => {
      throw new Error('boom');
    }, { minIntervalMs: 20 });
    follow(ran, { minIntervalMs: 20 });
    run(100);
    expect(ran).toHaveBeenCalledTimes(1);
    expect(err).toHaveBeenCalled();
  });
});
