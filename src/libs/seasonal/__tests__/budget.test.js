import { describe, expect, it, vi } from 'vitest';
import { LEVELS, createBudget } from '../budget.js';
import { createPerformanceManager } from '../../winter/quality.js';
import { SNOW_AUTO_CEILING, SNOW_FRAME_RATES } from '../../winter/effectConfig.js';

const SNOW = { frameRates: SNOW_FRAME_RATES, autoCeiling: SNOW_AUTO_CEILING };

// A repeatable stream of frame times: mostly on budget, with runs of slow frames, the odd
// hidden-tab gap, and a few values a broken clock could give.
function frameTimes(seed, n) {
  let x = seed;
  const next = () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
  const out = [];
  let slowRun = 0;
  for (let i = 0; i < n; i += 1) {
    const r = next();
    if (slowRun > 0) {
      slowRun -= 1;
      out.push(55 + r * 60);
    } else if (r < 0.004) {
      slowRun = 80 + Math.floor(next() * 200);
      out.push(70);
    } else if (r < 0.006) out.push(5000); // a hidden tab
    else if (r < 0.007) out.push([0, -3, NaN][Math.floor(next() * 3)]);
    else out.push(14 + next() * 24);
  }
  return out;
}

describe('the shared frame budget', () => {
  it('with one effect, behaves exactly as the snow’s own performance manager did', () => {
    for (const [seed, profile, auto] of [
      [1, 'high', true],
      [7, 'balanced', true],
      [42, 'low', true],
      [99, 'ultra', true],
      [5, 'high', false],
    ]) {
      const own = createPerformanceManager({ profile, auto });
      const seat = createBudget({ requirements: () => SNOW, log: () => {} }).join('snow', { profile, auto });
      const times = frameTimes(seed, 12000);
      times.forEach((ms, i) => {
        // Now and then the user changes things, as Settings would.
        if (i === 4000) {
          own.set('ultra');
          seat.set('ultra');
        }
        if (i === 7000) {
          own.setAuto(!auto);
          seat.setAuto(!auto);
        }
        if (i === 9000) {
          own.setAuto(auto);
          seat.setAuto(auto);
        }
        expect(seat.sample(ms)).toBe(own.sample(ms));
        expect(seat.profile).toBe(own.profile);
        expect(seat.average).toBe(own.average);
      });
      expect(seat.auto).toBe(own.auto);
    }
  });

  it('the stream really does move the quality, both ways', () => {
    const own = createPerformanceManager({ profile: 'high' });
    const seen = new Set();
    for (const ms of frameTimes(1, 12000)) {
      const change = own.sample(ms);
      if (change) seen.add(change);
    }
    expect(seen).toEqual(new Set(['down', 'up']));
  });

  it('when frames run long, the effect that costs the most steps down first, and says so', () => {
    const log = vi.fn();
    const cost = { snow: 9, rain: 2 };
    const budget = createBudget({ requirements: (o) => (o === 'snow' ? SNOW : { frameRates: { low: 30, balanced: 30, high: 30, ultra: 30 }, autoCeiling: 'ultra' }), cost: (o) => cost[o], log, now: () => 1234 });
    const snow = budget.join('snow', { profile: 'high' });
    const rain = budget.join('rain', { profile: 'high' });
    const slow = () => {
      for (let i = 0; i < 61; i += 1) expect(rain.sample(70)).toBe(null);
    };
    slow();
    expect(snow.profile).toBe('balanced');
    expect(rain.profile).toBe('high');
    expect(log).toHaveBeenCalledWith('[seasonal] snow: quality high → balanced (rain’s frames ran long, and it costs the most)');
    expect(budget.state().changes).toEqual([{ owner: 'snow', from: 'high', to: 'balanced', reason: 'rain’s frames ran long, and it costs the most', at: 1234 }]);

    // Its own cooldown, then the snow again, down to the lowest it goes.
    for (let i = 0; i < 60; i += 1) rain.sample(70);
    slow();
    expect(snow.profile).toBe('low');
    // With nothing else to lower, the slow effect lowers itself.
    for (let i = 0; i < 60; i += 1) rain.sample(70);
    let change = null;
    for (let i = 0; i < 61 && !change; i += 1) change = rain.sample(70);
    expect(change).toBe('down');
    expect(rain.profile).toBe('balanced');
    expect(log).toHaveBeenLastCalledWith('[seasonal] rain: quality high → balanced (frames ran long)');
    expect(budget.state().seats.map((s) => [s.owner, s.level, s.cost])).toEqual([
      ['snow', 'low', 9],
      ['rain', 'balanced', 2],
    ]);
  });

  it('never lowers an effect that isn’t drawing (paused, or idle) for another’s slow frames', () => {
    const log = vi.fn();
    const cost = { snow: 0, rain: 12 }; // the snow is paused: frames.js measures nothing for it
    const budget = createBudget({ requirements: (o) => (o === 'snow' ? SNOW : { frameRates: { low: 30, balanced: 30, high: 30, ultra: 30 }, autoCeiling: 'ultra' }), cost: (o) => cost[o], log });
    const snow = budget.join('snow', { profile: 'high' });
    const rain = budget.join('rain', { profile: 'low' }); // already as low as it goes
    for (let i = 0; i < 400; i += 1) expect(rain.sample(70)).toBe(null);
    expect(snow.profile).toBe('high'); // nothing measured against it, so nothing taken from it
    expect(rain.profile).toBe('low');
    expect(log).not.toHaveBeenCalled();
    // Once it draws again it's measured, and can be lowered like any other.
    cost.snow = 20;
    let i = 0;
    while (snow.profile === 'high' && i < 200) {
      rain.sample(70);
      i += 1;
    }
    expect(snow.profile).toBe('balanced');
    expect(log).toHaveBeenCalledWith('[seasonal] snow: quality high → balanced (rain’s frames ran long, and it costs the most)');
  });

  it('never lowers a quality the user chose', () => {
    const budget = createBudget({ requirements: () => SNOW, cost: (o) => (o === 'snow' ? 50 : 1), log: () => {} });
    const snow = budget.join('snow', { profile: 'ultra', auto: false });
    const rain = budget.join('rain', { profile: 'high' });
    for (let i = 0; i < 200; i += 1) {
      expect(snow.sample(200)).toBe(null);
      rain.sample(70);
    }
    expect(snow.profile).toBe('ultra');
    expect(rain.profile).toBe('low');
  });

  it('keeps what the user chose out of the console, but not out of the record', () => {
    const log = vi.fn();
    const budget = createBudget({ requirements: () => SNOW, log });
    const snow = budget.join('snow', { profile: 'high', auto: false });
    snow.set('low');
    snow.set('low');
    snow.set('sparkly');
    expect(snow.profile).toBe('low');
    expect(log).not.toHaveBeenCalled();
    expect(budget.state().changes.map((c) => [c.from, c.to, c.reason])).toEqual([['high', 'low', 'chosen']]);
  });

  it('climbs back only as high as the effect allows', () => {
    const capped = createBudget({ requirements: () => ({ ...SNOW, autoCeiling: 'balanced' }), log: () => {} }).join('snow', { profile: 'low' });
    expect(capped.ceiling).toBe('balanced');
    for (let i = 0; i < 3000; i += 1) capped.sample(10);
    expect(capped.profile).toBe('balanced');
    const unknown = createBudget({ requirements: () => ({ autoCeiling: 'max' }) }).join('snow', { profile: 'nope' });
    expect([unknown.ceiling, unknown.profile]).toEqual(['high', 'high']);
    expect(createBudget().join('x').ceiling).toBe('high');
  });

  it('uses each effect’s own frame rates', () => {
    // At 60 fps a 25 ms frame is far too long; at 30 it is fine.
    const fast = createBudget({ requirements: () => ({ frameRates: { high: 60 } }), log: () => {} }).join('a', { profile: 'high' });
    const calm = createBudget({ requirements: () => SNOW, log: () => {} }).join('b', { profile: 'high' });
    for (let i = 0; i < 200; i += 1) {
      fast.sample(28);
      calm.sample(28);
    }
    expect(fast.profile).toBe('balanced');
    expect(calm.profile).toBe('high');
  });

  it('gives a seat back when its effect stops, and tells whoever’s watching', () => {
    const budget = createBudget({ requirements: () => SNOW });
    const heard = vi.fn();
    const off = budget.subscribe(heard);
    const seat = budget.join('snow');
    expect(() => budget.join('snow')).toThrow(/already has a seat/);
    expect(budget.state().seats.map((s) => s.owner)).toEqual(['snow']);
    seat.leave();
    seat.leave();
    expect(budget.state().seats).toEqual([]);
    expect(heard).toHaveBeenCalledTimes(2);
    seat.set('low'); // a late call from a stopped effect changes nothing anyone sees
    expect(budget.state().changes).toEqual([]);
    off();
    budget.join('snow').leave();
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('has the four levels Settings offers', () => {
    expect(LEVELS).toEqual(['low', 'balanced', 'high', 'ultra']);
    expect(Object.keys(SNOW_FRAME_RATES)).toEqual(LEVELS);
  });
});
