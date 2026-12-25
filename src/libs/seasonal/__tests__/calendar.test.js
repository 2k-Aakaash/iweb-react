import { describe, expect, it } from 'vitest';
import {
  addDays,
  checkDayRef,
  checkPhases,
  checkSchedule,
  compareDates,
  dayIn,
  dayNumber,
  easter,
  fromDayNumber,
  fromISO,
  hasMain,
  isLeapYear,
  levelOn,
  localDate,
  nextMidnight,
  nextOccurrence,
  nthWeekday,
  occurrenceOn,
  registerRule,
  ruleInfo,
  tableRule,
  toISO,
} from '../calendar.js';
import { CHRISTMAS } from '../experiences/christmas.js';

const d = (iso) => fromISO(iso);
const on = (iso, schedule = CHRISTMAS.schedule) => occurrenceOn(schedule, d(iso));
const level = (iso) => levelOn(CHRISTMAS.phases, on(iso), d(iso));

describe('Christmas on the calendar', () => {
  it('is off on 14 December and on from the 15th', () => {
    expect(on('2026-12-14')).toBeNull();
    expect(on('2026-12-15')).toMatchObject({ key: '2026-12-15' });
    expect(toISO(on('2026-12-15').start)).toBe('2026-12-15');
    expect(toISO(on('2026-12-15').end)).toBe('2026-12-26');
  });

  it('is on, fully, on Christmas Eve and Christmas Day', () => {
    expect(on('2026-12-24')).not.toBeNull();
    expect(on('2026-12-25')).not.toBeNull();
    expect(level('2026-12-24')).toBe(1);
    expect(level('2026-12-25')).toBe(1);
  });

  it('builds up from the 15th and fades on the 26th', () => {
    expect(level('2026-12-15')).toBeCloseTo(0.4);
    expect(level('2026-12-20')).toBeCloseTo(0.4 + 0.6 * (5 / 9));
    expect(level('2026-12-23')).toBeGreaterThan(level('2026-12-20'));
    expect(level('2026-12-23')).toBeLessThan(1);
    expect(level('2026-12-26')).toBeCloseTo(0.5);
  });

  it('is gone on the 27th and until next December', () => {
    for (const iso of ['2026-12-27', '2026-12-31', '2027-01-01', '2027-06-15', '2027-12-14']) expect(on(iso)).toBeNull();
  });

  it('comes back next year by itself, as a different occurrence', () => {
    const next = on('2027-12-15');
    expect(next.key).toBe('2027-12-15');
    expect(next.key).not.toBe(on('2026-12-20').key); // a snooze of 2026's doesn't cover 2027's
    expect(toISO(nextOccurrence(CHRISTMAS.schedule, d('2026-12-27')).start)).toBe('2027-12-15');
    expect(toISO(nextOccurrence(CHRISTMAS.schedule, d('2026-07-01')).start)).toBe('2026-12-15');
    // Each year for a long while.
    for (let y = 2026; y <= 2060; y += 1) {
      expect(on(`${y}-12-25`)?.key).toBe(`${y}-12-15`);
      expect(on(`${y}-12-27`)).toBeNull();
    }
  });
});

describe('dates', () => {
  it('knows leap years', () => {
    expect([2024, 2028, 2000, 2400].every(isLeapYear)).toBe(true);
    expect([2026, 2027, 1900, 2100].some(isLeapYear)).toBe(false);
  });

  it('counts days without time zones', () => {
    for (const iso of ['1970-01-01', '2024-02-29', '2026-12-31', '2100-03-01']) {
      expect(toISO(fromDayNumber(dayNumber(d(iso))))).toBe(iso);
    }
    expect(toISO(addDays(d('2026-12-31'), 1))).toBe('2027-01-01');
    expect(toISO(addDays(d('2028-02-28'), 1))).toBe('2028-02-29');
    expect(toISO(addDays(d('2027-02-28'), 1))).toBe('2027-03-01');
    expect(compareDates(d('2026-12-24'), d('2026-12-25'))).toBe(-1);
  });

  it('reads only real dates', () => {
    expect(fromISO('2026-02-30')).toBeNull();
    expect(fromISO('2027-02-29')).toBeNull();
    expect(fromISO('2028-02-29')).toEqual({ y: 2028, m: 2, d: 29 });
    expect(fromISO('2026-1-5')).toBeNull();
    expect(fromISO(20261225)).toBeNull();
  });

  it('takes the date from the user’s own calendar, in their time zone', () => {
    // One instant: 23:30 on Christmas Eve in London is already Christmas Day in India and
    // Tokyo, and still the afternoon of the 24th in California.
    const instant = new Date('2026-12-24T23:30:00Z');
    expect(localDate(instant, 'Europe/London')).toEqual({ y: 2026, m: 12, d: 24 });
    expect(localDate(instant, 'Asia/Kolkata')).toEqual({ y: 2026, m: 12, d: 25 });
    expect(localDate(instant, 'Asia/Tokyo')).toEqual({ y: 2026, m: 12, d: 25 });
    expect(localDate(instant, 'America/Los_Angeles')).toEqual({ y: 2026, m: 12, d: 24 });
    // The end: the 27th comes earlier in Tokyo than in Honolulu.
    const later = new Date('2026-12-27T05:00:00Z');
    expect(on(toISO(localDate(later, 'Asia/Tokyo')))).toBeNull();
    expect(on(toISO(localDate(later, 'Pacific/Honolulu')))).not.toBeNull();
  });

  it('finds the next local midnight', () => {
    const m = nextMidnight(new Date(2026, 11, 24, 23, 59, 59));
    expect([m.getFullYear(), m.getMonth(), m.getDate(), m.getHours(), m.getMinutes()]).toEqual([2026, 11, 25, 0, 0]);
    const y = nextMidnight(new Date(2026, 11, 31, 12, 0, 0));
    expect([y.getFullYear(), y.getMonth(), y.getDate()]).toEqual([2027, 0, 1]);
    // Just after midnight, the next one is a day away.
    const z = nextMidnight(new Date(2026, 11, 25, 0, 0, 1));
    expect(z.getDate()).toBe(26);
  });
});

describe('schedules', () => {
  it('crosses the new year', () => {
    const s = { type: 'annual', start: { month: 12, day: 20 }, end: { month: 1, day: 6 } };
    expect(on('2026-12-19', s)).toBeNull();
    expect(on('2026-12-31', s).key).toBe('2026-12-20');
    expect(on('2027-01-03', s).key).toBe('2026-12-20');
    expect(toISO(on('2027-01-03', s).end)).toBe('2027-01-06');
    expect(on('2027-01-07', s)).toBeNull();
    // Keyframes by date, on both sides of the new year.
    const phases = [{ at: '12-20', level: 0 }, { at: '01-01', level: 1 }];
    expect(levelOn(phases, on('2026-12-20', s), d('2026-12-20'))).toBe(0);
    expect(levelOn(phases, on('2027-01-01', s), d('2027-01-01'))).toBe(1);
    expect(levelOn(phases, on('2026-12-26', s), d('2026-12-26'))).toBeCloseTo(6 / 12);
  });

  it('keeps 29 February in other years (the 28th, or 1 March)', () => {
    const feb28 = { type: 'annual', start: { month: 2, day: 29 }, end: { month: 2, day: 29 } };
    const mar1 = { ...feb28, leapDay: 'mar1' };
    expect(on('2028-02-29', feb28)).not.toBeNull();
    expect(on('2028-02-28', feb28)).toBeNull();
    expect(on('2027-02-28', feb28)).not.toBeNull();
    expect(on('2027-03-01', feb28)).toBeNull();
    expect(on('2027-03-01', mar1)).not.toBeNull();
    expect(on('2027-02-28', mar1)).toBeNull();
  });

  it('finds dates that move', () => {
    expect(easter(2024)).toEqual({ y: 2024, m: 3, d: 31 });
    expect(easter(2025)).toEqual({ y: 2025, m: 4, d: 20 });
    expect(easter(2026)).toEqual({ y: 2026, m: 4, d: 5 });
    expect(nthWeekday(2026, { month: 11, weekday: 4, n: 4 })).toEqual({ y: 2026, m: 11, d: 26 }); // Thanksgiving
    expect(nthWeekday(2026, { month: 5, weekday: 1, n: -1 })).toEqual({ y: 2026, m: 5, d: 25 }); // last Monday of May
    const eastertide = { type: 'movable', rule: 'easter', before: 2, after: 1 };
    expect(on('2026-04-03', eastertide).key).toBe('2026-04-03');
    expect(on('2026-04-06', eastertide)).not.toBeNull();
    expect(on('2026-04-07', eastertide)).toBeNull();
  });

  it('takes new rules for dates that move (a lunar festival, by table)', () => {
    const table = { 2026: { y: 2026, m: 11, d: 8 }, 2027: { y: 2027, m: 10, d: 29 } };
    registerRule('test-lantern-festival', { find: (y) => table[y] || null });
    const s = { type: 'movable', rule: 'test-lantern-festival', before: 1, after: 1 };
    expect(checkSchedule(s)).toEqual([]);
    expect(on('2026-11-09', s).key).toBe('2026-11-07');
    expect(on('2026-11-10', s)).toBeNull();
    expect(toISO(nextOccurrence(s, d('2026-12-01')).start)).toBe('2027-10-28');
    expect(() => registerRule('test-lantern-festival', { find: () => null })).toThrow();
  });

  it('never starts a manual schedule by itself', () => {
    expect(on('2026-12-25', { type: 'manual' })).toBeNull();
    expect(nextOccurrence({ type: 'manual' }, d('2026-12-25'))).toBeNull();
  });

  it('refuses broken schedules and phases, saying what’s wrong', () => {
    expect(checkSchedule(CHRISTMAS.schedule)).toEqual([]);
    expect(checkSchedule(null)).toEqual(['schedule is required']);
    expect(checkSchedule({ type: 'yearly' })[0]).toMatch(/isn’t one of/);
    expect(checkSchedule({ type: 'annual', start: { month: 13, day: 1 }, end: { month: 12, day: 26 } })[0]).toMatch(/month must be 1–12/);
    expect(checkSchedule({ type: 'annual', start: { month: 2, day: 30 }, end: { month: 3, day: 1 } })[0]).toMatch(/doesn’t exist/);
    expect(checkSchedule({ type: 'annual', start: { month: 12, day: 15 }, end: { month: 12, day: 26 }, leapDay: 'skip' })[0]).toMatch(/leapDay/);
    expect(checkSchedule({ type: 'range', start: '2026-12-26', end: '2026-12-15' })[0]).toMatch(/before/);
    expect(checkSchedule({ type: 'range', start: '2026-02-30', end: '2026-03-01' })[0]).toMatch(/real dates/);
    expect(checkSchedule({ type: 'movable', rule: 'unknown' })[0]).toMatch(/isn’t a known date rule/);
    expect(checkSchedule({ type: 'movable', rule: 'nth-weekday', params: { month: 11, weekday: 9, n: 4 } })[0]).toMatch(/weekday/);
    expect(checkSchedule({ type: 'movable', rule: 'easter', before: 400 })[0]).toMatch(/0–180/);
    expect(checkSchedule({ type: 'season' })[0]).toMatch(/season/);
    expect(checkPhases(CHRISTMAS.phases)).toEqual([]);
    expect(checkPhases('soon')).toEqual(['phases must be a list']);
    expect(checkPhases([{ at: 'Dec 24', level: 1 }])[0]).toMatch(/at must be/);
    expect(checkPhases([{ at: '12-24', level: 2 }])[0]).toMatch(/level must be 0–1/);
    expect(checkPhases([{ at: '02-30', level: 1 }])[0]).toMatch(/at must be/);
  });
});

describe('Days within an occurrence, as full dates', () => {
  const iso = (date) => (date ? toISO(date) : null);
  const holidays = { type: 'annual', start: { month: 12, day: 20 }, end: { month: 1, day: 6 }, main: { month: 1, day: 1 } };

  it('puts a month and day in whichever year of the occurrence it falls in', () => {
    const occ = on('2026-12-28', holidays);
    expect(iso(dayIn('12-25', occ))).toBe('2026-12-25');
    expect(iso(dayIn('01-01', occ))).toBe('2027-01-01'); // next year's New Year's Day, not this year's
    expect(iso(dayIn('01-06', occ))).toBe('2027-01-06');
    expect(dayIn('03-01', occ)).toBeNull(); // not in this occurrence at all
    // In January, the same occurrence: the 25th is last year's
    const jan = on('2027-01-03', holidays);
    expect(jan.key).toBe('2026-12-20');
    expect(iso(dayIn('12-25', jan))).toBe('2026-12-25');
    expect(iso(dayIn('01-01', jan))).toBe('2027-01-01');
  });

  it('counts whole days from the start, or back from the end', () => {
    const occ = on('2026-12-20');
    expect(iso(dayIn(0, occ))).toBe('2026-12-15');
    expect(iso(dayIn(9, occ))).toBe('2026-12-24');
    expect(iso(dayIn(-1, occ))).toBe('2026-12-26');
    expect(iso(dayIn(-2, occ))).toBe('2026-12-25');
    expect(dayIn(1.5, occ)).toBeNull();
  });

  it('names the main day of a movable date, and days around it', () => {
    const eastertide = { type: 'movable', rule: 'easter', before: 7, after: 1 };
    for (const [y, sunday] of [[2026, '2026-04-05'], [2027, '2027-03-28'], [2028, '2028-04-16']]) {
      const occ = occurrenceOn(eastertide, fromISO(sunday));
      expect(iso(occ.main)).toBe(sunday);
      expect(iso(dayIn('main', occ))).toBe(sunday);
      expect(iso(dayIn('main-2', occ))).toBe(toISO(addDays(fromISO(sunday), -2))); // Good Friday, whichever month it's in
      expect(iso(dayIn('main+1', occ))).toBe(toISO(addDays(fromISO(sunday), 1)));
      expect(occ.start.y).toBe(y);
    }
    expect(hasMain(eastertide)).toBe(true);
  });

  it('gives annual and one-off schedules a main day when they name one', () => {
    expect(iso(on('2026-12-21', holidays).main)).toBe('2027-01-01');
    expect(iso(on('2026-12-20').main)).toBeNull(); // Christmas names its days by date instead
    expect(dayIn('main', on('2026-12-20'))).toBeNull();
    const once = { type: 'range', start: '2026-12-30', end: '2027-01-03', main: '2027-01-01' };
    const occ = on('2026-12-31', once);
    expect(iso(occ.main)).toBe('2027-01-01');
    expect(iso(dayIn('12-31', occ))).toBe('2026-12-31');
    expect(iso(dayIn('01-02', occ))).toBe('2027-01-02');
    expect(hasMain(once)).toBe(true);
    expect(hasMain({ type: 'range', start: '2026-12-30', end: '2027-01-03' })).toBe(false);
  });

  it('keeps 29 February in leap years, and moves it in the others', () => {
    const leap = { type: 'annual', start: { month: 2, day: 20 }, end: { month: 3, day: 5 }, main: { month: 2, day: 29 } };
    expect(iso(on('2028-02-25', leap).main)).toBe('2028-02-29');
    expect(iso(on('2027-02-25', leap).main)).toBe('2027-02-28');
    expect(iso(on('2027-02-25', { ...leap, leapDay: 'mar1' }).main)).toBe('2027-03-01');
    expect(iso(dayIn('02-29', on('2028-03-01', leap)))).toBe('2028-02-29');
    expect(iso(dayIn('03-01', on('2028-02-21', leap)))).toBe('2028-03-01');
    const across = { type: 'range', start: '2028-02-27', end: '2028-03-02' };
    expect(iso(dayIn(2, on('2028-02-28', across)))).toBe('2028-02-29');
    expect(iso(dayIn(2, on('2027-02-28', { type: 'range', start: '2027-02-27', end: '2027-03-02' })))).toBe('2027-03-01');
  });

  it('names no day with 29 February in a year without one (the schedule’s own leap day moves; a reference doesn’t)', () => {
    const leap = { type: 'annual', start: { month: 2, day: 20 }, end: { month: 3, day: 10 }, main: { month: 2, day: 29 } };
    for (const leapDay of ['feb28', 'mar1']) {
      const occ = on('2027-02-25', { ...leap, leapDay });
      expect(dayIn('02-29', occ)).toBeNull(); // not the 28th, not 1 March: there's no such day
      expect(iso(dayIn('02-28', occ))).toBe('2027-02-28');
      expect(iso(occ.main)).toBe(leapDay === 'mar1' ? '2027-03-01' : '2027-02-28'); // the schedule's own main day still has one
      expect(iso(dayIn('main', occ))).toBe(iso(occ.main));
    }
    expect(iso(dayIn('02-29', on('2028-02-25', leap)))).toBe('2028-02-29');
    // A named day on it is simply absent that year, and a level keyframe on it is skipped.
    expect(levelOn([{ at: '02-20', level: 0 }, { at: '02-29', level: 1 }], on('2027-02-25', leap), d('2027-02-28'))).toBe(0);
    expect(levelOn([{ at: '02-20', level: 0 }, { at: '02-29', level: 1 }], on('2028-02-25', leap), d('2028-02-29'))).toBe(1);
  });

  it('sets levels from main days, and from days counted back from the end', () => {
    const occ = occurrenceOn({ type: 'movable', rule: 'easter', before: 7, after: 1 }, fromISO('2026-04-01'));
    const phases = [{ at: 0, level: 0.2 }, { at: 'main', level: 1 }, { at: -1, level: 0.5 }];
    expect(levelOn(phases, occ, fromISO('2026-03-29'))).toBeCloseTo(0.2);
    expect(levelOn(phases, occ, fromISO('2026-04-05'))).toBe(1);
    expect(levelOn(phases, occ, fromISO('2026-04-06'))).toBe(0.5);
    expect(levelOn(phases, occ, fromISO('2026-04-02'))).toBeCloseTo(0.2 + (0.8 * 4) / 7);
  });

  it('checks day references', () => {
    for (const ok of ['12-24', '02-29', 'main', 'main+1', 'main-12', 0, -1, 30]) expect(checkDayRef(ok, 'at')).toEqual([]);
    for (const bad of ['12-32', '13-01', 'Main', 'main+', 'main*2', 'christmas', 1.5, 1000, null]) expect(checkDayRef(bad, 'at')).toHaveLength(1);
    expect(checkPhases([{ at: 'main-1', level: 0.5 }, { at: -1, level: 0 }])).toEqual([]);
    expect(checkSchedule({ ...holidays, main: { month: 3, day: 1 } })[0]).toMatch(/main must fall between/);
    expect(checkSchedule({ ...holidays, main: { month: 2, day: 30 } })[0]).toMatch(/doesn’t exist/);
    expect(checkSchedule({ type: 'range', start: '2026-12-30', end: '2027-01-03', main: '2027-02-01' })[0]).toMatch(/main must be a date between/);
  });
});

describe('Local dates at the edges of a day', () => {
  it('turns over at the user’s own midnight', () => {
    expect(localDate(new Date(2026, 11, 24, 23, 59, 59, 999))).toEqual({ y: 2026, m: 12, d: 24 });
    expect(localDate(new Date(2026, 11, 25, 0, 0, 0, 0))).toEqual({ y: 2026, m: 12, d: 25 });
    expect(localDate(new Date(2026, 11, 31, 23, 59, 59, 999))).toEqual({ y: 2026, m: 12, d: 31 });
    expect(localDate(new Date(2027, 0, 1, 0, 0, 0, 0))).toEqual({ y: 2027, m: 1, d: 1 });
  });

  it('reads the date in another time zone from the same instant', () => {
    const instant = new Date(Date.UTC(2026, 11, 24, 18, 29, 59)); // 23:59:59 in India
    expect(localDate(instant, 'Asia/Kolkata')).toEqual({ y: 2026, m: 12, d: 24 });
    expect(localDate(new Date(instant.getTime() + 1000), 'Asia/Kolkata')).toEqual({ y: 2026, m: 12, d: 25 });
    expect(localDate(new Date(Date.UTC(2026, 11, 31, 11, 0)), 'Pacific/Auckland')).toEqual({ y: 2027, m: 1, d: 1 });
    expect(localDate(new Date(Date.UTC(2027, 0, 1, 7, 59)), 'America/Los_Angeles')).toEqual({ y: 2026, m: 12, d: 31 });
  });

  it('puts Christmas Eve’s last second and Christmas Day’s first on the right days', () => {
    const eve = localDate(new Date(2026, 11, 24, 23, 59, 59));
    const day = localDate(new Date(2026, 11, 25, 0, 0, 1));
    expect(toISO(dayIn('12-24', occurrenceOn(CHRISTMAS.schedule, eve)))).toBe(toISO(eve));
    expect(toISO(dayIn('12-25', occurrenceOn(CHRISTMAS.schedule, day)))).toBe(toISO(day));
  });
});

describe('Date rules say how far they can be trusted', () => {
  it('describes the built-in rules', () => {
    expect(ruleInfo('easter')).toMatchObject({ kind: 'computed', accuracy: 'exact', years: [1583, 4099] });
    expect(ruleInfo('nth-weekday')).toMatchObject({ kind: 'computed', accuracy: 'exact', years: null });
    expect(ruleInfo('no-such-rule')).toBeNull();
  });

  it('gives no date outside a rule’s years, rather than a guess', () => {
    registerRule('test-easter-soon', { find: (y) => easter(y), years: [2026, 2027], accuracy: 'exact' });
    const s = { type: 'movable', rule: 'test-easter-soon' };
    expect(on('2026-04-05', s)).not.toBeNull();
    expect(on('2028-04-16', s)).toBeNull();
    expect(toISO(nextOccurrence(s, d('2026-05-01')).start)).toBe('2027-03-28');
    expect(nextOccurrence(s, d('2027-05-01'))).toBeNull();
    expect(occurrenceOn({ type: 'movable', rule: 'easter' }, d('1500-04-01'))).toBeNull();
  });

  it('builds a rule from a table of published dates, which knows its own coverage', () => {
    registerRule('test-festival-table', tableRule(['2025-10-20', '2026-11-08', '2027-10-29', '2028-10-17'], { note: 'Published dates' }));
    expect(ruleInfo('test-festival-table')).toEqual({ name: 'test-festival-table', kind: 'table', accuracy: 'exact', years: [2025, 2028], note: 'Published dates' });
    const s = { type: 'movable', rule: 'test-festival-table', before: 2, after: 2 };
    expect(toISO(on('2026-11-08', s).main)).toBe('2026-11-08');
    expect(toISO(nextOccurrence(s, d('2026-12-01')).main)).toBe('2027-10-29');
    expect(nextOccurrence(s, d('2028-12-01'))).toBeNull(); // the table ends; nothing is made up for 2029
    expect(() => tableRule([])).toThrow(/list of dates/);
    expect(() => tableRule(['2026-02-30'])).toThrow(/real date/);
    expect(() => tableRule(['2026-01-01', '2026-12-01'])).toThrow(/twice/);
  });

  it('refuses malformed rules', () => {
    expect(() => registerRule('test-bad-kind', { find: () => null, kind: 'guess' })).toThrow(/kind/);
    expect(() => registerRule('test-bad-accuracy', { find: () => null, accuracy: 'roughly' })).toThrow(/accuracy/);
    expect(() => registerRule('test-bad-years', { find: () => null, years: [2030, 2020] })).toThrow(/years/);
    expect(() => registerRule('Bad Name', { find: () => null })).toThrow(/name/);
    expect(() => registerRule('test-no-find', {})).toThrow(/find/);
  });

  it('ignores a rule’s answer when it isn’t a real date', () => {
    registerRule('test-broken-rule', { find: (y) => ({ y, m: 2, d: 30 }) });
    expect(occurrenceOn({ type: 'movable', rule: 'test-broken-rule' }, d('2026-02-28'))).toBeNull();
  });
});
