// A month in any calendar system the browser knows (Intl): Gregorian, Islamic, Hebrew,
// Chinese, Persian… No calendar arithmetic of our own: the days around a date are formatted
// in the calendar, and the ones sharing its month and year make up the month. Months in
// every supported calendar are under 40 days, so ±40 days around a date always covers its
// month. Dates are local noon, so daylight-saving changes never skip or repeat a day.

const DAY = 24 * 60 * 60 * 1000;
const formatters = new Map();

function fmt(calendar, options, locale) {
  const key = `${locale}|${calendar}|${JSON.stringify(options)}`;
  if (!formatters.has(key)) formatters.set(key, new Intl.DateTimeFormat(locale, { calendar, ...options }));
  return formatters.get(key);
}

/** Local noon of a date (the day it falls on). */
export const noon = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);

/** 'YYYY-MM-DD' for a date's (Gregorian, local) day: the key holidays use. */
export const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Which month of `calendar` a date is in, as a comparable string. */
function monthKey(d, calendar, locale) {
  const parts = fmt(calendar, { year: 'numeric', month: 'numeric', era: 'short' }, locale).formatToParts(d);
  return parts.filter((p) => p.type !== 'literal').map((p) => p.value).join('|');
}

/** The day of the month in `calendar`, as the calendar writes it ("5", "٥"…). */
export const dayLabel = (d, calendar, locale) => fmt(calendar, { day: 'numeric' }, locale).format(d);

/** "Kislev 5787", "December 2026"… */
export const monthTitle = (d, calendar, locale) => fmt(calendar, { month: 'long', year: 'numeric' }, locale).format(d);

/** The days (local noon) of the month `d` is in, in `calendar`. */
export function monthDays(d, calendar, locale) {
  const at = noon(d);
  const key = monthKey(at, calendar, locale);
  const days = [];
  for (let i = -40; i <= 40; i++) {
    const day = addDays(at, i);
    if (monthKey(day, calendar, locale) === key) days.push(day);
  }
  return days;
}

/** A day in the month before / after the one `d` is in. */
export function shiftMonth(d, calendar, delta, locale) {
  const days = monthDays(d, calendar, locale);
  return delta < 0 ? addDays(days[0], -1) : addDays(days[days.length - 1], 1);
}

/** The first day of the week: 0 Sunday … 6 Saturday. */
export function firstDayOfWeek(setting, locale) {
  if (setting === 'sun') return 0;
  if (setting === 'mon') return 1;
  if (setting === 'sat') return 6;
  try {
    const l = new Intl.Locale(locale);
    const info = l.getWeekInfo?.() || l.weekInfo;
    if (info?.firstDay) return info.firstDay % 7; // Intl: 1 Monday … 7 Sunday
  } catch {
    // An old browser: Sunday, as before.
  }
  return 0;
}

/** Narrow weekday names, starting on `first` (0 Sunday). */
export function weekdayLabels(first, locale) {
  const f = new Intl.DateTimeFormat(locale, { weekday: 'narrow' });
  return Array.from({ length: 7 }, (_, i) => f.format(new Date(2024, 0, 7 + ((first + i) % 7), 12)));
}

/**
 * The month `d` is in, laid out in weeks: { title, days, cells } where cells are null
 * (before the first day) or { date, key, label, alt }.
 */
export function monthGrid(d, { calendar = 'gregory', altCalendar = 'none', weekStart = 'auto', locale = undefined } = {}) {
  const days = monthDays(d, calendar, locale);
  const first = firstDayOfWeek(weekStart, locale);
  const lead = (days[0].getDay() - first + 7) % 7;
  const cells = [
    ...Array(lead).fill(null),
    ...days.map((date) => ({
      date,
      key: dayKey(date),
      label: dayLabel(date, calendar, locale),
      alt: altCalendar !== 'none' && altCalendar !== calendar ? dayLabel(date, altCalendar, locale) : null,
    })),
  ];
  return { title: monthTitle(days[0], calendar, locale), days, cells, weekdays: weekdayLabels(first, locale) };
}

export const sameDay = (a, b) => a && b && dayKey(a) === dayKey(b);
export { DAY };
