import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Monsoon: iWeb's second season, drawn by the rain (libs/rain). Its registration, its calendar in
// each region, how it composes with everything else, and its lifecycle in the Seasonal Engine
// (with modules that record what's done to them). Winter and Christmas must be as they were.

class MemoryStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(k) {
    return this.map.has(String(k)) ? this.map.get(String(k)) : null;
  }
  setItem(k, v) {
    this.map.set(String(k), String(v));
  }
  removeItem(k) {
    this.map.delete(String(k));
  }
  clear() {
    this.map.clear();
  }
}
Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true, writable: true });

const { activeProviders, calendarWindows, experiencesUsing, islandInfo, seasonalEffects, seasonalExperiences } = await import('../index.js');
const { createSeasonalEngine } = await import('../engine.js');
const { createEffectRegistry, createExperienceRegistry } = await import('../registry.js');
const { registerExperiences } = await import('../experiences/index.js');
const { nextExperience, resolveExperiences } = await import('../resolver.js');
const { normalizeSeasonal } = await import('../prefs.js');
const { addDays, fromISO, toISO } = await import('../calendar.js');
const { RAIN_AUTO_CEILING, RAIN_EFFECTS, RAIN_FRAME_RATES, rainConfig } = await import('../../rain/effectConfig.js');
const { RAIN_DEFAULTS, rainPref } = await import('../../rain/prefs.js');
const { PROFILES } = await import('../../rain/quality.js');
const { SNOW_EFFECTS, SNOW_INTERACTIONS, snowConfig } = await import('../../winter/effectConfig.js');
const { allPrefs } = await import('../../prefs/storedPref.js');
const { dayLabel, seasonalSummary, windowsText } = await import('../../../components/settings/seasonsText.js');

const d = (iso) => fromISO(iso);
const prefs = (over = {}) => ({ ...normalizeSeasonal({}), ...over });
const ids = (res) => res.shown.map((e) => e.id);

function iweb() {
  const registry = createExperienceRegistry();
  registerExperiences(registry, { christmas: async () => ({}) });
  return registry;
}
const resolveIn = (region, iso, p = prefs(), extra = {}) => resolveExperiences({ registry: iweb(), date: d(iso), prefs: p, region, ...extra });
const monsoonOn = (region, iso) => ids(resolveIn(region, iso)).includes('monsoon');

describe('Monsoon, as iWeb registers it', () => {
  it('is a season: a base that follows each region’s monsoon, drawn by the rain, with nothing to load of its own', () => {
    const m = seasonalExperiences.get('monsoon');
    expect(m).toMatchObject({
      id: 'monsoon',
      name: 'Monsoon',
      category: 'season',
      role: 'base',
      schedule: { type: 'season', season: 'monsoon' },
      regions: ['all'],
      effects: RAIN_EFFECTS,
      interactions: [],
      island: { icon: 'rain' },
    });
    expect(m.transitions.enter).toMatchObject({ type: 'fade', effectsDuration: 6000 });
    expect(m.transitions.exit).toMatchObject({ type: 'fade', effectsDuration: 4000 });
    expect(m.soundscape ?? null).toBeNull(); // no sound of its own
    expect(seasonalExperiences.loader('monsoon')).toBeFalsy();
    // In Settings' order: the holiday, the seasons, then what's switched on by hand.
    expect(seasonalExperiences.list().map((e) => e.id)).toEqual(['christmas', 'winter', 'monsoon', 'winter-wonderland']);
  });

  it('is drawn by one provider, the rain, at its own frame rates, in the shared frame budget', async () => {
    const rain = seasonalEffects.get('rain');
    expect(rain).toMatchObject({ id: 'rain', name: 'Rain', provides: RAIN_EFFECTS, interactions: [], frameRates: RAIN_FRAME_RATES, autoCeiling: RAIN_AUTO_CEILING });
    expect(rain.settings).toBe(rainPref);
    for (const e of RAIN_EFFECTS) expect(seasonalEffects.providerOf(e).id).toBe('rain');
    // Its quality profiles draw at the rates it gave the budget.
    for (const level of ['low', 'balanced', 'high', 'ultra']) expect([level, PROFILES[level].fps]).toEqual([level, RAIN_FRAME_RATES[level]]);
    // Fetched only when something on asks for it: a module with the Seasonal Engine's create().
    const mod = await rain.load();
    expect(typeof mod.default.create).toBe('function');
  });

  it('keeps the rain’s settings, and includes them in backups', () => {
    expect(allPrefs().get('rain_settings')).toBe(rainPref);
    expect(rainPref.get()).toEqual({ ...RAIN_DEFAULTS });
    expect(RAIN_DEFAULTS.lightning).toBe(false); // flashes only for those who ask for them
    // The backup imports the rain's settings, so they're registered whatever else has loaded.
    const backup = readFileSync(new URL('../../backupService.js', import.meta.url), 'utf8');
    expect(backup).toMatch(/import '\.\/rain\/prefs';/);
  });

  it('leaves Winter, Christmas and the snow as they were', () => {
    expect(seasonalExperiences.get('winter')).toMatchObject({ category: 'season', role: 'base', schedule: { type: 'season', season: 'winter' }, effects: SNOW_EFFECTS, island: { icon: 'snowflake' } });
    expect(seasonalExperiences.get('christmas')).toMatchObject({ category: 'holiday', role: 'occasion', effects: [] });
    expect(seasonalExperiences.get('christmas').soundscape.scene).toBe('fireside');
    expect(seasonalEffects.get('snow')).toMatchObject({ provides: SNOW_EFFECTS, interactions: SNOW_INTERACTIONS });
    for (const e of SNOW_EFFECTS) expect(seasonalEffects.providerOf(e).id).toBe('snow');
    expect(experiencesUsing('snow').map((e) => e.id)).toEqual(['winter', 'winter-wonderland']);
    expect(experiencesUsing('rain').map((e) => e.id)).toEqual(['monsoon']);
  });
});

// Each region's monsoon months, from regions.js: the calendar is the only thing it goes by.
const MONSOONS = {
  india: [['2026-06-01', '2026-09-30']],
  'tropical-north': [['2026-05-01', '2026-10-31']],
  'tropical-south': [['2026-11-01', '2027-04-30']],
  equatorial: [
    ['2026-12-01', '2027-02-28'], // the north-east monsoon
    ['2027-05-01', '2027-09-30'], // the south-west monsoon
  ],
  'east-africa': [
    ['2027-03-01', '2027-05-31'], // the long rains
    ['2027-10-01', '2027-12-31'], // the short rains
  ],
};
const before = (iso) => toISO(addDays(d(iso), -1));
const after = (iso) => toISO(addDays(d(iso), 1));

describe('Monsoon’s calendar: each region’s own monsoon months, and nothing else', () => {
  for (const [region, windows] of Object.entries(MONSOONS)) {
    for (const [start, end] of windows) {
      it(`${region}: on from ${start} to ${end}, gently at first, easing at the end`, () => {
        expect([before(start), monsoonOn(region, before(start))]).toEqual([before(start), false]);
        const first = resolveIn(region, start);
        expect(first.base).toMatchObject({ id: 'monsoon', source: 'calendar' });
        expect(first.base.occurrence.key).toBe(start);
        expect(first.base.level).toBeCloseTo(0.4); // its first day: lighter rain
        const last = resolveIn(region, end);
        expect(last.base).toMatchObject({ id: 'monsoon' });
        expect(last.base.occurrence.key).toBe(start); // the same monsoon
        expect(last.base.level).toBeCloseTo(0.45); // its last day: easing
        expect([after(end), monsoonOn(region, after(end))]).toEqual([after(end), false]);
      });
    }
  }

  it('settles in over its first ten days and eases over its last fortnight (India)', () => {
    const level = (iso) => resolveIn('india', iso).base.level;
    expect(level('2026-06-01')).toBeCloseTo(0.4);
    expect(level('2026-06-06')).toBeCloseTo(0.575);
    expect(level('2026-06-11')).toBeCloseTo(0.75);
    expect(level('2026-07-15')).toBeCloseTo(0.75);
    expect(level('2026-09-16')).toBeCloseTo(0.75);
    expect(level('2026-09-23')).toBeCloseTo(0.6);
    expect(level('2026-09-30')).toBeCloseTo(0.45);
  });

  it('never comes by itself where there’s no monsoon, nor between the two monsoons', () => {
    for (const region of ['north', 'south']) {
      for (let day = d('2027-01-01'); day.y === 2027; day = addDays(day, 1)) {
        if (monsoonOn(region, toISO(day))) throw new Error(`Monsoon in the ${region} on ${toISO(day)}`);
      }
    }
    // The equator's inter-monsoon months: neither monsoon.
    for (const iso of ['2027-03-01', '2027-04-15', '2027-04-30', '2027-10-01', '2027-11-15', '2027-11-30']) expect([iso, monsoonOn('equatorial', iso)]).toEqual([iso, false]);
    // East Africa's dry seasons.
    for (const iso of ['2027-01-01', '2027-02-15', '2027-06-01', '2027-08-15', '2027-09-30']) expect([iso, monsoonOn('east-africa', iso)]).toEqual([iso, false]);
    // India's post-monsoon months and its winter and summer.
    for (const iso of ['2026-10-01', '2026-11-30', '2026-12-25', '2027-03-15', '2027-05-31']) expect([iso, monsoonOn('india', iso)]).toEqual([iso, false]);
  });

  it('is on for exactly the days of the region’s monsoon seasons (a leap year)', () => {
    const days = (region) => {
      let n = 0;
      for (let day = d('2028-01-01'); day.y === 2028; day = addDays(day, 1)) if (monsoonOn(region, toISO(day))) n += 1;
      return n;
    };
    expect(Object.fromEntries(Object.keys(MONSOONS).map((r) => [r, days(r)]))).toEqual({ india: 122, 'tropical-north': 184, 'tropical-south': 182, equatorial: 244, 'east-africa': 184 });
    expect(monsoonOn('equatorial', '2028-02-29')).toBe(true); // a leap year's last day of February
    expect(monsoonOn('equatorial', '2028-03-01')).toBe(false);
  });

  it('comes next where it’s due', () => {
    expect(nextExperience({ registry: iweb(), date: d('2026-12-24'), prefs: prefs(), region: 'tropical-north' })).toMatchObject({ id: 'monsoon', start: { y: 2027, m: 5, d: 1 } });
    expect(nextExperience({ registry: iweb(), date: d('2027-01-01'), prefs: prefs(), region: 'india' })).toMatchObject({ id: 'monsoon', start: { y: 2027, m: 6, d: 1 } });
  });
});

describe('Monsoon with everything else: one base at a time, always', () => {
  it('Christmas comes over it where it’s the monsoon at Christmas: the lights over the rain, never snow', () => {
    const res = resolveIn('tropical-south', '2026-12-25');
    expect(ids(res)).toEqual(['monsoon', 'christmas']);
    expect(res.base.level).toBeCloseTo(0.75);
    expect(res.composed.effects).toEqual(RAIN_EFFECTS);
    // The effects run at the fuller of the two (as the snow does under Christmas): the rain is
    // a little heavier on Christmas Day than the monsoon alone would have it.
    expect(res.composed.level).toBe(1);
    expect(res.composed.transitions).toBe(res.occasion.config.transitions);
    expect(res.composed.soundscape.scene).toBe('fireside'); // Christmas's, offered as ever; the rain has none
  });

  it('chosen by hand, it stands in for the season: in a northern December, rain instead of the snow', () => {
    const res = resolveIn('north', '2026-12-24', prefs({ mode: 'manual', manual: 'monsoon' }));
    expect(ids(res)).toEqual(['monsoon', 'christmas']);
    expect(res.base).toMatchObject({ id: 'monsoon', source: 'manual', level: 1 });
    expect(res.composed.effects).toEqual(RAIN_EFFECTS);
    expect(res.overlapping).toEqual([]); // Winter isn't waiting underneath
    // And the other way round: Winter chosen in India's monsoon has no rain under it.
    const winter = resolveIn('india', '2026-07-15', prefs({ mode: 'manual', manual: 'winter' }));
    expect(ids(winter)).toEqual(['winter']);
    expect(winter.composed.effects).toEqual(SNOW_EFFECTS);
  });

  it('Winter Wonderland, switched on, shows in its place: snow, not rain', () => {
    const res = resolveIn('india', '2026-07-15', prefs({ experiences: { 'winter-wonderland': { on: true } } }));
    expect(ids(res)).toEqual(['winter-wonderland']);
    expect(res.overlapping).toEqual(['monsoon']);
    expect(res.composed.effects).toEqual(SNOW_EFFECTS);
  });

  it('off, turned off, or turned off for this monsoon: no rain', () => {
    expect(ids(resolveIn('tropical-south', '2026-12-25', prefs({ mode: 'off' })))).toEqual([]);
    const disabled = resolveIn('tropical-south', '2026-12-25', prefs({ experiences: { monsoon: { enabled: false } } }));
    expect([ids(disabled), disabled.composed.effects]).toEqual([['christmas'], []]);
    const snoozed = prefs({ snoozed: { monsoon: '2026-11-01' } });
    expect(ids(resolveIn('tropical-south', '2026-12-25', snoozed))).toEqual(['christmas']);
    expect(ids(resolveIn('tropical-south', '2027-04-30', snoozed))).toEqual([]); // the rest of this one
    expect(ids(resolveIn('tropical-south', '2027-11-05', snoozed))).toEqual(['monsoon']); // the next comes by itself
  });

  it('previews anywhere, at its fullest, for the session', () => {
    const res = resolveIn('north', '2026-07-15', prefs({ mode: 'off' }), { preview: 'monsoon' });
    expect(res.mode).toBe('preview');
    expect(ids(res)).toEqual(['monsoon']);
    expect(res.base).toMatchObject({ source: 'preview', level: 1 });
    expect(res.composed.effects).toEqual(RAIN_EFFECTS);
  });
});

describe('Monsoon on the homepage (iWeb’s own engine)', () => {
  // iWeb's experiences and effects, in an engine of their own on a given day (at noon).
  function stateOn(iso, over = {}) {
    const p = normalizeSeasonal({ ...over });
    const engine = createSeasonalEngine({
      registry: seasonalExperiences,
      effects: seasonalEffects,
      prefs: { get: () => p, subscribe: () => () => {}, set() {}, setOn() {} },
      now: () => new Date(`${iso}T12:00:00`),
      doc: null,
    });
    engine.evaluate();
    return engine.getState();
  }
  const day = (iso) => dayLabel(iso);

  it('puts the rain on the island, with Christmas’s countdown over it at Christmas', () => {
    expect(islandInfo(stateOn('2026-07-15', { region: 'india' }))).toEqual({ id: 'monsoon', title: 'Monsoon', icon: 'rain', day: null, daysLeft: null, until: '2026-09-30', preview: false });
    expect(islandInfo(stateOn('2026-12-20', { region: 'tropical-south' }))).toMatchObject({ id: 'christmas', daysLeft: 5 });
    expect(activeProviders(stateOn('2026-07-15', { region: 'india' }))).toEqual(['rain']);
    expect(activeProviders(stateOn('2026-12-24', { region: 'tropical-south' }))).toEqual(['rain']);
    expect(activeProviders(stateOn('2026-12-24'))).toEqual(['snow']); // the north: Winter's, as ever
  });

  it('says in Settings what’s on, with the monsoon’s own end', () => {
    expect(seasonalSummary(stateOn('2026-07-15', { region: 'india' }))).toBe(`On now: Monsoon, until ${day('2026-09-30')}.`);
    expect(seasonalSummary(stateOn('2026-12-24', { region: 'tropical-south' }))).toBe(`On now: Christmas, until ${day('2026-12-26')}, and Monsoon, until ${day('2027-04-30')}.`);
    expect(seasonalSummary(stateOn('2026-07-15', { mode: 'manual', manual: 'monsoon' }))).toBe('Showing Monsoon, as you chose.');
  });

  it('tells in Settings when it comes each year: both monsoons, where a region has two', () => {
    const windows = (iso, region) => calendarWindows('monsoon', stateOn(iso, { region }));
    const span = (start, end) => ({ start, end });
    expect(windows('2026-07-15', 'india')).toEqual([span('2026-06-01', '2026-09-30')]);
    // In the south-west monsoon, then the north-east one; between them (the inter-monsoon), the next two.
    expect(windows('2026-07-15', 'equatorial')).toEqual([span('2026-05-01', '2026-09-30'), span('2026-12-01', '2027-02-28')]);
    expect(windows('2026-04-15', 'equatorial')).toEqual([span('2026-05-01', '2026-09-30'), span('2026-12-01', '2027-02-28')]);
    expect(windows('2026-07-15', 'east-africa')).toEqual([span('2026-10-01', '2026-12-31'), span('2027-03-01', '2027-05-31')]);
    expect(windows('2026-07-15', 'tropical-south')).toEqual([span('2026-11-01', '2027-04-30')]);
    expect(windows('2026-07-15', 'north')).toEqual([]);
    expect(calendarWindows('winter', stateOn('2026-07-15', { region: 'north' }))).toEqual([span('2026-12-01', '2027-02-28')]);
    expect(calendarWindows('christmas', stateOn('2026-07-15', { region: 'north' }))).toEqual([span('2026-12-15', '2026-12-26')]);
    expect(calendarWindows('winter-wonderland', stateOn('2026-07-15', { region: 'north' }))).toEqual([]); // manual: no calendar
    expect(windowsText(windows('2026-07-15', 'equatorial'))).toBe(`from ${day('2026-05-01')} to ${day('2026-09-30')}, and from ${day('2026-12-01')} to ${day('2027-02-28')}`);
    expect(windowsText(windows('2026-07-15', 'india'))).toBe(`from ${day('2026-06-01')} to ${day('2026-09-30')}`);
    expect(windowsText([])).toBe('');
  });
});

// ── The lifecycle: the Seasonal Engine with modules that record what's done to them ──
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
    get listening() {
      return listeners.size;
    },
  };
}

function fakeDocument() {
  const listeners = new Set();
  return {
    visibilityState: 'visible',
    addEventListener: (type, fn) => type === 'visibilitychange' && listeners.add(fn),
    removeEventListener: (type, fn) => listeners.delete(fn),
    show(state) {
      this.visibilityState = state;
      for (const fn of [...listeners]) fn();
    },
    get listening() {
      return listeners.size;
    },
  };
}

// A module recording what's done to it. `late`: it finishes leaving that many ms after its time
// (as a real effect does, in its last drawn frame).
function fakeModule(name, log, { fail = false, late = 0 } = {}) {
  if (fail) return Promise.reject(new Error(`${name} failed to load`));
  return Promise.resolve({
    default: {
      create({ config }) {
        log.push({ what: 'create', name, config, at: Date.now() });
        return {
          activate: ({ duration }) => {
            log.push({ what: 'activate', name, duration, at: Date.now() });
            return new Promise((resolve) => setTimeout(resolve, duration));
          },
          update: (c) => log.push({ what: 'update', name, config: c, at: Date.now() }),
          pause: () => log.push({ what: 'pause', name, at: Date.now() }),
          resume: () => log.push({ what: 'resume', name, at: Date.now() }),
          deactivate: ({ duration }) => {
            log.push({ what: 'deactivate', name, duration, at: Date.now() });
            return new Promise((resolve) => setTimeout(resolve, duration + late));
          },
          dispose: () => log.push({ what: 'dispose', name, at: Date.now() }),
        };
      },
    },
  });
}

function setup({ at, prefs: initial = {}, rainFails = false, late = 0 } = {}) {
  vi.setSystemTime(at);
  const log = [];
  const registry = createExperienceRegistry();
  registerExperiences(registry, { christmas: () => fakeModule('christmas', log) });
  const effects = createEffectRegistry();
  effects.register({ id: 'snow', provides: SNOW_EFFECTS, interactions: SNOW_INTERACTIONS, settings: store({ intensity: 'moderate', wind: 40 }), load: () => fakeModule('snow', log, { late }), configure: snowConfig });
  const rainSettings = store({ ...RAIN_DEFAULTS });
  effects.register({ id: 'rain', provides: RAIN_EFFECTS, frameRates: RAIN_FRAME_RATES, autoCeiling: RAIN_AUTO_CEILING, settings: rainSettings, load: () => fakeModule('rain', log, { fail: rainFails, late }), configure: rainConfig });
  const p = store(normalizeSeasonal(initial));
  const api = {
    get: () => p.get(),
    subscribe: (fn) => p.subscribe(fn),
    set: (patch) => p.set(normalizeSeasonal({ ...p.get(), ...patch })),
    setOn: () => {},
  };
  const doc = fakeDocument();
  const warn = vi.fn();
  const engine = createSeasonalEngine({ registry, effects, prefs: api, doc, warn });
  return { engine, log, p, api, doc, rainSettings, warn };
}

const what = (log, name) => log.filter((e) => !name || e.name === name).map((e) => `${e.what} ${e.name}`);
const count = (log, w, n) => log.filter((e) => e.what === w && e.name === n).length;
const first = (log, w, n) => log.find((e) => e.what === w && e.name === n);
const last = (log, w, n) => log.filter((e) => e.what === w && e.name === n).at(-1);

// Whether entry `a` came after entry `b` in the log: by order, not the fake clock (two in the
// same tick share a time). Both must be there.
const cameAfter = (log, a, b) => Boolean(a && b) && log.indexOf(a) > log.indexOf(b);

// The snow and the rain each on the page from its create to its dispose: never at the same time
// (by the log's order).
function neverTogether(log) {
  const spans = (name) => {
    const out = [];
    log.forEach((e, i) => {
      if (e.name !== name) return;
      if (e.what === 'create') out.push([i, Infinity]);
      else if (e.what === 'dispose') out[out.length - 1][1] = i;
    });
    return out;
  };
  for (const [a0, a1] of spans('snow')) for (const [b0, b1] of spans('rain')) if (a0 < b1 && b0 < a1) return false;
  return true;
}

describe('Monsoon, as the Seasonal Engine runs it', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('arrives by itself at midnight on its first day: the rain, gently', async () => {
    const { engine, log } = setup({ at: new Date(2026, 4, 31, 23, 59, 30), prefs: { region: 'india' } });
    engine.start();
    await vi.advanceTimersByTimeAsync(20000);
    expect(log).toEqual([]);
    expect(engine.getState()).toMatchObject({ shown: [], season: { id: 'summer', next: { id: 'monsoon', start: '2026-06-01' } } });
    await vi.advanceTimersByTimeAsync(20000);
    expect(engine.getState()).toMatchObject({ today: '2026-06-01', shown: ['monsoon'], base: { id: 'monsoon', source: 'calendar', level: 0.4, start: '2026-06-01', end: '2026-09-30' } });
    expect(what(log)).toEqual(['create rain', 'activate rain']);
    const [rain, arrive] = log;
    expect(rain.config).toEqual(rainConfig({ effects: RAIN_EFFECTS, level: 0.4, quality: 'auto', animations: true, settings: RAIN_DEFAULTS }));
    expect(rain.config).toMatchObject({ rain: expect.closeTo(0.76), overcast: expect.closeTo(0.79), drops: true, lightning: false, intensity: 'moderate' });
    expect(arrive.duration).toBe(6000); // Monsoon's own, slow arrival
    await vi.advanceTimersByTimeAsync(6000);
    expect(engine.getState().units).toEqual({ 'effect:rain': 'active' }); // nothing of its own to load: one unit
    engine.stop();
  });

  it('settles in day by day: the rain is updated at midnight, never restarted', async () => {
    const { engine, log } = setup({ at: new Date(2026, 5, 4, 23, 59, 0), prefs: { region: 'india' } });
    engine.start();
    await vi.advanceTimersByTimeAsync(7000);
    const before = first(log, 'create', 'rain').config.rain;
    await vi.advanceTimersByTimeAsync(60000);
    expect(last(log, 'update', 'rain').config.rain).toBeGreaterThan(before);
    expect(count(log, 'create', 'rain')).toBe(1);
    engine.stop();
  });

  it('leaves by itself at midnight after its last day: the rain dies away, and all is given back', async () => {
    const { engine, log } = setup({ at: new Date(2026, 8, 30, 23, 59, 0), prefs: { region: 'india' } });
    engine.start();
    await vi.advanceTimersByTimeAsync(10000);
    expect(engine.getState().level).toBeCloseTo(0.45);
    await vi.advanceTimersByTimeAsync(60000);
    await vi.advanceTimersByTimeAsync(10000);
    expect(what(log)).toEqual(['create rain', 'activate rain', 'deactivate rain', 'dispose rain']);
    expect(log[2].duration).toBe(4000); // Monsoon's own, slow leaving
    expect(engine.getState()).toMatchObject({ today: '2026-10-01', shown: [], units: {}, season: { id: 'post-monsoon' } });
    expect(vi.getTimerCount()).toBe(1); // the calendar's
    engine.stop();
  });

  it('at Christmas in the southern tropics: the lights first, then the rain', async () => {
    const { engine, log } = setup({ at: new Date(2026, 11, 24, 10, 0, 0), prefs: { region: 'tropical-south' } });
    engine.start();
    expect(engine.getState().units).toEqual({ 'experience:christmas': 'loading', 'effect:rain': 'waiting' });
    await vi.advanceTimersByTimeAsync(700);
    expect(what(log)).toEqual(['create christmas', 'activate christmas', 'create rain', 'activate rain']);
    expect(first(log, 'create', 'rain').config.rain).toBeCloseTo(1); // at Christmas's fuller level
    expect(first(log, 'activate', 'rain').duration).toBe(4500); // Christmas's transitions, as with the snow
    await vi.advanceTimersByTimeAsync(4500);
    expect(engine.getState().units).toEqual({ 'experience:christmas': 'active', 'effect:rain': 'active' });
    expect(count(log, 'create', 'snow')).toBe(0);
    engine.stop();
  });

  it('a change of region between winter and the monsoon: one leaves before the other comes, never both', async () => {
    const { engine, log, api } = setup({ at: new Date(2026, 11, 24, 10, 0, 0) });
    engine.start();
    await vi.advanceTimersByTimeAsync(6000);
    expect(engine.getState().units).toEqual({ 'experience:christmas': 'active', 'effect:snow': 'active' });
    api.set({ region: 'tropical-south' });
    await vi.advanceTimersByTimeAsync(10000);
    expect(engine.getState()).toMatchObject({ region: { id: 'tropical-south' }, shown: ['monsoon', 'christmas'], effects: RAIN_EFFECTS, units: { 'experience:christmas': 'active', 'effect:rain': 'active' } });
    expect(cameAfter(log, first(log, 'create', 'rain'), first(log, 'dispose', 'snow'))).toBe(true); // out, then in
    api.set({ region: 'north' });
    await vi.advanceTimersByTimeAsync(10000);
    expect(engine.getState()).toMatchObject({ shown: ['winter', 'christmas'], units: { 'experience:christmas': 'active', 'effect:snow': 'active' } });
    expect(cameAfter(log, last(log, 'create', 'snow'), first(log, 'dispose', 'rain'))).toBe(true);
    expect(neverTogether(log)).toBe(true);
    expect(count(log, 'create', 'christmas')).toBe(1); // the lights stayed up throughout
    expect(count(log, 'create', 'rain')).toBe(count(log, 'dispose', 'rain'));
    engine.stop();
  });

  it('each finishing leaving a frame after its time (as real effects do): the other still waits until it has gone', async () => {
    const { engine, log, api } = setup({ at: new Date(2026, 11, 24, 10, 0, 0), prefs: { region: 'tropical-south' }, late: 30 });
    engine.start();
    await vi.advanceTimersByTimeAsync(6000);
    api.set({ region: 'north' });
    await vi.advanceTimersByTimeAsync(10000);
    expect(engine.getState().units).toEqual({ 'experience:christmas': 'active', 'effect:snow': 'active' });
    expect(cameAfter(log, first(log, 'create', 'snow'), first(log, 'dispose', 'rain'))).toBe(true);
    api.set({ region: 'tropical-south' });
    await vi.advanceTimersByTimeAsync(10000);
    expect(engine.getState().units).toEqual({ 'experience:christmas': 'active', 'effect:rain': 'active' });
    expect(neverTogether(log)).toBe(true);
    engine.stop();
  });

  it('Monsoon switched off, then the region changed while the rain still leaves: the snow waits for it', async () => {
    const { engine, log, api, p } = setup({ at: new Date(2026, 11, 24, 10, 0, 0), prefs: { region: 'tropical-south' } });
    engine.start();
    await vi.advanceTimersByTimeAsync(6000);
    p.set(normalizeSeasonal({ ...p.get(), experiences: { ...p.get().experiences, monsoon: { enabled: false } } }));
    await vi.advanceTimersByTimeAsync(500); // the rain on its way out
    expect(engine.getState().units['effect:rain']).toBe('exiting');
    api.set({ region: 'north' });
    await vi.advanceTimersByTimeAsync(500);
    expect(engine.getState().units).toMatchObject({ 'effect:rain': 'exiting', 'effect:snow': 'waiting' });
    await vi.advanceTimersByTimeAsync(10000);
    expect(engine.getState().units).toEqual({ 'experience:christmas': 'active', 'effect:snow': 'active' });
    expect(cameAfter(log, first(log, 'create', 'snow'), first(log, 'dispose', 'rain'))).toBe(true);
    expect(neverTogether(log)).toBe(true);
    engine.stop();
  });

  it('Manual: Monsoon in place of Winter, then Winter in place of Monsoon, then Automatic again', async () => {
    const { engine, log, api } = setup({ at: new Date(2026, 11, 20, 10, 0, 0), prefs: { mode: 'manual', manual: 'monsoon' } });
    engine.start();
    await vi.advanceTimersByTimeAsync(8000);
    expect(engine.getState()).toMatchObject({ mode: 'manual', shown: ['monsoon', 'christmas'], base: { id: 'monsoon', source: 'manual', level: 1 } });
    expect(Object.keys(engine.getState().units).sort()).toEqual(['effect:rain', 'experience:christmas']);
    api.set({ manual: 'winter' });
    await vi.advanceTimersByTimeAsync(10000);
    expect(engine.getState()).toMatchObject({ shown: ['winter', 'christmas'], units: { 'experience:christmas': 'active', 'effect:snow': 'active' } });
    api.set({ manual: 'monsoon' });
    await vi.advanceTimersByTimeAsync(10000);
    api.set({ mode: 'auto' });
    await vi.advanceTimersByTimeAsync(10000);
    expect(engine.getState()).toMatchObject({ mode: 'auto', shown: ['winter', 'christmas'], units: { 'experience:christmas': 'active', 'effect:snow': 'active' } });
    expect(neverTogether(log)).toBe(true);
    expect(count(log, 'create', 'rain')).toBe(2);
    expect(count(log, 'dispose', 'rain')).toBe(2);
    engine.stop();
  });

  it('turned off mid-monsoon, the rain leaves and is given back; on again, it returns', async () => {
    const { engine, log, api, p } = setup({ at: new Date(2026, 6, 15, 10, 0, 0), prefs: { region: 'india' } });
    engine.start();
    await vi.advanceTimersByTimeAsync(7000);
    api.set({ mode: 'off' });
    await vi.advanceTimersByTimeAsync(7000);
    expect(engine.getState().units).toEqual({});
    expect(what(log, 'rain').slice(-2)).toEqual(['deactivate rain', 'dispose rain']);
    api.set({ mode: 'auto' });
    await vi.advanceTimersByTimeAsync(7000);
    expect(engine.getState().units).toEqual({ 'effect:rain': 'active' });
    // Monsoon switched off in Settings: the same.
    p.set(normalizeSeasonal({ ...p.get(), experiences: { ...p.get().experiences, monsoon: { enabled: false } } }));
    await vi.advanceTimersByTimeAsync(7000);
    expect(engine.getState()).toMatchObject({ shown: [], units: {} });
    expect(count(log, 'create', 'rain')).toBe(count(log, 'dispose', 'rain'));
    engine.stop();
  });

  it('dismissed from the island or Control Center: this monsoon only', async () => {
    const { engine, p } = setup({ at: new Date(2026, 6, 15, 10, 0, 0), prefs: { region: 'india' } });
    engine.start();
    engine.dismiss();
    expect(p.get().snoozed).toEqual({ monsoon: '2026-06-01' });
    expect(engine.getState().shown).toEqual([]);
    engine.stop();
    const next = setup({ at: new Date(2027, 5, 2, 10, 0, 0), prefs: p.get() });
    next.engine.evaluate();
    expect(next.engine.getState().shown).toEqual(['monsoon']);
  });

  it('previews Monsoon in a northern July, for the session, without touching the settings', async () => {
    const { engine, log, p } = setup({ at: new Date(2026, 6, 1, 9, 0, 0), prefs: { mode: 'off' } });
    engine.start();
    expect(engine.preview('monsoon')).toBe(true);
    await vi.advanceTimersByTimeAsync(7000);
    expect(engine.getState()).toMatchObject({ mode: 'preview', preview: 'monsoon', base: { id: 'monsoon', source: 'preview', level: 1 }, units: { 'effect:rain': 'active' } });
    expect(first(log, 'create', 'rain').config.rain).toBeCloseTo(1);
    engine.endPreview();
    await vi.advanceTimersByTimeAsync(7000);
    expect(engine.getState()).toMatchObject({ mode: 'off', preview: null, shown: [], units: {} });
    expect(p.get().mode).toBe('off');
    engine.stop();
  });

  it('a rain that fails to load leaves the homepage, and Christmas’s lights, as they are', async () => {
    const { engine, warn } = setup({ at: new Date(2026, 11, 24, 10, 0, 0), prefs: { region: 'tropical-south' }, rainFails: true });
    engine.start();
    await vi.advanceTimersByTimeAsync(6000);
    expect(engine.getState().units).toEqual({ 'experience:christmas': 'active', 'effect:rain': 'failed' });
    expect(engine.unitError('effect:rain')).toMatch(/failed to load/);
    expect(warn).toHaveBeenCalled();
    engine.stop();
    expect(engine.getState().units).toEqual({});
  });

  it('a hidden tab pauses the rain; shown again, it resumes', async () => {
    const { engine, log, doc } = setup({ at: new Date(2026, 6, 15, 10, 0, 0), prefs: { region: 'india' } });
    engine.start();
    await vi.advanceTimersByTimeAsync(7000);
    doc.show('hidden');
    expect(what(log).at(-1)).toBe('pause rain');
    doc.show('visible');
    expect(what(log).at(-1)).toBe('resume rain');
    expect(count(log, 'create', 'rain')).toBe(1);
    engine.stop();
  });

  it('the rain follows its own settings and the user’s choices while it falls, without restarting', async () => {
    const { engine, log, api, rainSettings } = setup({ at: new Date(2026, 6, 15, 10, 0, 0), prefs: { region: 'india' } });
    engine.start();
    await vi.advanceTimersByTimeAsync(7000);
    rainSettings.set({ ...RAIN_DEFAULTS, intensity: 'heavy', lightning: true, overcast: false });
    expect(last(log, 'update', 'rain').config).toMatchObject({ intensity: 'heavy', lightning: true, overcast: 0 });
    api.set({ animations: false, quality: 'low' });
    expect(last(log, 'update', 'rain').config).toMatchObject({ animations: false, quality: 'low' });
    expect(count(log, 'create', 'rain')).toBe(1);
    engine.stop();
  });

  it('switching on and off quickly, many times, leaves one rain or none', async () => {
    const { engine, log, api } = setup({ at: new Date(2026, 6, 15, 10, 0, 0), prefs: { region: 'india' } });
    engine.start();
    for (let i = 0; i < 25; i += 1) {
      api.set({ mode: i % 2 ? 'auto' : 'off' });
      await vi.advanceTimersByTimeAsync(41 * (i % 7));
    }
    api.set({ mode: 'auto' });
    await vi.advanceTimersByTimeAsync(10000);
    expect(count(log, 'create', 'rain') - count(log, 'dispose', 'rain')).toBe(1);
    api.set({ mode: 'off' });
    await vi.advanceTimersByTimeAsync(10000);
    expect(count(log, 'create', 'rain')).toBe(count(log, 'dispose', 'rain'));
    expect(vi.getTimerCount()).toBe(1);
    engine.stop();
  });

  it('stop gives everything back: no unit, no timer, no listener', async () => {
    const { engine, log, doc, p, rainSettings } = setup({ at: new Date(2026, 6, 15, 10, 0, 0), prefs: { region: 'india' } });
    engine.start();
    await vi.advanceTimersByTimeAsync(7000);
    engine.stop();
    expect(what(log).filter((x) => x.startsWith('dispose'))).toEqual(['dispose rain']);
    expect(vi.getTimerCount()).toBe(0);
    expect(doc.listening).toBe(0);
    expect(p.listening).toBe(0);
    expect(rainSettings.listening).toBe(0);
  });
});
