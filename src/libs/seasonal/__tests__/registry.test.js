import { describe, expect, it } from 'vitest';
import { DEFAULT_TRANSITIONS, ExperienceConfigError, defineExperience, isPlainData } from '../schema.js';
import { createEffectRegistry, createExperienceRegistry } from '../registry.js';
import { BUILT_IN_EXPERIENCES, registerExperiences } from '../experiences/index.js';
import { CHRISTMAS } from '../experiences/christmas.js';
import { WINTER_WONDERLAND } from '../experiences/winterWonderland.js';

const errorsOf = (input) => {
  try {
    defineExperience(input);
  } catch (err) {
    expect(err).toBeInstanceOf(ExperienceConfigError);
    return err.errors;
  }
  return [];
};

const snowProvider = (over = {}) => ({
  id: 'snow',
  provides: ['snowfall', 'snow-accumulation'],
  interactions: ['snowball-rolling'],
  load: async () => ({}),
  ...over,
});

describe('experience definitions', () => {
  it('fills in Christmas’s defaults and freezes it', () => {
    const c = defineExperience(CHRISTMAS);
    expect(c).toMatchObject({ id: 'christmas', category: 'holiday', role: 'occasion', priority: 100, enabled: true, recurrence: 'yearly', effectsMode: 'add' });
    expect(c.transitions.enter).toMatchObject({ type: 'fade', duration: 1200, effectsDelay: 700, effectsDuration: 4500 });
    expect(Object.isFrozen(c)).toBe(true);
    expect(Object.isFrozen(c.visual.snowman)).toBe(true);
    expect(() => {
      c.days[0].greeting = 'Hi';
    }).toThrow();
    expect(c.island).toEqual({ title: 'Christmas', icon: 'snowflake', countdown: '12-25' });
    expect(c.options.map((o) => o.id)).toEqual(['lights']);
  });

  it('gives an experience with no transitions the defaults, and its category’s role', () => {
    const w = defineExperience(WINTER_WONDERLAND);
    expect(w).toMatchObject({ role: 'base', priority: 20, recurrence: 'when chosen' });
    const bare = defineExperience({ id: 'bare', name: 'Bare', category: 'season', schedule: { type: 'season', season: 'winter' } });
    expect(bare.transitions).toEqual({ enter: DEFAULT_TRANSITIONS.enter, exit: DEFAULT_TRANSITIONS.exit });
    expect(bare).toMatchObject({ regions: ['all'], effects: [], visual: {}, soundscape: null, phases: [] });
  });

  it('refuses a broken one, listing everything that’s wrong', () => {
    const errors = errorsOf({ id: 'Bad Id', category: 'party', schedule: { type: 'annual', start: { month: 12, day: 32 }, end: { month: 12, day: 26 } }, priority: 5000 });
    expect(errors.join(' | ')).toMatch(/id must be/);
    expect(errors.join(' | ')).toMatch(/name must be/);
    expect(errors.join(' | ')).toMatch(/category must be one of/);
    expect(errors.join(' | ')).toMatch(/doesn’t exist/);
    expect(errors.join(' | ')).toMatch(/priority must be/);
    expect(() => defineExperience('christmas')).toThrow(ExperienceConfigError);
    expect(errorsOf({ ...CHRISTMAS, regions: ['atlantis'] })[0]).toMatch(/region “atlantis” isn’t registered/);
    expect(errorsOf({ ...CHRISTMAS, effects: ['snowfall', 'snowfall'] })[0]).toMatch(/twice/);
    expect(errorsOf({ ...CHRISTMAS, effectsMode: 'merge' })[0]).toMatch(/effectsMode/);
    expect(errorsOf({ ...CHRISTMAS, transitions: { enter: { type: 'spin', duration: -1 } } })).toHaveLength(2);
    expect(errorsOf({ ...CHRISTMAS, phases: [{ at: '12-24', level: 7 }] })[0]).toMatch(/level/);
  });

  it('never takes code: definitions are data, like the Theme Store’s themes', () => {
    expect(errorsOf({ ...CHRISTMAS, visual: { onEnter: () => alert('hi') } })[0]).toMatch(/visual must be plain data/);
    expect(errorsOf({ ...CHRISTMAS, visual: { when: new Date() } })[0]).toMatch(/visual must be plain data/);
    expect(errorsOf({ ...CHRISTMAS, soundscape: { play: () => {} } })[0]).toMatch(/soundscape must be plain data/);
    expect(errorsOf({ ...CHRISTMAS, visual: { glow: Infinity } })[0]).toMatch(/visual must be plain data/);
    // Nothing the engine doesn't read: a field it doesn't know is refused, not kept.
    expect(errorsOf({ ...CHRISTMAS, performance: { budget: 1 } })[0]).toMatch(/unknown field “performance”/);
    expect(errorsOf({ ...CHRISTMAS, assets: [] })[0]).toMatch(/unknown field “assets”/);
    const cyclic = {};
    cyclic.self = cyclic;
    expect(isPlainData(cyclic)).toBe(false);
    expect(isPlainData({ a: [1, 'two', null, { b: true }] })).toBe(true);
  });

  it('checks named days against the schedule', () => {
    const day = (d) => ({ ...CHRISTMAS, days: [d] });
    expect(errorsOf(day({ at: '12-24', name: 'Christmas Eve' }))).toEqual([]);
    expect(errorsOf(day({ at: '11-30', name: 'Too early' }))[0]).toMatch(/isn’t within the schedule/);
    expect(errorsOf(day({ at: 'main', name: 'Main' }))[0]).toMatch(/no main day/);
    expect(errorsOf({ ...CHRISTMAS, schedule: { ...CHRISTMAS.schedule, main: { month: 12, day: 25 } }, days: [{ at: 'main-1', name: 'Eve' }] })).toEqual([]);
    expect(errorsOf(day({ at: '12-24' }))[0]).toMatch(/a name, a greeting or both/);
    expect(errorsOf(day({ at: '12-24', name: 'x'.repeat(41) }))[0]).toMatch(/name must be 1–40/);
    expect(errorsOf(day({ at: '12-24', name: 'Eve', colour: 'red' }))[0]).toMatch(/unknown fields: colour/);
    expect(errorsOf({ ...CHRISTMAS, days: [{ at: '12-24', name: 'A' }, { at: '12-24', name: 'B' }] })[0]).toMatch(/same day/);
    expect(errorsOf({ ...CHRISTMAS, days: Array.from({ length: 17 }, (_, i) => ({ at: i, name: `Day ${i}` })) })[0]).toMatch(/up to 16/);
    expect(errorsOf({ ...WINTER_WONDERLAND, days: [{ at: 0, name: 'Day one' }] })[0]).toMatch(/without dates/);
    expect(errorsOf({ id: 'easterish', name: 'Easterish', category: 'holiday', schedule: { type: 'movable', rule: 'easter', before: 2 }, days: [{ at: '04-01', name: 'No' }] })[0]).toMatch(/movable/);
    expect(errorsOf({ id: 'easterish', name: 'Easterish', category: 'holiday', schedule: { type: 'movable', rule: 'easter', before: 2 }, days: [{ at: 'main-2', name: 'Good Friday' }], island: { countdown: 'main' } })).toEqual([]);
  });

  it('keeps named days and countdowns on days the experience is on, whatever kind of day reference', () => {
    const easter = (over) => ({ id: 'easterish', name: 'Easterish', category: 'holiday', schedule: { type: 'movable', rule: 'easter', before: 2, after: 0 }, ...over });
    // Counted days: Christmas is on for 12 days (0–11, or -1 to -12 from the end).
    expect(errorsOf({ ...CHRISTMAS, days: [{ at: 11, name: 'Last' }, { at: -12, name: 'First' }] })).toEqual([]);
    expect(errorsOf({ ...CHRISTMAS, days: [{ at: 12, name: 'After' }] })[0]).toMatch(/\(12\) isn’t within the schedule/);
    expect(errorsOf({ ...CHRISTMAS, days: [{ at: -13, name: 'Before' }] })[0]).toMatch(/isn’t within the schedule/);
    expect(errorsOf({ ...CHRISTMAS, island: { countdown: 40 } })[0]).toMatch(/island.countdown \(40\) isn’t within the schedule/);
    // Days from a main day: Good Friday to Easter Sunday, so main-2 to main.
    expect(errorsOf(easter({ days: [{ at: 'main-2', name: 'Good Friday' }, { at: 2, name: 'Easter Sunday' }], island: { countdown: 'main' } }))).toEqual([]);
    expect(errorsOf(easter({ island: { countdown: 'main+3' } }))[0]).toMatch(/main\+3\) isn’t within the schedule/);
    expect(errorsOf(easter({ days: [{ at: 'main-3', name: 'Thursday' }] }))[0]).toMatch(/isn’t within the schedule/);
    expect(errorsOf(easter({ days: [{ at: 3, name: 'Monday' }] }))[0]).toMatch(/isn’t within the schedule/);
    // A main day given to an annual schedule: within it, in every year.
    const withMain = { ...CHRISTMAS, schedule: { ...CHRISTMAS.schedule, main: { month: 12, day: 25 } } };
    expect(errorsOf({ ...withMain, days: [{ at: 'main+1', name: 'Boxing Day' }] })).toEqual([]);
    expect(errorsOf({ ...withMain, days: [{ at: 'main+2', name: 'Too late' }] })[0]).toMatch(/isn’t within the schedule/);
  });

  it('names 29 February only on a schedule that has it in leap years', () => {
    const feb = { id: 'leap', name: 'Leap', category: 'holiday', schedule: { type: 'annual', start: { month: 2, day: 20 }, end: { month: 3, day: 10 } } };
    expect(errorsOf({ ...feb, days: [{ at: '02-29', name: 'Leap Day' }] })).toEqual([]);
    expect(errorsOf({ ...feb, schedule: { ...feb.schedule, leapDay: 'mar1' }, island: { countdown: '02-29' } })).toEqual([]);
    expect(errorsOf({ ...CHRISTMAS, days: [{ at: '02-29', name: 'Leap Day' }] })[0]).toMatch(/isn’t within the schedule/);
    // Across the new year too (December to March: the occurrence that starts in December 2023 has one).
    const winter = { ...feb, schedule: { type: 'annual', start: { month: 12, day: 1 }, end: { month: 3, day: 1 } } };
    expect(errorsOf({ ...winter, days: [{ at: '02-29', name: 'Leap Day' }] })).toEqual([]);
  });

  it('checks phase keyframes against the schedule, so none is silently dropped', () => {
    const keys = (phases, schedule = CHRISTMAS.schedule) => errorsOf({ ...CHRISTMAS, schedule, phases });
    expect(keys([{ at: 'main-5', level: 0.2 }, { at: 'main', level: 1 }])[0]).toMatch(/phases\[0\]\.at is “main-5”, but the schedule has no main day/);
    expect(keys([{ at: '07-01', level: 0.2 }])[0]).toMatch(/phases\[0\]\.at \(07-01\) isn’t within the schedule/);
    expect(keys([{ at: 'main-5', level: 0.2 }, { at: 'main', level: 1 }], { ...CHRISTMAS.schedule, main: { month: 12, day: 25 } })).toEqual([]);
    // Counted days may reach outside it: a keyframe before the start sets where the level comes from.
    expect(keys([{ at: -30, level: 0 }, { at: 40, level: 1 }])).toEqual([]);
    expect(errorsOf({ ...WINTER_WONDERLAND, phases: [{ at: 0, level: 1 }] })[0]).toMatch(/no days for keyframes/);
    const easter = { id: 'easterish', name: 'Easterish', category: 'holiday', schedule: { type: 'movable', rule: 'easter', before: 7 } };
    expect(errorsOf({ ...easter, phases: [{ at: 'main-7', level: 0.3 }, { at: 'main', level: 1 }] })).toEqual([]);
    expect(errorsOf({ ...easter, phases: [{ at: '04-01', level: 0.3 }] })[0]).toMatch(/movable/);
  });

  it('checks a season’s days in every region that has the season', () => {
    const season = (over) => ({ id: 'cold', name: 'Cold', category: 'season', schedule: { type: 'season', season: 'winter' }, ...over });
    expect(errorsOf(season({ days: [{ at: 0, name: 'First day of winter' }, { at: 89, name: 'Ninetieth' }] }))).toEqual([]);
    // Winter is 90 days in the north in most years (1 December to 28 February): day 90 isn't always in it.
    expect(errorsOf(season({ days: [{ at: 90, name: 'Too late' }] }))[0]).toMatch(/isn’t within the schedule/);
    // Only the experience's own regions count: in the south, winter is June to August (92 days).
    expect(errorsOf(season({ regions: ['south'], days: [{ at: 91, name: 'Last day' }] }))).toEqual([]);
    expect(errorsOf(season({ schedule: { type: 'season', season: 'wintr' } }))[0]).toMatch(/schedule.season “wintr” isn’t a season of any region/);
    expect(errorsOf(season({ regions: ['tropical-north'] }))[0]).toMatch(/isn’t a season of its regions/);
  });

  it('checks what it puts on the island', () => {
    expect(errorsOf({ ...CHRISTMAS, island: { title: 'Xmas', icon: 'snowflake', countdown: '12-25' } })).toEqual([]);
    expect(errorsOf({ ...CHRISTMAS, island: { icon: 'pumpkin' } })[0]).toMatch(/island.icon must be one of snowflake/);
    expect(errorsOf({ ...CHRISTMAS, island: { countdown: '01-01' } })[0]).toMatch(/isn’t within the schedule/);
    expect(errorsOf({ ...CHRISTMAS, island: { title: '' } })[0]).toMatch(/title/);
    expect(errorsOf({ ...CHRISTMAS, island: { subtitle: 'x' } })[0]).toMatch(/unknown fields: subtitle/);
    expect(errorsOf({ ...WINTER_WONDERLAND, island: { countdown: 0 } })[0]).toMatch(/without dates/);
    expect(defineExperience({ ...CHRISTMAS, island: { icon: 'snowflake' } }).island).toEqual({ title: 'Christmas', icon: 'snowflake', countdown: null });
  });

  it('checks its own settings, which Settings shows from the data alone', () => {
    const opt = (o) => errorsOf({ ...CHRISTMAS, options: [o] });
    expect(opt({ id: 'garlands', label: 'Garlands', type: 'switch', default: true })).toEqual([]);
    expect(opt({ id: 'enabled', label: 'On', type: 'switch', default: true })[0]).toMatch(/not enabled or on/);
    expect(opt({ id: 'Lights', label: 'L', type: 'switch', default: true })[0]).toMatch(/camelCase/);
    expect(opt({ id: 'lights', label: 'L', type: 'switch', default: 'yes' })[0]).toMatch(/true or false/);
    expect(opt({ id: 'lights', label: 'L', type: 'select', choices: [{ value: 'a', label: 'A' }], default: 'a' })[0]).toMatch(/2–8/);
    expect(opt({ id: 'lights', label: 'L', type: 'select', choices: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], default: 'c' })[0]).toMatch(/one of its choices/);
    expect(opt({ id: 'lights', label: 'L', type: 'select', choices: [{ value: 'a', label: 'A' }, { value: 'a', label: 'B' }], default: 'a' })[0]).toMatch(/twice/);
    expect(opt({ id: 'lights', label: 'L', type: 'slider', default: 1 })[0]).toMatch(/'select' or 'switch'/);
    expect(opt({ id: 'lights', label: 'L', type: 'switch', default: true, onChange: 'x' })[0]).toMatch(/unknown fields: onChange/);
    expect(errorsOf({ ...CHRISTMAS, options: [{ id: 'a1', label: 'A', type: 'switch', default: true }, { id: 'a1', label: 'B', type: 'switch', default: false }] })[0]).toMatch(/used twice/);
  });
});

describe('an experience’s own settings', () => {
  it('are the user’s values when they’re allowed, the defaults otherwise', async () => {
    const { optionValues } = await import('../schema.js');
    const c = defineExperience(CHRISTMAS);
    expect(optionValues(c, {})).toEqual({ lights: 'colour' });
    expect(optionValues(c, { lights: 'warm', enabled: false })).toEqual({ lights: 'warm' });
    expect(optionValues(c, { lights: 'rainbow' })).toEqual({ lights: 'colour' });
    expect(optionValues(defineExperience(WINTER_WONDERLAND), { lights: 'warm' })).toEqual({});
  });
});

describe('the experience registry', () => {
  it('registers iWeb’s own, in order', () => {
    const r = createExperienceRegistry();
    const load = () => Promise.resolve({});
    registerExperiences(r, { christmas: load });
    expect(r.list().map((e) => e.id)).toEqual(BUILT_IN_EXPERIENCES.map((e) => e.id));
    expect(r.loader('christmas')).toBe(load);
    expect(r.loader('winter-wonderland')).toBeNull();
    expect(r.get('nope')).toBeNull();
  });

  it('refuses a second experience with the same id, and a loader that isn’t a function', () => {
    const r = createExperienceRegistry();
    r.register(CHRISTMAS);
    expect(() => r.register(CHRISTMAS)).toThrow(/already registered/);
    expect(() => r.register({ ...WINTER_WONDERLAND }, { load: './module.js' })).toThrow(/load must be a function/);
    expect(r.has('winter-wonderland')).toBe(false);
    expect(r.unregister('christmas')).toBe(true);
    expect(r.has('christmas')).toBe(false);
  });
});

describe('the effect registry', () => {
  it('knows who draws each effect, and plans one provider for several', () => {
    const e = createEffectRegistry();
    e.register(snowProvider());
    expect(e.providerOf('snowfall').id).toBe('snow');
    const plan = e.plan(['snowfall', 'snow-accumulation', 'falling-leaves']);
    expect(plan.providers).toHaveLength(1);
    expect(plan.providers[0].effects).toEqual(['snowfall', 'snow-accumulation']);
    expect(plan.unknown).toEqual(['falling-leaves']); // skipped, never fatal
  });

  it('refuses a second provider for an effect (two snows would fight)', () => {
    const e = createEffectRegistry();
    e.register(snowProvider());
    expect(() => e.register(snowProvider({ id: 'more-snow', provides: ['snowfall'] }))).toThrow(/already drawn by “snow”/);
    expect(() => e.register(snowProvider({ id: 'other', provides: ['rain'], renderer: 'webgl' }))).toThrow(/unknown field renderer/);
    expect(() => e.register(snowProvider({ id: 'other', provides: ['rain'], fallback: 'canvas', performance: {} }))).toThrow(/unknown fields fallback, performance/);
    expect(() => e.register(snowProvider({ id: 'other', provides: ['rain'], load: 'rain.js' }))).toThrow(/load/);
    expect(() => e.register(snowProvider({ id: 'other', provides: ['rain'], settings: {} }))).toThrow(/settings/);
  });

  it('takes what an effect needs from the frame budget, checked', () => {
    const e = createEffectRegistry();
    const rates = { low: 24, balanced: 30, high: 30, ultra: 60 };
    e.register(snowProvider({ frameRates: rates, autoCeiling: 'high' }));
    expect(e.get('snow')).toMatchObject({ frameRates: rates, autoCeiling: 'high' });
    const bad = (over) => () => e.register(snowProvider({ id: 'rain', provides: ['rain'], ...over }));
    expect(bad({ frameRates: { low: 24, balanced: 30, high: 30 } })).toThrow(/frameRates must give low, balanced, high, ultra/);
    expect(bad({ frameRates: { ...rates, ultra: 240 } })).toThrow(/1–120/);
    expect(bad({ frameRates: { ...rates, low: 2.5 } })).toThrow(/frameRates/);
    expect(bad({ autoCeiling: 'max' })).toThrow(/autoCeiling must be one of/);
  });

  it('registers iWeb’s snow with what it really draws at', async () => {
    const { seasonalEffects } = await import('../index.js');
    const { SNOW_AUTO_CEILING, SNOW_FRAME_RATES } = await import('../../winter/effectConfig.js');
    const { PROFILES } = await import('../../winter/quality.js');
    const snow = seasonalEffects.get('snow');
    expect(snow.frameRates).toEqual(SNOW_FRAME_RATES);
    expect(snow.autoCeiling).toBe(SNOW_AUTO_CEILING);
    for (const level of Object.keys(PROFILES)) expect(PROFILES[level].fps).toBe(snow.frameRates[level]);
  });
});
