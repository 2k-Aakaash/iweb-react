import { describe, expect, it } from 'vitest';
import { dayKey, firstDayOfWeek, monthDays, monthGrid, shiftMonth } from '../month.js';
import { mergeHolidays, parseIcs, sourcesFor } from '../holidays.js';

const d = (y, m, day) => new Date(y, m - 1, day, 12);

describe('month', () => {
  it('lays out a Gregorian month from its first weekday', () => {
    const g = monthGrid(d(2026, 12, 5), { calendar: 'gregory', weekStart: 'sun', locale: 'en' });
    expect(g.title).toBe('December 2026');
    expect(g.days).toHaveLength(31);
    expect(g.cells.findIndex(Boolean)).toBe(2); // 1 December 2026 is a Tuesday
    expect(g.weekdays.join('')).toBe('SMTWTFS');
  });

  it('starts the week where asked', () => {
    const g = monthGrid(d(2026, 12, 5), { calendar: 'gregory', weekStart: 'mon', locale: 'en' });
    expect(g.weekdays.join('')).toBe('MTWTFSS');
    expect(g.cells.findIndex(Boolean)).toBe(1);
    expect(firstDayOfWeek('sat', 'en')).toBe(6);
  });

  it('finds months in other calendars', () => {
    // 5 Dec 2026 is 25 Kislev 5787 (Hebrew) and in Jumada II 1448 (Islamic).
    const hebrew = monthDays(d(2026, 12, 5), 'hebrew', 'en');
    expect([29, 30]).toContain(hebrew.length);
    expect(monthGrid(d(2026, 12, 5), { calendar: 'hebrew', locale: 'en' }).title).toMatch(/Kislev 5787/);
    const islamic = monthDays(d(2026, 12, 5), 'islamic-umalqura', 'en');
    expect([29, 30]).toContain(islamic.length);
    // Ethiopian Pagume: the 13th month of 5 or 6 days.
    const pagume = monthDays(d(2026, 9, 7), 'ethiopic', 'en');
    expect(pagume.length).toBeLessThanOrEqual(6);
  });

  it('moves a month back and forward in any calendar', () => {
    for (const calendar of ['gregory', 'hebrew', 'chinese', 'persian']) {
      const here = monthDays(d(2026, 12, 5), calendar, 'en');
      const next = monthDays(shiftMonth(d(2026, 12, 5), calendar, 1, 'en'), calendar, 'en');
      const prev = monthDays(shiftMonth(d(2026, 12, 5), calendar, -1, 'en'), calendar, 'en');
      expect(dayKey(next[0])).toBe(dayKey(new Date(here.at(-1).getTime() + 864e5)));
      expect(dayKey(prev.at(-1))).toBe(dayKey(new Date(here[0].getTime() - 864e5)));
    }
  });

  it('shows an alternate calendar under each day', () => {
    const g = monthGrid(d(2026, 12, 5), { calendar: 'gregory', altCalendar: 'hebrew', locale: 'en' });
    const fifth = g.cells.find((c) => c?.key === '2026-12-05');
    expect(fifth.label).toBe('5');
    expect(fifth.alt).toBe('25');
  });
});

describe('holidays', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'DTSTART;VALUE=DATE:20261108',
    'SUMMARY:Diwali/Deepavali',
    'DESCRIPTION:Public holiday',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'DTSTART;VALUE=DATE:20261108',
    'SUMMARY:Naraka Chaturdasi',
    'DESCRIPTION:Observance\\nTo hide observances\\, go to Google Calendar',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'DTSTART;VALUE=DATE:20261225',
    'SUMMARY:Christmas\\, the',
    '  day',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  it('reads an iCalendar file, public holidays and observances', () => {
    expect(parseIcs(ics)).toEqual([
      { key: '2026-11-08', name: 'Diwali/Deepavali', kind: 'public' },
      { key: '2026-11-08', name: 'Naraka Chaturdasi', kind: 'observance' },
      { key: '2026-12-25', name: 'Christmas, the day', kind: 'public' },
    ]);
  });

  it('merges sources without repeats, public holidays first', () => {
    const [country, christian] = sourcesFor({ region: 'IN', religions: ['christian'] });
    expect(country.feed).toBe('indian');
    const map = mergeHolidays([
      { source: country, list: parseIcs(ics) },
      { source: christian, list: [{ key: '2026-12-25', name: 'Christmas, the day', kind: 'public' }, { key: '2026-12-24', name: 'Christmas Eve', kind: 'public' }] },
    ]);
    expect(map.get('2026-11-08').map((h) => h.name)).toEqual(['Diwali/Deepavali', 'Naraka Chaturdasi']);
    expect(map.get('2026-12-25')).toHaveLength(1);
    // A religion's own holidays aren't days off by themselves.
    expect(map.get('2026-12-24')[0].kind).toBe('observance');
  });

  it('can leave the country’s observances out', () => {
    const [country] = sourcesFor({ region: 'IN', religions: [] });
    const map = mergeHolidays([{ source: country, list: parseIcs(ics) }], { observances: false });
    expect(map.get('2026-11-08').map((h) => h.name)).toEqual(['Diwali/Deepavali']);
  });
});
