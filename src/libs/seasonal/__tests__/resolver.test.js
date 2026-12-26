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
const SNOW = ['snowfall', 'snow-accumulation'];
const RAIN = ['rainfall', 'overcast', 'drops-on-glass', 'distant-lightning'];
const TROPICS = ['tropical-north', 'tropical-south', 'equatorial', 'east-africa'];

describe('which experiences are on', () => {
  it('nothing on an ordinary day: the homepage as it always is', () => {
    const res = resolve(iweb(), '2026-07-01');
    expect(res.shown).toEqual([]);
    expect(res.composed).toMatchObject({ effects: [], interactions: [], visual: {}, soundscape: null, level: 0 });
  });

  it('Christmas over Winter in the north: the snow is the season’s, the lights Christmas’s', () => {
    const res = resolve(iweb(), '2026-12-24');
    expect(ids(res)).toEqual(['winter', 'christmas']);
    expect(res.base).toMatchObject({ id: 'winter', source: 'calendar' });
    expect(res.base.occurrence.key).toBe('2026-12-01');
    expect(res.occasion).toMatchObject({ id: 'christmas', source: 'calendar', level: 1 });
    expect(res.occasion.occurrence.key).toBe('2026-12-15');
    expect(res.composed.effects).toEqual(SNOW);
    expect(res.composed.visual.snowman.hat).toBe('santa');
    expect(res.composed.soundscape.scene).toBe('fireside');
    expect(res.composed.transitions).toBe(res.occasion.config.transitions);
    // The snow at the fuller of the two: Winter's mid-season 0.6 on the 15th (Christmas is at
    // 0.4), all there on Christmas Eve.
    expect(resolve(iweb(), '2026-12-15').composed.level).toBeCloseTo(0.6);
    expect(res.composed.level).toBe(1);
  });

  it('when Christmas ends, the season carries on: the same winter, its snow never stopping', () => {
    const before = resolve(iweb(), '2026-12-26');
    const after = resolve(iweb(), '2026-12-27');
    expect(ids(after)).toEqual(['winter']);
    expect(after.composed.effects).toEqual(SNOW);
    expect(after.base.occurrence.key).toBe(before.base.occurrence.key);
    expect(after.composed.soundscape).toBeNull(); // Winter has none of its own
  });

  it('Christmas never brings a season: in the Southern Hemisphere’s summer and the tropics, it’s Christmas without snow', () => {
    const south = resolveExperiences({ registry: iweb(), date: d('2026-12-25'), prefs: prefs(), region: 'south' });
    expect(ids(south)).toEqual(['christmas']);
    expect(south.base).toBeNull();
    expect(south.composed.effects).toEqual([]);
    expect(south.composed.interactions).toEqual([]);
    expect(south.composed.soundscape.scene).toBe('fireside');
    // The northern tropics are in their dry season: Christmas alone.
    const dry = resolveExperiences({ registry: iweb(), date: d('2026-12-25'), prefs: prefs(), region: 'tropical-north' });
    expect([ids(dry), dry.composed.effects]).toEqual([['christmas'], []]);
    // Where it's the monsoon (the southern tropics' wet season, the equator's northeast monsoon,
    // East Africa's short rains), Christmas comes over the region's Monsoon: rain, never snow.
    for (const [region, key] of [['tropical-south', '2026-11-01'], ['equatorial', '2026-12-01'], ['east-africa', '2026-10-01']]) {
      const res = resolveExperiences({ registry: iweb(), date: d('2026-12-25'), prefs: prefs(), region });
      expect([region, ids(res), res.composed.effects]).toEqual([region, ['monsoon', 'christmas'], RAIN]);
      expect([region, res.base.occurrence.key]).toEqual([region, key]);
    }
    // India's winter is December to February: Winter and Christmas, as in the north.
    const india = resolveExperiences({ registry: iweb(), date: d('2026-12-25'), prefs: prefs(), region: 'india' });
    expect(ids(india)).toEqual(['winter', 'christmas']);
    expect(india.composed.effects).toEqual(SNOW);
  });

  it('Christmas on top of the snow the user asked for: composed, not fighting', () => {
    const res = resolve(iweb(), '2026-12-15', prefs({ experiences: ww(true) }));
    expect(res.base.id).toBe('winter-wonderland');
    expect(res.occasion.id).toBe('christmas');
    expect(res.composed.effects).toEqual(SNOW); // once each
    expect(res.composed.visual.snowman.hat).toBe('santa');
    expect(res.composed.transitions).toBe(res.occasion.config.transitions);
    expect(res.composed.level).toBe(1); // the snow the user asked for is all there
    expect(res.composed.from).toEqual(['winter-wonderland', 'christmas']);
    // The snow the user switched on stays theirs through the calendar's winter: one base.
    expect(res.overlapping).toEqual(['winter']);
    const january = resolve(iweb(), '2027-01-15', prefs({ experiences: ww(true) }));
    expect(ids(january)).toEqual(['winter-wonderland']);
    expect(january.overlapping).toEqual(['winter']);
  });

  it('Winter Wonderland any time of year, only while it’s switched on', () => {
    expect(ids(resolve(iweb(), '2026-07-01', prefs({ experiences: ww(true) })))).toEqual(['winter-wonderland']);
    expect(ids(resolve(iweb(), '2026-07-01', prefs({ experiences: ww(false) })))).toEqual([]);
  });

  it('nothing at all when the user turns seasonal experiences off', () => {
    expect(resolve(iweb(), '2026-12-25', prefs({ mode: 'off', experiences: ww(true) })).shown).toEqual([]);
  });

  it('not an experience the user disabled, this year or next: each switches off on its own', () => {
    const p = prefs({ experiences: { christmas: { enabled: false } } });
    expect(ids(resolve(iweb(), '2026-12-25', p))).toEqual(['winter']);
    expect(ids(resolve(iweb(), '2027-12-25', p))).toEqual(['winter']);
    expect(nextExperience({ registry: iweb(), date: d('2026-07-01'), prefs: p, region: 'north' })).toMatchObject({ id: 'winter' });
    // Winter off: Christmas still comes, without snow.
    const noWinter = prefs({ experiences: { winter: { enabled: false } } });
    const res = resolve(iweb(), '2026-12-25', noWinter);
    expect(ids(res)).toEqual(['christmas']);
    expect(res.composed.effects).toEqual([]);
    const neither = prefs({ experiences: { christmas: { enabled: false }, winter: { enabled: false } } });
    expect(resolve(iweb(), '2026-12-25', neither).shown).toEqual([]);
    expect(nextExperience({ registry: iweb(), date: d('2026-07-01'), prefs: neither, region: 'north' })).toBeNull();
  });

  it('a snoozed occurrence stays off; the next one comes back', () => {
    const p = prefs({ snoozed: { christmas: '2026-12-15' } });
    expect(ids(resolve(iweb(), '2026-12-25', p))).toEqual(['winter']);
    expect(ids(resolve(iweb(), '2027-12-15', p))).toEqual(['winter', 'christmas']);
    // A winter turned off stays off to its end, across the new year, and comes back next December.
    const w = prefs({ snoozed: { winter: '2026-12-01' } });
    expect(ids(resolve(iweb(), '2026-12-25', w))).toEqual(['christmas']);
    expect(resolve(iweb(), '2027-01-15', w).shown).toEqual([]);
    expect(ids(resolve(iweb(), '2027-12-01', w))).toEqual(['winter']);
  });

  it('Manual: a season chosen by hand stands in for today’s, and holidays still come over it', () => {
    const july = resolve(iweb(), '2026-07-01', prefs({ mode: 'manual', manual: 'winter' }));
    expect(ids(july)).toEqual(['winter']);
    expect(july.base).toMatchObject({ source: 'manual', level: 1, occurrence: null });
    expect(july.composed.effects).toEqual(SNOW);
    // Where winter never comes, it's still the user's to choose.
    expect(ids(resolveExperiences({ registry: iweb(), date: d('2026-07-01'), prefs: prefs({ mode: 'manual', manual: 'winter' }), region: 'tropical-north' }))).toEqual(['winter']);
    const christmasDay = resolve(iweb(), '2026-12-25', prefs({ mode: 'manual', manual: 'winter-wonderland' }));
    expect(ids(christmasDay)).toEqual(['winter-wonderland', 'christmas']);
    expect(christmasDay.mode).toBe('manual');
    expect(christmasDay.overlapping).toEqual([]); // the calendar's Winter isn't in the running
    expect(christmasDay.occasion.source).toBe('calendar');
    // A holiday turned off is off in Manual too.
    expect(ids(resolve(iweb(), '2026-12-25', prefs({ mode: 'manual', manual: 'winter', experiences: { christmas: { enabled: false } } })))).toEqual(['winter']);
    // A choice that no longer exists shows nothing (rather than something else).
    expect(resolve(iweb(), '2026-12-25', prefs({ mode: 'manual', manual: 'gone' })).shown).toEqual([]);
  });

  it('Manual: a holiday chosen by hand comes over the season it comes in, where the user is', () => {
    const p = prefs({ mode: 'manual', manual: 'christmas' });
    const july = resolve(iweb(), '2026-07-01', p);
    expect(ids(july)).toEqual(['winter', 'christmas']);
    expect(july.occasion).toMatchObject({ source: 'manual', level: 1, occurrence: null });
    expect(july.base).toMatchObject({ source: 'manual', occurrence: null }); // brought from December
    expect(july.composed.effects).toEqual(SNOW);
    expect(july.composed.level).toBe(1);
    // In the Southern Hemisphere, Christmas comes in summer: no snow.
    const south = resolveExperiences({ registry: iweb(), date: d('2026-07-01'), prefs: p, region: 'south' });
    expect(ids(south)).toEqual(['christmas']);
    expect(south.composed.effects).toEqual([]);
    // While it's on, the season is today's own.
    const dec20 = resolve(iweb(), '2026-12-20', p);
    expect(ids(dec20)).toEqual(['winter', 'christmas']);
    expect(dec20.base).toMatchObject({ source: 'calendar' });
    expect(dec20.base.occurrence.key).toBe('2026-12-01');
    // What comes with it follows the user's own choices: Winter off, no snow; snow switched on, theirs.
    expect(ids(resolve(iweb(), '2026-07-01', { ...p, experiences: { winter: { enabled: false } } }))).toEqual(['christmas']);
    const theirs = resolve(iweb(), '2026-07-01', { ...p, experiences: ww(true) });
    expect(ids(theirs)).toEqual(['winter-wonderland', 'christmas']);
    expect(theirs.overlapping).toEqual(['winter']);
  });

  it('Manual never changes what Automatic goes by: back in Automatic, everything is as it was', () => {
    const auto = prefs({ experiences: ww(true), snoozed: { christmas: '2026-12-15' } });
    const before = resolve(iweb(), '2026-12-25', auto);
    resolve(iweb(), '2026-12-25', { ...auto, mode: 'manual', manual: 'christmas' });
    resolve(iweb(), '2026-12-25', auto, { preview: 'winter' });
    expect(auto).toEqual(prefs({ experiences: ww(true), snoozed: { christmas: '2026-12-15' } }));
    expect(ids(resolve(iweb(), '2026-12-25', auto))).toEqual(ids(before));
    expect(ids(before)).toEqual(['winter-wonderland']);
  });

  it('a preview shows an experience for the session, outside its dates and whatever the mode', () => {
    const res = resolve(iweb(), '2026-07-01', prefs({ mode: 'off' }), { preview: 'christmas' });
    expect(res.mode).toBe('preview');
    expect(ids(res)).toEqual(['winter', 'christmas']); // as it is at Christmas here
    expect(res.occasion).toMatchObject({ source: 'preview', level: 1 });
    expect(res.base).toMatchObject({ source: 'preview' });
    const south = resolveExperiences({ registry: iweb(), date: d('2026-07-01'), prefs: prefs(), region: 'south', preview: 'christmas' });
    expect(ids(south)).toEqual(['christmas']);
    expect(ids(resolve(iweb(), '2026-07-01', prefs(), { preview: 'winter' }))).toEqual(['winter']);
    expect(resolve(iweb(), '2026-07-01', prefs(), { preview: 'gone' }).mode).toBe('auto');
  });

  it('says what comes next', () => {
    const next = nextExperience({ registry: iweb(), date: d('2026-07-01'), prefs: prefs(), region: 'north' });
    expect(next).toMatchObject({ id: 'winter', name: 'Winter' });
    expect(next.start).toEqual({ y: 2026, m: 12, d: 1 });
    // In the south, July is winter already: Christmas is next.
    const south = nextExperience({ registry: iweb(), date: d('2026-07-01'), prefs: prefs(), region: 'south' });
    expect(south).toMatchObject({ id: 'christmas' });
    expect(south.start).toEqual({ y: 2026, m: 12, d: 15 });
    expect(nextExperience({ registry: iweb(), date: d('2026-12-20'), prefs: prefs(), region: 'south' })).toMatchObject({ id: 'winter', start: { y: 2027, m: 6, d: 1 } });
  });
});

describe('Winter: the season’s snow, by each region’s calendar', () => {
  const winterOn = (iso, region = 'north', p = prefs()) => ids(resolveExperiences({ registry: iweb(), date: d(iso), prefs: p, region })).includes('winter');

  it('December to February in the north and in India, June to August in the south', () => {
    for (const region of ['north', 'india']) {
      expect([region, winterOn('2026-11-30', region), winterOn('2026-12-01', region), winterOn('2027-02-28', region), winterOn('2027-03-01', region)]).toEqual([region, false, true, true, false]);
    }
    expect([winterOn('2026-05-31', 'south'), winterOn('2026-06-01', 'south'), winterOn('2026-08-31', 'south'), winterOn('2026-09-01', 'south')]).toEqual([false, true, true, false]);
    expect(winterOn('2026-07-01', 'north')).toBe(false);
  });

  it('one winter across the new year, and 29 February in a leap year', () => {
    const dec = resolve(iweb(), '2026-12-31');
    const jan = resolve(iweb(), '2027-01-01');
    expect(dec.base.occurrence.key).toBe('2026-12-01');
    expect(jan.base.occurrence.key).toBe('2026-12-01');
    expect(jan.base.occurrence.end).toEqual({ y: 2027, m: 2, d: 28 });
    const leap = resolve(iweb(), '2028-02-29');
    expect(leap.base.id).toBe('winter');
    expect(leap.base.occurrence.end).toEqual({ y: 2028, m: 2, d: 29 });
    expect(winterOn('2028-03-01')).toBe(false);
  });

  it('never in the tropics, on any day of the year', () => {
    for (const region of TROPICS) {
      for (let day = 0; day < 366; day += 1) {
        const date = new Date(Date.UTC(2028, 0, 1 + day));
        expect(winterOn(date.toISOString().slice(0, 10), region)).toBe(false);
      }
    }
  });

  it('gently: a light snow as it begins and ends, fuller through the middle', () => {
    const level = (iso) => resolve(iweb(), iso, prefs({ experiences: { christmas: { enabled: false } } })).base.level;
    expect(level('2026-12-01')).toBeCloseTo(0.3);
    expect(level('2026-12-15')).toBeCloseTo(0.6);
    expect(level('2027-01-20')).toBeCloseTo(0.6);
    expect(level('2027-02-28')).toBeCloseTo(0.3);
  });

  it('follows the region it’s given: changing it changes the season, not the user’s choices', () => {
    const p = prefs();
    expect(winterOn('2026-07-15', 'north', p)).toBe(false);
    expect(winterOn('2026-07-15', 'south', p)).toBe(true);
    expect(p).toEqual(prefs());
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

  it('Autumn registers, with its own effect, and follows each region’s autumn', () => {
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
    // India's post-monsoon months are its autumn: October and November, not September's monsoon
    // (that's Monsoon's).
    const india = resolveExperiences({ registry: r, date: d('2026-10-01'), prefs: prefs(), region: 'india' });
    expect(india.base.id).toBe('autumn');
    expect(india.base.occurrence.key).toBe('2026-10-01');
    expect(ids(resolveExperiences({ registry: r, date: d('2026-09-15'), prefs: prefs(), region: 'india' }))).toEqual(['monsoon']);
    // The tropics have no autumn: never the wrong season (where it's the wet season on 1 October,
    // it's Monsoon; elsewhere, nothing).
    const tropics = Object.fromEntries(TROPICS.map((region) => [region, ids(resolveExperiences({ registry: r, date: d('2026-10-01'), prefs: prefs(), region }))]));
    expect(tropics).toEqual({ 'tropical-north': ['monsoon'], 'tropical-south': [], equatorial: [], 'east-africa': ['monsoon'] });
    // Its phases: a gentle start, all there from its 30th day, fading in its last week.
    expect(north.base.level).toBeCloseTo(0.3 + 0.7 * (30 / 30)); // 1 October is day 30
    const lastDay = resolveExperiences({ registry: r, date: d('2026-11-30'), prefs: prefs(), region: 'north' });
    expect(lastDay.base.level).toBeCloseTo(0.2);
    // And December is Winter's and Christmas's (autumn ends on 30 November).
    expect(ids(resolve(r, '2026-12-24'))).toEqual(['winter', 'christmas']);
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
    // After New Year, India's monsoon comes first (June); after it has begun, the festival.
    expect(nextExperience({ registry: r, date: d('2027-01-01'), prefs: prefs(), region: 'india' })).toMatchObject({ id: 'monsoon', start: { y: 2027, m: 6, d: 1 } });
    expect(nextExperience({ registry: r, date: d('2027-06-01'), prefs: prefs(), region: 'india' }).id).toBe('festival-of-lights');
  });

  it('candidates lists everything on today, before composition', () => {
    const r = iweb();
    r.register(AUTUMN);
    r.register(HALLOWEEN);
    const list = candidates({ registry: r, date: d('2026-10-30'), prefs: prefs({ experiences: ww(true) }), region: 'north' });
    expect(list.map((e) => [e.id, e.source])).toEqual([['winter-wonderland', 'user'], ['autumn', 'calendar'], ['halloween', 'calendar']]);
  });
});
