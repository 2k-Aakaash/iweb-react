import { describe, expect, it } from 'vitest';
import { dateAt, deltaT, instantOf, julianDay, moonPhaseJDE, moonsBetween, nextMoon, seasonJD } from '../astro.js';
import { dayIn, fromISO, nextOccurrence, occurrenceOn, registerRule, ruleInfo, toISO } from '../calendar.js';
import INDIA from '../../calendar/india-holidays.json';

const MINUTE = 1 / 1440;
const jdOf = (iso) => julianDay(new Date(iso));
const near = (jd, iso, minutes = 5) => expect(Math.abs(jd - jdOf(iso))).toBeLessThan(minutes * MINUTE);

describe('Phases of the Moon', () => {
  it('matches Meeus’s worked example (the new moon of February 1977)', () => {
    expect(moonPhaseJDE(-283)).toBeCloseTo(2443192.65118, 5);
  });

  it('finds new moons to within a few minutes', () => {
    near(nextMoon(jdOf('2024-04-01T00:00Z')), '2024-04-08T18:21Z'); // the total solar eclipse
    near(nextMoon(jdOf('2026-02-10T00:00Z')), '2026-02-17T12:01Z'); // the annular eclipse
    near(nextMoon(jdOf('2025-10-15T00:00Z')), '2025-10-21T12:25Z');
    near(nextMoon(jdOf('2026-11-01T00:00Z')), '2026-11-09T07:02Z');
  });

  it('finds full moons to within a few minutes', () => {
    near(nextMoon(jdOf('2025-03-08T00:00Z'), 'full'), '2025-03-14T06:55Z'); // total lunar eclipses
    near(nextMoon(jdOf('2025-09-01T00:00Z'), 'full'), '2025-09-07T18:09Z');
    near(nextMoon(jdOf('2026-02-25T00:00Z'), 'full'), '2026-03-03T11:38Z');
  });

  it('lists the moons in a span, about a month apart', () => {
    const moons = moonsBetween(jdOf('2026-01-01T00:00Z'), jdOf('2027-01-01T00:00Z'));
    expect(moons).toHaveLength(12);
    moons.slice(1).forEach((jd, i) => expect(jd - moons[i]).toBeGreaterThan(29.2));
    moons.slice(1).forEach((jd, i) => expect(jd - moons[i]).toBeLessThan(29.9));
  });
});

describe('Equinoxes and solstices', () => {
  it('finds the December solstice to within a few minutes', () => {
    near(seasonJD(2023, 'december'), '2023-12-22T03:27Z');
    near(seasonJD(2024, 'december'), '2024-12-21T09:20Z');
    near(seasonJD(2025, 'december'), '2025-12-21T15:03Z');
    near(seasonJD(2026, 'december'), '2026-12-21T20:50Z');
  });

  it('finds the others too', () => {
    near(seasonJD(2025, 'march'), '2025-03-20T09:01Z');
    near(seasonJD(2025, 'june'), '2025-06-21T02:42Z');
    near(seasonJD(2025, 'september'), '2025-09-22T18:19Z');
  });

  it('refuses what it can’t work out', () => {
    expect(() => seasonJD(2026, 'midsummer')).toThrow();
    expect(() => seasonJD(500, 'june')).toThrow(/1000–3000/);
  });
});

describe('Dates in a time zone', () => {
  it('puts an instant on the calendar day of a fixed offset', () => {
    const jd = jdOf('2030-02-02T16:07Z'); // 00:07 on 3 February in China
    expect(toISO(dateAt(jd, 0))).toBe('2030-02-02');
    expect(toISO(dateAt(jd, 8))).toBe('2030-02-03');
    expect(toISO(dateAt(jdOf('2026-12-24T18:29Z'), 5.5))).toBe('2026-12-24');
    expect(toISO(dateAt(jdOf('2026-12-24T18:31Z'), 5.5))).toBe('2026-12-25');
    expect(instantOf(jdOf('2026-12-24T18:31Z')).toISOString()).toBe('2026-12-24T18:31:00.000Z');
  });

  it('keeps ΔT near what’s been observed', () => {
    expect(deltaT(2025)).toBeGreaterThan(60);
    expect(deltaT(2025)).toBeLessThan(80);
  });
});

// A rule a Lunar New Year experience could use: the second new moon after the December
// solstice, on China's calendar (UTC+8). Registered here only to prove that a computed,
// lunisolar date works through the same extension point as Easter; iWeb ships no such
// experience. It's 'approximate': in a year with a leap month around the solstice (2033–34)
// the real calendar picks the third new moon, which this simple rule can't know.
function lunarNewYear(y) {
  const solstice = seasonJD(y - 1, 'december');
  const [, second] = moonsBetween(solstice, solstice + 70);
  return dateAt(second, 8);
}
const LUNAR_NEW_YEAR = {
  2020: '2020-01-25', 2021: '2021-02-12', 2022: '2022-02-01', 2023: '2023-01-22', 2024: '2024-02-10',
  2025: '2025-01-29', 2026: '2026-02-17', 2027: '2027-02-06', 2028: '2028-01-26', 2029: '2029-02-13',
  2030: '2030-02-03', 2031: '2031-01-23', 2032: '2032-02-11', 2033: '2033-01-31',
};

describe('A computed festival date, through the date-rule extension point', () => {
  it('gets Lunar New Year right for 2020–2033, including new moons minutes from midnight', () => {
    for (const [y, iso] of Object.entries(LUNAR_NEW_YEAR)) expect(toISO(lunarNewYear(Number(y)))).toBe(iso);
  });

  it('is wrong in a leap-month year, which is why such rules say they’re approximate', () => {
    expect(toISO(lunarNewYear(2034))).not.toBe('2034-02-19');
  });

  it('runs as a movable schedule: occurrences, the main day, and a countdown across the new year', () => {
    registerRule('test-lunar-new-year', { find: lunarNewYear, kind: 'computed', accuracy: 'approximate', years: [2020, 2033], note: 'Second new moon after the December solstice, UTC+8' });
    expect(ruleInfo('test-lunar-new-year')).toMatchObject({ kind: 'computed', accuracy: 'approximate', years: [2020, 2033] });
    const s = { type: 'movable', rule: 'test-lunar-new-year', before: 1, after: 14 };
    const occ = occurrenceOn(s, fromISO('2027-02-10'));
    expect(toISO(occ.main)).toBe('2027-02-06');
    expect(toISO(dayIn('main+14', occ))).toBe('2027-02-20'); // the Lantern Festival
    // From December, the next one is in February of the next year
    const next = nextOccurrence(s, fromISO('2026-12-24'));
    expect(toISO(next.main)).toBe('2027-02-06');
    expect(nextOccurrence(s, fromISO('2033-03-01'))).toBeNull(); // beyond the years it vouches for
  });
});

// india-holidays.json is the Calendar's table of published dates (2025–2028 only). It isn't a
// source for seasonal experiences (it ends, and it's one country's list), but it's a good check
// that the moon phases are the ones these festivals are kept by, and of how far a day can move.
describe('Moon phases against published festival dates (India, 2025–2028)', () => {
  const IST = 5.5;
  const datesOf = (name) => Object.entries(INDIA).filter(([, list]) => list.some(([n]) => n === name)).map(([iso]) => iso);
  const moonDays = (iso, phase) => {
    const jd = jdOf(`${iso}T00:00Z`);
    return moonsBetween(jd - 20, jd + 20, phase).map((at) => toISO(dateAt(at, IST)));
  };
  const shift = (iso, n) => toISO(dateAt(jdOf(`${iso}T12:00Z`) + n, 0));

  it('has Buddha Purnima and Guru Nanak Jayanti on the day of the full moon', () => {
    const dates = [...datesOf('Buddha Purnima'), ...datesOf('Guru Nanak Jayanti')];
    expect(dates.length).toBeGreaterThanOrEqual(6);
    for (const iso of dates) expect(moonDays(iso, 'full')).toContain(iso);
  });

  it('has Holi on the day of the full moon or the day after (a rule for it must look at the tithi)', () => {
    const dates = datesOf('Holi');
    expect(dates.length).toBeGreaterThanOrEqual(4);
    for (const iso of dates) expect([iso, shift(iso, -1)].some((day) => moonDays(iso, 'full').includes(day))).toBe(true);
  });

  it('has Diwali on the day of the new moon or the day before (Amavasya at dusk)', () => {
    const dates = datesOf('Diwali/Deepavali');
    expect(dates.length).toBeGreaterThanOrEqual(4);
    for (const iso of dates) expect([iso, shift(iso, 1)].some((day) => moonDays(iso, 'new').includes(day))).toBe(true);
  });
});
