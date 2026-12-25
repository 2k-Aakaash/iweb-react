import { describe, expect, it } from 'vitest';
import { fromISO, registerRule } from '../calendar.js';
import { createEffectRegistry, createExperienceRegistry } from '../registry.js';
import { candidates, compose, nextExperience, resolveExperiences } from '../resolver.js';
import { normalizeSeasonal } from '../prefs.js';
import { registerExperiences } from '../experiences/index.js';

const d = (iso) => fromISO(iso);
const prefs = (over = {}) => ({ ...normalizeSeasonal({}), ...over });
const ww = (on) => ({ 'winter-wonderland': { on } });

function iweb() {
  const registry = createExperienceRegistry();
  registerExperiences(registry, { christmas: async () => ({}) });
  return registry;
}
const resolve = (registry, iso, p = prefs(), extra = {}) => resolveExperiences({ registry, date: d(iso), prefs: p, region: 'north', ...extra });
const ids = (res) => res.shown.map((e) => e.id);

describe('which experiences are on', () => {
  it('nothing on an ordinary day: the homepage as it always is', () => {
    const res = resolve(iweb(), '2026-07-01');
    expect(res.shown).toEqual([]);
    expect(res.composed).toMatchObject({ effects: [], interactions: [], visual: {}, soundscape: null, level: 0 });
  });

  it('Christmas alone, from the calendar', () => {
    const res = resolve(iweb(), '2026-12-24');
    expect(ids(res)).toEqual(['christmas']);
    expect(res.occasion).toMatchObject({ id: 'christmas', source: 'calendar', level: 1 });
    expect(res.occasion.occurrence.key).toBe('2026-12-15');
    expect(res.composed.effects).toEqual(['snowfall', 'snow-accumulation']);
    expect(res.composed.visual.snowman.hat).toBe('santa');
    expect(res.composed.soundscape.scene).toBe('fireside');
    expect(resolve(iweb(), '2026-12-15').composed.level).toBeCloseTo(0.4);
    expect(resolve(iweb(), '2026-12-27').shown).toEqual([]);
  });

  it('Christmas on top of the snow the user asked for: composed, not fighting', () => {
    const res = resolve(iweb(), '2026-12-15', prefs({ experiences: ww(true) }));
    expect(res.base.id).toBe('winter-wonderland');
    expect(res.occasion.id).toBe('christmas');
    expect(res.composed.effects).toEqual(['snowfall', 'snow-accumulation']); // once each
    expect(res.composed.visual.snowman.hat).toBe('santa');
    expect(res.composed.transitions).toBe(res.occasion.config.transitions);
    expect(res.composed.level).toBe(1); // the snow the user asked for is all there
    expect(res.composed.from).toEqual(['winter-wonderland', 'christmas']);
  });

  it('Winter Wonderland any time of year, only while it’s switched on', () => {
    expect(ids(resolve(iweb(), '2026-07-01', prefs({ experiences: ww(true) })))).toEqual(['winter-wonderland']);
    expect(ids(resolve(iweb(), '2026-07-01', prefs({ experiences: ww(false) })))).toEqual([]);
  });

  it('nothing at all when the user turns seasonal experiences off', () => {
    expect(resolve(iweb(), '2026-12-25', prefs({ mode: 'off', experiences: ww(true) })).shown).toEqual([]);
  });

  it('not an experience the user disabled, this year or next', () => {
    const p = prefs({ experiences: { christmas: { enabled: false } } });
    expect(resolve(iweb(), '2026-12-25', p).shown).toEqual([]);
    expect(resolve(iweb(), '2027-12-25', p).shown).toEqual([]);
    expect(nextExperience({ registry: iweb(), date: d('2026-07-01'), prefs: p, region: 'north' })).toBeNull();
  });

  it('a snoozed occurrence stays off; the next one comes back', () => {
    const p = prefs({ snoozed: { christmas: '2026-12-15' } });
    expect(resolve(iweb(), '2026-12-25', p).shown).toEqual([]);
    expect(ids(resolve(iweb(), '2027-12-15', p))).toEqual(['christmas']);
  });

  it('Manual shows the user’s choice whatever the date, and the calendar never overrides it', () => {
    const july = resolve(iweb(), '2026-07-01', prefs({ mode: 'manual', manual: 'christmas' }));
    expect(ids(july)).toEqual(['christmas']);
    expect(july.occasion).toMatchObject({ source: 'manual', level: 1, occurrence: null });
    const christmasDay = resolve(iweb(), '2026-12-25', prefs({ mode: 'manual', manual: 'winter-wonderland' }));
    expect(ids(christmasDay)).toEqual(['winter-wonderland']);
    expect(christmasDay.mode).toBe('manual');
    // A choice that no longer exists shows nothing (rather than something else).
    expect(resolve(iweb(), '2026-12-25', prefs({ mode: 'manual', manual: 'gone' })).shown).toEqual([]);
  });

  it('a preview shows one experience for the session, outside December and whatever the mode', () => {
    const res = resolve(iweb(), '2026-07-01', prefs({ mode: 'off' }), { preview: 'christmas' });
    expect(res.mode).toBe('preview');
    expect(ids(res)).toEqual(['christmas']);
    expect(res.occasion).toMatchObject({ source: 'preview', level: 1 });
    expect(resolve(iweb(), '2026-07-01', prefs(), { preview: 'gone' }).mode).toBe('auto');
  });

  it('says what comes next', () => {
    const next = nextExperience({ registry: iweb(), date: d('2026-07-01'), prefs: prefs(), region: 'north' });
    expect(next).toMatchObject({ id: 'christmas', name: 'Christmas' });
    expect(next.start).toEqual({ y: 2026, m: 12, d: 15 });
  });
});

describe('overlaps and priority', () => {
  const holiday = (id, start, end, over = {}) => ({ id, name: id, category: 'holiday', schedule: { type: 'annual', start, end }, effects: [], ...over });

  it('shows the highest priority occasion, and reports the others as overlapping', () => {
    const r = iweb();
    r.register(holiday('year-end', { month: 12, day: 20 }, { month: 1, day: 2 }, { category: 'occasion' })); // priority 80
    const res = resolve(r, '2026-12-24');
    expect(res.occasion.id).toBe('christmas');
    expect(res.overlapping).toEqual(['year-end']);
    expect(resolve(r, '2026-12-30').occasion.id).toBe('year-end'); // Christmas is over
  });

  it('between equals, the one that began most recently (the more particular), then by id', () => {
    const r = iweb();
    r.register(holiday('boxing-day', { month: 12, day: 26 }, { month: 12, day: 26 }));
    expect(resolve(r, '2026-12-26').occasion.id).toBe('boxing-day');
    expect(resolve(r, '2026-12-26').overlapping).toEqual(['christmas']);
    const s = createExperienceRegistry();
    s.register(holiday('b-day', { month: 5, day: 1 }, { month: 5, day: 1 }));
    s.register(holiday('a-day', { month: 5, day: 1 }, { month: 5, day: 1 }));
    expect(resolve(s, '2026-05-01').occasion.id).toBe('a-day');
  });

  it('an explicit priority wins over a category’s', () => {
    const r = iweb();
    r.register(holiday('local-festival', { month: 12, day: 24 }, { month: 12, day: 24 }, { category: 'occasion', priority: 150 }));
    expect(resolve(r, '2026-12-24').occasion.id).toBe('local-festival');
  });

  it('an occasion can replace the base’s effects instead of adding to them', () => {
    const r = createExperienceRegistry();
    r.register({ id: 'rainy-season', name: 'Rain', category: 'season', schedule: { type: 'season', season: 'summer' }, effects: ['rain'] });
    r.register(holiday('fireworks-night', { month: 7, day: 4 }, { month: 7, day: 4 }, { effects: ['fireworks'], effectsMode: 'replace' }));
    const res = resolve(r, '2026-07-04');
    expect(res.composed.effects).toEqual(['fireworks']);
    expect(compose(res.base, null).effects).toEqual(['rain']);
  });

  it('only in the regions an experience is for', () => {
    const r = createExperienceRegistry();
    r.register(holiday('southern-summer-fest', { month: 12, day: 24 }, { month: 12, day: 24 }, { regions: ['south'] }));
    expect(resolveExperiences({ registry: r, date: d('2026-12-24'), prefs: prefs(), region: 'north' }).shown).toEqual([]);
    expect(resolveExperiences({ registry: r, date: d('2026-12-24'), prefs: prefs(), region: 'south' }).shown).toHaveLength(1);
  });
});

// The next seasons aren't part of iWeb yet. These fixtures show they'll be registrations, not
// changes to the engine: none of them needed anything in libs/seasonal to change.
describe('extensibility (test fixtures, not shipped)', () => {
  const AUTUMN = {
    id: 'autumn',
    name: 'Autumn',
    category: 'season',
    schedule: { type: 'season', season: 'autumn' },
    phases: [{ at: 0, level: 0.3 }, { at: 30, level: 1 }, { at: -7, level: 1 }, { at: -1, level: 0.2 }],
    effects: ['falling-leaves'],
    interactions: ['leaf-kicking'],
    visual: { palette: 'amber', decorations: { pumpkins: false } },
    transitions: { enter: { duration: 2000 } },
  };
  const HALLOWEEN = {
    id: 'halloween',
    name: 'Halloween',
    category: 'holiday',
    schedule: { type: 'annual', start: { month: 10, day: 29 }, end: { month: 10, day: 31 } },
    effects: ['fog'],
    visual: { decorations: { pumpkins: true } },
  };

  it('Autumn registers, with its own effect, and follows each hemisphere', () => {
    const r = iweb();
    r.register(AUTUMN);
    const effects = createEffectRegistry();
    effects.register({ id: 'leaves', provides: ['falling-leaves'], interactions: ['leaf-kicking'], frameRates: { low: 20, balanced: 24, high: 30, ultra: 30 }, autoCeiling: 'high', load: async () => ({}) });
    const north = resolveExperiences({ registry: r, date: d('2026-10-01'), prefs: prefs(), region: 'north' });
    expect(north.base.id).toBe('autumn');
    expect(north.base.occurrence.key).toBe('2026-09-01');
    expect(effects.plan(north.composed.effects).providers[0].provider.id).toBe('leaves');
    // March is autumn in the south; not in the north.
    expect(resolveExperiences({ registry: r, date: d('2026-03-15'), prefs: prefs(), region: 'south' }).base.id).toBe('autumn');
    expect(resolveExperiences({ registry: r, date: d('2026-03-15'), prefs: prefs(), region: 'north' }).shown).toEqual([]);
    // India's calendar has no autumn: nothing, rather than the wrong season.
    expect(resolveExperiences({ registry: r, date: d('2026-10-01'), prefs: prefs(), region: 'india' }).shown).toEqual([]);
    // Its phases: a gentle start, all there from its 30th day, fading in its last week.
    expect(north.base.level).toBeCloseTo(0.3 + 0.7 * (30 / 30)); // 1 October is day 30
    const lastDay = resolveExperiences({ registry: r, date: d('2026-11-30'), prefs: prefs(), region: 'north' });
    expect(lastDay.base.level).toBeCloseTo(0.2);
    // And Christmas still has December to itself (autumn ends on 30 November).
    expect(ids(resolve(r, '2026-12-24'))).toEqual(['christmas']);
  });

  it('a holiday composes over a season: Halloween on Autumn', () => {
    const r = iweb();
    r.register(AUTUMN);
    r.register(HALLOWEEN);
    const res = resolve(r, '2026-10-31');
    expect(ids(res)).toEqual(['autumn', 'halloween']);
    expect(res.composed.effects).toEqual(['falling-leaves', 'fog']);
    expect(res.composed.interactions).toEqual(['leaf-kicking']);
    expect(res.composed.visual).toEqual({ palette: 'amber', decorations: { pumpkins: true } });
    expect(resolve(r, '2026-11-01').shown.map((e) => e.id)).toEqual(['autumn']);
  });

  it('a regional holiday on a date that moves (a table of dates), only where it’s kept', () => {
    const DATES = { 2026: { y: 2026, m: 11, d: 8 }, 2027: { y: 2027, m: 10, d: 29 } };
    registerRule('test-festival-of-lights', { find: (y) => DATES[y] || null });
    const r = iweb();
    r.register({ id: 'festival-of-lights', name: 'Festival of Lights', category: 'holiday', regions: ['india'], schedule: { type: 'movable', rule: 'test-festival-of-lights', before: 2, after: 2 }, effects: ['lamps'] });
    const res = resolveExperiences({ registry: r, date: d('2026-11-08'), prefs: prefs(), region: 'india' });
    expect(res.occasion.id).toBe('festival-of-lights');
    expect(resolveExperiences({ registry: r, date: d('2026-11-08'), prefs: prefs(), region: 'north' }).shown).toEqual([]);
    expect(nextExperience({ registry: r, date: d('2026-12-01'), prefs: prefs(), region: 'india' })).toMatchObject({ id: 'christmas' });
    expect(nextExperience({ registry: r, date: d('2027-01-01'), prefs: prefs(), region: 'india' }).id).toBe('festival-of-lights');
  });

  it('candidates lists everything on today, before composition', () => {
    const r = iweb();
    r.register(AUTUMN);
    r.register(HALLOWEEN);
    const list = candidates({ registry: r, date: d('2026-10-30'), prefs: prefs({ experiences: ww(true) }), region: 'north' });
    expect(list.map((e) => [e.id, e.source])).toEqual([['winter-wonderland', 'user'], ['autumn', 'calendar'], ['halloween', 'calendar']]);
  });
});
