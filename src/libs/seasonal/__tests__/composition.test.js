import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSeasonalEngine } from '../engine.js';
import { createEffectRegistry, createExperienceRegistry } from '../registry.js';
import { registerExperiences } from '../experiences/index.js';
import { normalizeSeasonal } from '../prefs.js';
import { registerRule, tableRule } from '../calendar.js';
import { SNOW_EFFECTS, SNOW_INTERACTIONS, snowConfig } from '../../winter/effectConfig.js';

// What the homepage is told about what's on (named days, greetings, countdowns, the island), how
// a base and an occasion come together, and what the engine does to the page itself
// (html[data-season], Reduce Motion), with experiences made up for the purpose: none of them
// ships with iWeb.

function store(initial) {
  let value = initial;
  const listeners = new Set();
  return {
    get: () => value,
    set(next) {
      value = next;
      for (const fn of [...listeners]) fn();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

// A page: its <html> element's data attributes, visibility, and a Reduce Motion that can change.
function fakePage({ reduced = false } = {}) {
  const listeners = new Set();
  const motion = { matches: reduced, listeners: new Set() };
  return {
    visibilityState: 'visible',
    documentElement: { dataset: {} },
    defaultView: {
      matchMedia: (q) => ({
        get matches() {
          return q.includes('reduce') && motion.matches;
        },
        addEventListener: (type, fn) => motion.listeners.add(fn),
        removeEventListener: (type, fn) => motion.listeners.delete(fn),
      }),
    },
    addEventListener: (type, fn) => listeners.add(fn),
    removeEventListener: (type, fn) => listeners.delete(fn),
    setReducedMotion(on) {
      motion.matches = on;
      for (const fn of [...motion.listeners]) fn();
    },
    get motionListeners() {
      return motion.listeners.size;
    },
  };
}

function recorder(name, log, { fail = false, throwOnCreate = false } = {}) {
  if (fail) return () => Promise.reject(new Error(`${name} failed to load`));
  return () => Promise.resolve({
    default: {
      create({ config, services }) {
        if (throwOnCreate) throw new Error(`${name} broke as it started`);
        log.push({ what: 'create', name, config, services });
        return {
          activate: ({ duration }) => new Promise((resolve) => setTimeout(resolve, duration)),
          update: (c) => log.push({ what: 'update', name, config: c }),
          deactivate: ({ duration }) => new Promise((resolve) => setTimeout(resolve, duration)),
          dispose: () => log.push({ what: 'dispose', name }),
        };
      },
    },
  });
}

const MONSOON = {
  id: 'test-monsoon',
  name: 'Monsoon',
  category: 'season',
  schedule: { type: 'annual', start: { month: 6, day: 1 }, end: { month: 9, day: 30 } },
  days: [{ at: '06-01', name: 'First rains', greeting: 'The rains are here' }],
  island: { title: 'Monsoon' },
};
const HARVEST = {
  id: 'test-harvest',
  name: 'Harvest Festival',
  category: 'holiday',
  schedule: { type: 'annual', start: { month: 8, day: 20 }, end: { month: 8, day: 31 }, main: { month: 8, day: 26 } },
  days: [{ at: 'main', name: 'Harvest Day', greeting: 'Happy Harvest' }, { at: 'main-1', name: 'Harvest Eve' }],
  island: { title: 'Harvest', countdown: 'main' },
  options: [{ id: 'garlands', label: 'Garlands', type: 'switch', default: true }],
};
const NEW_YEAR = {
  id: 'test-new-year',
  name: 'New Year',
  category: 'occasion',
  schedule: { type: 'annual', start: { month: 12, day: 28 }, end: { month: 1, day: 2 } },
  days: [
    { at: '12-31', name: 'New Year’s Eve', greeting: 'Happy New Year’s Eve' },
    { at: '01-01', name: 'New Year’s Day', greeting: 'Happy New Year' },
  ],
  island: { title: 'New Year', countdown: '01-01' },
};

function setup({ at, prefs = {}, experiences = [], page = fakePage(), christmas = {}, services = {} } = {}) {
  vi.setSystemTime(at);
  const log = [];
  const registry = createExperienceRegistry();
  registerExperiences(registry, { christmas: recorder('christmas', log, christmas) });
  for (const def of experiences) registry.register(def, { load: def.options ? recorder(def.id, log) : null });
  const effects = createEffectRegistry();
  effects.register({ id: 'snow', provides: SNOW_EFFECTS, interactions: SNOW_INTERACTIONS, load: recorder('snow', log), configure: snowConfig });
  const p = store(normalizeSeasonal(prefs));
  const api = {
    get: () => p.get(),
    subscribe: (fn) => p.subscribe(fn),
    set: (patch) => p.set(normalizeSeasonal({ ...p.get(), ...patch })),
    setOn: () => {},
  };
  const warn = vi.fn();
  const engine = createSeasonalEngine({ registry, effects, prefs: api, doc: page, warn, services });
  return { engine, log, page, p, warn };
}

describe('dates on the homepage', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const stateOn = (date, opts) => {
    const { engine } = setup({ at: date, experiences: [NEW_YEAR], ...opts });
    engine.evaluate();
    return engine.getState();
  };

  it('counts down across the new year to the next year’s day', () => {
    expect(stateOn(new Date(2026, 11, 28, 9)).occasion.countdown).toEqual({ to: '2027-01-01', days: 4 });
    expect(stateOn(new Date(2026, 11, 30, 23, 59)).occasion.countdown).toEqual({ to: '2027-01-01', days: 2 });
    expect(stateOn(new Date(2026, 11, 31, 0, 0)).occasion.countdown.days).toBe(1);
    expect(stateOn(new Date(2027, 0, 1, 0, 0)).occasion.countdown).toBeNull(); // the day itself
    expect(stateOn(new Date(2027, 0, 2, 12)).occasion.countdown).toBeNull(); // after it
  });

  it('names the days and greets on them, in whichever year they fall', () => {
    const eve = stateOn(new Date(2026, 11, 31, 18));
    expect(eve.occasion.day).toEqual({ name: 'New Year’s Eve', greeting: 'Happy New Year’s Eve' });
    expect(eve.greeting).toBe('Happy New Year’s Eve');
    const day = stateOn(new Date(2027, 0, 1, 9));
    expect(day.occasion).toMatchObject({ key: '2026-12-28', day: { name: 'New Year’s Day' } });
    expect(day.greeting).toBe('Happy New Year');
    expect(stateOn(new Date(2026, 11, 29, 9)).greeting).toBeNull();
    // A leap year changes nothing
    expect(stateOn(new Date(2028, 11, 31, 9)).greeting).toBe('Happy New Year’s Eve');
    expect(stateOn(new Date(2028, 11, 28, 9)).occasion.countdown).toEqual({ to: '2029-01-01', days: 4 });
  });

  it('turns the day over at the user’s midnight, not before', () => {
    expect(stateOn(new Date(2026, 11, 31, 23, 59, 59)).greeting).toBe('Happy New Year’s Eve');
    expect(stateOn(new Date(2027, 0, 1, 0, 0, 0)).greeting).toBe('Happy New Year');
  });

  it('counts down to a movable festival’s main day, across the new year', () => {
    registerRule('test-midwinter-fair', tableRule(['2026-01-04', '2027-01-03', '2028-01-09']));
    const fair = {
      id: 'test-fair',
      name: 'Midwinter Fair',
      category: 'occasion',
      schedule: { type: 'movable', rule: 'test-midwinter-fair', before: 10, after: 1 },
      days: [{ at: 'main', name: 'Fair Day', greeting: 'Enjoy the fair' }],
      island: { countdown: 'main' },
    };
    const s = stateOn(new Date(2026, 11, 28, 9), { experiences: [fair] });
    expect(s.occasion).toMatchObject({ id: 'test-fair', main: '2027-01-03', start: '2026-12-24', countdown: { to: '2027-01-03', days: 6 } });
    expect(s.occasion.island).toEqual({ title: 'Midwinter Fair', icon: null });
    const fairDay = stateOn(new Date(2027, 0, 3, 9), { experiences: [fair] });
    expect(fairDay.greeting).toBe('Enjoy the fair');
    expect(stateOn(new Date(2028, 0, 9, 9), { experiences: [fair] }).occasion.day.name).toBe('Fair Day'); // a different date next time
  });
});

describe('a base and an occasion together', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('shows the occasion over the base on the island, and falls back to the base’s words', () => {
    const { engine } = setup({ at: new Date(2026, 7, 24, 9), experiences: [MONSOON, HARVEST] });
    engine.evaluate();
    const s = engine.getState();
    expect(s.shown).toEqual(['test-monsoon', 'test-harvest']);
    expect(s.occasion).toMatchObject({ id: 'test-harvest', main: '2026-08-26', countdown: { to: '2026-08-26', days: 2 }, island: { title: 'Harvest', icon: null } });
    expect(s.base).toMatchObject({ id: 'test-monsoon', countdown: null, island: { title: 'Monsoon' } });
    expect(s.greeting).toBeNull();
    // On its eve, the occasion's day has a name but no greeting
    engine.evaluate();
    vi.setSystemTime(new Date(2026, 7, 25, 9));
    engine.evaluate();
    expect(engine.getState().occasion.day).toEqual({ name: 'Harvest Eve', greeting: null });
  });

  it('the base alone, on its own named day', () => {
    const { engine } = setup({ at: new Date(2026, 5, 1, 9), experiences: [MONSOON, HARVEST] });
    engine.evaluate();
    expect(engine.getState()).toMatchObject({ shown: ['test-monsoon'], occasion: null, greeting: 'The rains are here', base: { day: { name: 'First rains' } } });
  });

  it('reports what else is on but not shown, by name', () => {
    const rival = { ...HARVEST, id: 'test-other-fair', name: 'Other Fair', priority: 50, options: undefined };
    const { engine } = setup({ at: new Date(2026, 7, 24, 9), experiences: [MONSOON, HARVEST, rival] });
    engine.evaluate();
    expect(engine.getState().overlapping).toEqual([{ id: 'test-other-fair', name: 'Other Fair', role: 'occasion' }]);
  });

  it('hands an experience its options: the user’s values, or the defaults', async () => {
    const { engine, log } = setup({ at: new Date(2026, 7, 24, 9), experiences: [MONSOON, HARVEST], prefs: { experiences: { 'test-harvest': { garlands: 'yes', enabled: true } } } });
    engine.start();
    await vi.advanceTimersByTimeAsync(10);
    const created = log.find((e) => e.what === 'create' && e.name === 'test-harvest');
    expect(created.config.settings).toEqual({ garlands: true }); // 'yes' isn't a switch's value: the default
    engine.stop();
  });

  it('gives every unit the shared services', async () => {
    const budget = { join: () => ({}) };
    const { engine, log } = setup({ at: new Date(2026, 11, 24, 9), services: { budget } });
    engine.start();
    await vi.advanceTimersByTimeAsync(2000);
    for (const e of log.filter((x) => x.what === 'create')) expect(e.services.budget).toBe(budget);
    expect(log.filter((x) => x.what === 'create').map((x) => x.name).sort()).toEqual(['christmas', 'snow']);
    engine.stop();
  });
});

describe('the page’s data-season', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('is set only while the engine runs, and names everything on the page', async () => {
    const { engine, page } = setup({ at: new Date(2026, 11, 24, 9), prefs: { experiences: { 'winter-wonderland': { on: true } } } });
    engine.evaluate();
    expect(page.documentElement.dataset.season).toBeUndefined(); // not before start
    engine.start();
    expect(page.documentElement.dataset.season).toBe('winter-wonderland christmas');
    await vi.advanceTimersByTimeAsync(8000);
    expect(page.documentElement.dataset.season).toBe('winter-wonderland christmas');
    engine.stop();
    expect(page.documentElement.dataset.season).toBeUndefined();
  });

  it('stays while an experience’s decorations are leaving, and goes when they’re gone', async () => {
    const { engine, page, p } = setup({ at: new Date(2026, 11, 24, 9) });
    engine.start();
    await vi.advanceTimersByTimeAsync(8000);
    expect(page.documentElement.dataset.season).toBe('winter christmas');
    p.set(normalizeSeasonal({ ...p.get(), mode: 'off' }));
    expect(engine.getState().shown).toEqual([]);
    // Winter has no decorations to take down; Christmas's lights are still going out.
    expect(page.documentElement.dataset.season).toBe('christmas');
    await vi.advanceTimersByTimeAsync(10000);
    expect(engine.getState().units).toEqual({});
    expect(page.documentElement.dataset.season).toBeUndefined();
    engine.stop();
  });

  it('goes when an experience’s decorations fail, whether loading or starting', async () => {
    for (const christmas of [{ fail: true }, { throwOnCreate: true }]) {
      // Christmas alone (Winter switched off): nothing left on the page.
      const alone = setup({ at: new Date(2026, 11, 24, 9), christmas, prefs: { experiences: { winter: { enabled: false } } } });
      alone.engine.start();
      await vi.advanceTimersByTimeAsync(2000);
      expect(alone.engine.getState().units['experience:christmas']).toBe('failed');
      expect(alone.page.documentElement.dataset.season).toBeUndefined();
      expect(alone.warn).toHaveBeenCalled();
      alone.engine.stop();
      // Over Winter: the season stays.
      const { engine, page } = setup({ at: new Date(2026, 11, 24, 9), christmas });
      engine.start();
      await vi.advanceTimersByTimeAsync(2000);
      expect(engine.getState().units['experience:christmas']).toBe('failed');
      expect(page.documentElement.dataset.season).toBe('winter');
      engine.stop();
    }
  });

  it('isn’t there at all with nothing on', async () => {
    const { engine, page } = setup({ at: new Date(2026, 6, 1, 9) });
    engine.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(page.documentElement.dataset.season).toBeUndefined();
    engine.stop();
  });
});

describe('Reduce Motion', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('holds everything still while the system asks, followed live, as Animations off does', async () => {
    const page = fakePage({ reduced: true });
    const { engine, log } = setup({ at: new Date(2026, 11, 24, 9), page });
    engine.start();
    await vi.advanceTimersByTimeAsync(2000);
    expect(log.find((e) => e.what === 'create' && e.name === 'christmas').config.animations).toBe(false);
    expect(log.find((e) => e.what === 'create' && e.name === 'snow').config.animations).toBe(false);
    expect(engine.getState().motion).toBe(false);
    page.setReducedMotion(false);
    expect(engine.getState().motion).toBe(true);
    const updates = log.filter((e) => e.what === 'update');
    expect(updates.some((e) => e.name === 'christmas' && e.config.animations === true)).toBe(true);
    expect(updates.some((e) => e.name === 'snow' && e.config.animations === true)).toBe(true);
    engine.stop();
    expect(page.motionListeners).toBe(0);
  });
});
