import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';

// iWeb's own Seasonal Engine (libs/seasonal/index.js), as the homepage uses it.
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

const seasonalLib = await import('../index.js');
const { activeProviders, calendarStatus, experiencesUsing, greetingFor, islandInfo, seasonal, seasonalEffects, seasonalExperiences } = seasonalLib;
const { createSeasonalEngine } = await import('../engine.js');
const { normalizeSeasonal } = await import('../prefs.js');
const { dayLabel, seasonText, seasonalSummary } = await import('../../../components/settings/seasonsText.js');

const state = (over) => ({
  today: '2026-12-20',
  region: { id: 'north' },
  base: null,
  occasion: { id: 'christmas', name: 'Christmas', source: 'calendar' },
  effects: ['snowfall', 'snow-accumulation'],
  visual: seasonalExperiences.get('christmas').visual,
  ...over,
});

// iWeb's own experiences and effects, in an engine of their own on a given day (at noon).
function engineOn(iso, over = {}) {
  const p = normalizeSeasonal({ ...over });
  const engine = createSeasonalEngine({
    registry: seasonalExperiences,
    effects: seasonalEffects,
    prefs: { get: () => p, subscribe: () => () => {}, set() {}, setOn() {} },
    now: () => new Date(`${iso}T12:00:00`),
    doc: null,
  });
  engine.evaluate();
  return engine;
}
const stateOn = (iso, over) => engineOn(iso, over).getState();

describe('iWeb’s Seasonal Engine', () => {
  it('has Christmas, Winter, Monsoon and Winter Wonderland, and the snow and the rain to draw them', () => {
    expect(seasonalExperiences.list().map((e) => e.id)).toEqual(['christmas', 'winter', 'monsoon', 'winter-wonderland']);
    expect(seasonalExperiences.loader('monsoon')).toBeFalsy(); // the rain is all it has
    expect(seasonalExperiences.get('monsoon')).toMatchObject({ category: 'season', role: 'base', schedule: { type: 'season', season: 'monsoon' }, regions: ['all'], island: { icon: 'rain' } });
    expect(seasonalEffects.providerOf('rainfall').id).toBe('rain');
    expect(seasonalExperiences.loader('christmas')).toBeTypeOf('function');
    expect(seasonalExperiences.loader('winter')).toBeFalsy(); // the snow is all it has: nothing of its own to load
    expect(seasonalExperiences.get('winter')).toMatchObject({ category: 'season', role: 'base', schedule: { type: 'season', season: 'winter' }, regions: ['all'] });
    // Christmas brings no snow of its own: Winter's, where it's winter, has its Santa hat.
    expect(seasonalExperiences.get('christmas').effects).toEqual([]);
    expect(seasonalExperiences.get('christmas').visual.snowman.hat).toBe('santa');
    expect(seasonalEffects.providerOf('snowfall').id).toBe('snow');
    expect(seasonalEffects.providerOf('snow-accumulation').id).toBe('snow'); // one snow draws both
  });

  it('knows what’s on when the page loads, without having started anything', () => {
    const s = seasonal.getState();
    expect(s.started).toBe(false);
    expect(s.units).toEqual({});
    expect(typeof s.today).toBe('string');
  });

  it('greets on Christmas Eve and Christmas Day only', () => {
    expect(greetingFor(stateOn('2026-12-24'))).toBe('Happy Christmas Eve');
    expect(greetingFor(stateOn('2026-12-25'))).toBe('Merry Christmas');
    expect(greetingFor(stateOn('2026-12-20'))).toBeNull();
    expect(greetingFor(stateOn('2026-12-25', { mode: 'off' }))).toBeNull(); // Christmas isn't on
    expect(greetingFor(stateOn('2027-12-24'))).toBe('Happy Christmas Eve'); // every year
    expect(greetingFor(null)).toBeNull();
  });

  it('counts down to Christmas Day on the island, then names the day', () => {
    expect(islandInfo(stateOn('2026-12-20'))).toEqual({ id: 'christmas', title: 'Christmas', icon: 'snowflake', day: null, daysLeft: 5, until: '2026-12-26', preview: false });
    expect(islandInfo(stateOn('2026-12-15'))).toMatchObject({ daysLeft: 10 });
    // Christmas Eve has its name (the island says it rather than "1 day").
    expect(islandInfo(stateOn('2026-12-24'))).toMatchObject({ day: 'Christmas Eve', daysLeft: 1 });
    expect(islandInfo(stateOn('2026-12-25'))).toMatchObject({ day: 'Christmas Day', daysLeft: null });
    expect(islandInfo(stateOn('2026-12-26'))).toMatchObject({ day: null, daysLeft: null });
    // Over: the season's own, until its last day.
    expect(islandInfo(stateOn('2026-12-27'))).toEqual({ id: 'winter', title: 'Winter', icon: 'snowflake', day: null, daysLeft: null, until: '2027-02-28', preview: false });
    expect(islandInfo(stateOn('2026-12-10'))).toMatchObject({ id: 'winter' });
    expect(islandInfo(stateOn('2026-07-20'))).toBeNull();
    expect(islandInfo(stateOn('2026-12-27', { region: 'south' }))).toBeNull(); // summer there
    // A preview in July: no countdown of 158 days.
    const july = engineOn('2026-07-20');
    july.preview('christmas');
    expect(islandInfo(july.getState())).toMatchObject({ title: 'Christmas', preview: true, day: null, daysLeft: null });
    // Chosen by hand in December (Manual): its days, but no countdown (the calendar didn't bring it).
    expect(islandInfo(stateOn('2026-12-20', { mode: 'manual', manual: 'christmas' }))).toMatchObject({ daysLeft: null });
    expect(islandInfo(stateOn('2026-12-24', { mode: 'manual', manual: 'christmas' }))).toMatchObject({ day: 'Christmas Eve' });
  });

  it('puts Winter Wonderland on the island by its name, and Christmas over it', () => {
    const ww = { experiences: { 'winter-wonderland': { on: true } } };
    expect(islandInfo(stateOn('2026-07-20', ww))).toEqual({ id: 'winter-wonderland', title: 'Winter Wonderland', icon: 'snowflake', day: null, daysLeft: null, until: null, preview: false });
    expect(islandInfo(stateOn('2026-12-24', ww))).toMatchObject({ id: 'christmas', day: 'Christmas Eve' });
    expect(greetingFor(stateOn('2026-07-20', ww))).toBeNull();
  });

  it('names the effects that draw what’s on, and who uses them', () => {
    expect(activeProviders(stateOn('2026-12-24'))).toEqual(['snow']);
    expect(activeProviders(stateOn('2026-12-24', { region: 'south' }))).toEqual([]); // Christmas, without snow
    expect(activeProviders(stateOn('2026-07-20'))).toEqual([]);
    expect(activeProviders(stateOn('2026-07-20', { region: 'south' }))).toEqual(['snow']);
    expect(activeProviders(null)).toEqual([]);
    expect(experiencesUsing('snow').map((e) => e.id)).toEqual(['winter', 'winter-wonderland']);
    // Where it's the monsoon at Christmas, the rain draws it (and Christmas brings no snow there).
    expect(activeProviders(stateOn('2026-12-24', { region: 'tropical-south' }))).toEqual(['rain']);
    expect(experiencesUsing('rain').map((e) => e.id)).toEqual(['monsoon']);
    expect(experiencesUsing('nothing-draws-this')).toEqual([]);
  });

  it('says where an experience with a calendar stands', () => {
    expect(calendarStatus('christmas', state({ today: '2026-12-20' }), { snoozed: {} })).toEqual({ on: true, snoozed: false, start: '2026-12-15', end: '2026-12-26' });
    expect(calendarStatus('christmas', state({ today: '2026-12-20' }), { snoozed: { christmas: '2026-12-15' } }).snoozed).toBe(true);
    expect(calendarStatus('christmas', state({ today: '2026-12-28' }), { snoozed: {} })).toMatchObject({ on: false, start: '2027-12-15', end: '2027-12-26' });
    expect(calendarStatus('winter-wonderland', state(), { snoozed: {} })).toBeNull();
    // A season's dates are the region's.
    expect(calendarStatus('winter', state({ today: '2026-12-20' }), { snoozed: {} })).toEqual({ on: true, snoozed: false, start: '2026-12-01', end: '2027-02-28' });
    expect(calendarStatus('winter', state({ today: '2026-12-20', region: { id: 'south' } }), { snoozed: {} })).toEqual({ on: false, snoozed: false, start: '2027-06-01', end: '2027-08-31' });
    expect(calendarStatus('winter', state({ today: '2026-12-20', region: { id: 'tropical-north' } }), { snoozed: {} })).toEqual({ on: false, snoozed: false, start: null, end: null });
    expect(calendarStatus('winter', state({ today: '2027-01-20' }), { snoozed: { winter: '2026-12-01' } }).snoozed).toBe(true);
  });

  it('puts real dates in Settings’ words', () => {
    // The Christmas card says "On now, until 26 December." and, out of season, "Comes on 15 December 2027."
    const now = calendarStatus('christmas', state({ today: '2026-12-20' }), { snoozed: {} });
    const later = calendarStatus('christmas', state({ today: '2026-12-28' }), { snoozed: {} });
    expect(dayLabel(now.end)).toMatch(/26/);
    expect(dayLabel(later.start, true)).toMatch(/2027/);
    expect(dayLabel('not a date')).toBe('');
    expect(seasonalSummary({ ...state(), mode: 'auto', choice: 'auto', occasion: { name: 'Christmas', end: '2026-12-26' } })).toMatch(/^On now: Christmas, until .*26.*\.$/);
    expect(seasonalSummary({ ...state(), mode: 'auto', choice: 'auto', occasion: null, next: { name: 'Christmas', start: '2027-12-15' } })).toMatch(/^Nothing seasonal today\. Next: Christmas, from .*15/);
  });

  it('says in Settings what’s on, what the user chose, and the season', () => {
    const day = (iso) => dayLabel(iso);
    expect(seasonalSummary(stateOn('2026-12-24'))).toBe(`On now: Christmas, until ${day('2026-12-26')}, and Winter, until ${day('2027-02-28')}.`);
    expect(seasonalSummary(stateOn('2027-01-10'))).toBe(`On now: Winter, until ${day('2027-02-28')}.`);
    expect(seasonalSummary(stateOn('2026-12-24', { region: 'south' }))).toBe(`On now: Christmas, until ${day('2026-12-26')}.`);
    expect(seasonalSummary(stateOn('2026-07-20'))).toBe(`Nothing seasonal today. Next: Winter, from ${day('2026-12-01')}.`);
    const ww = { experiences: { 'winter-wonderland': { on: true } } };
    expect(seasonalSummary(stateOn('2026-12-24', ww))).toBe(`On now: Christmas, until ${day('2026-12-26')}, and Winter Wonderland. Winter is on too: Winter Wonderland shows in its place.`);
    // Manual and previews name what the user picked, and what comes with it.
    expect(seasonalSummary(stateOn('2026-07-20', { mode: 'manual', manual: 'christmas' }))).toBe('Showing Christmas, as you chose, with Winter.');
    expect(seasonalSummary(stateOn('2026-12-24', { mode: 'manual', manual: 'winter-wonderland' }))).toBe('Showing Winter Wonderland, as you chose, with Christmas.');
    expect(seasonalSummary(stateOn('2026-07-20', { mode: 'manual', manual: 'winter', region: 'tropical-north' }))).toBe('Showing Winter, as you chose.');
    expect(seasonalSummary(stateOn('2026-07-20', { mode: 'manual', manual: 'gone' }))).toBe('Choose what to show.');
    const preview = engineOn('2026-12-24');
    preview.preview('winter');
    expect(seasonalSummary(preview.getState())).toBe('Previewing Winter for this session, with Christmas.');
    expect(seasonalSummary(stateOn('2026-12-24', { mode: 'off' }))).toBe('Off: nothing seasonal is shown.');
    // The region's season, and the next.
    expect(seasonText(stateOn('2026-12-24'))).toEqual({ now: `Winter, until ${day('2027-02-28')}`, next: `Spring, from ${day('2027-03-01')}` });
    expect(seasonText(stateOn('2026-10-15', { region: 'india' }))).toEqual({ now: `Post-monsoon, until ${day('2026-11-30')}`, next: `Winter, from ${day('2026-12-01')}` });
    expect(seasonText(stateOn('2026-12-24', { region: 'tropical-north' }))).toEqual({ now: `Dry season, until ${day('2027-04-30')}`, next: `Wet season, from ${day('2027-05-01')}` });
    expect(seasonText(null)).toBeNull();
  });
});
