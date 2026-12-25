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
const { dayLabel, seasonalSummary } = await import('../../../components/settings/seasonsText.js');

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
  it('has Christmas and Winter Wonderland, and the snow to draw them', () => {
    expect(seasonalExperiences.list().map((e) => e.id)).toEqual(['christmas', 'winter-wonderland']);
    expect(seasonalExperiences.loader('christmas')).toBeTypeOf('function');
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
    expect(islandInfo(stateOn('2026-12-27'))).toBeNull(); // over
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
    expect(activeProviders(stateOn('2026-07-20'))).toEqual([]);
    expect(activeProviders(null)).toEqual([]);
    expect(experiencesUsing('snow').map((e) => e.id)).toEqual(['christmas', 'winter-wonderland']);
    expect(experiencesUsing('rain')).toEqual([]);
  });

  it('says where an experience with a calendar stands', () => {
    expect(calendarStatus('christmas', state({ today: '2026-12-20' }), { snoozed: {} })).toEqual({ on: true, snoozed: false, start: '2026-12-15', end: '2026-12-26' });
    expect(calendarStatus('christmas', state({ today: '2026-12-20' }), { snoozed: { christmas: '2026-12-15' } }).snoozed).toBe(true);
    expect(calendarStatus('christmas', state({ today: '2026-12-28' }), { snoozed: {} })).toMatchObject({ on: false, start: '2027-12-15', end: '2027-12-26' });
    expect(calendarStatus('winter-wonderland', state(), { snoozed: {} })).toBeNull();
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
});
