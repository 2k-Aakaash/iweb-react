// Calendar settings (Settings → General → Calendar), saved in iWebDB and backed up:
//   calendar      the calendar system the Notification Center calendar shows (Intl ids)
//   altCalendar   a second calendar's dates, small under each day (as in macOS), or 'none'
//   weekStart     'auto' (the region's), 'sun', 'mon' or 'sat'
//   holidayRegion a country code (holidays.js), 'auto' (the browser's region) or 'none'
//   observances   also show observances (festivals that aren't days off)
//   religions     extra holiday calendars: 'islamic', 'jewish', 'christian', 'hindu'
import { createStoredPref, toBoolean } from '../prefs/storedPref.js';

export const CALENDARS = [
  { id: 'gregory', label: 'Gregorian' },
  { id: 'islamic-umalqura', label: 'Islamic (Umm al-Qura)' },
  { id: 'islamic-civil', label: 'Islamic (Civil)' },
  { id: 'hebrew', label: 'Hebrew' },
  { id: 'chinese', label: 'Chinese' },
  { id: 'dangi', label: 'Korean (Dangi)' },
  { id: 'persian', label: 'Persian' },
  { id: 'indian', label: 'Indian National (Saka)' },
  { id: 'buddhist', label: 'Buddhist' },
  { id: 'japanese', label: 'Japanese' },
  { id: 'roc', label: 'Minguo (Taiwan)' },
  { id: 'ethiopic', label: 'Ethiopian' },
  { id: 'coptic', label: 'Coptic' },
];
const CALENDAR_IDS = new Set(CALENDARS.map((c) => c.id));

export const WEEK_STARTS = [
  { id: 'auto', label: 'Automatic' },
  { id: 'sun', label: 'Sunday' },
  { id: 'mon', label: 'Monday' },
  { id: 'sat', label: 'Saturday' },
];

export const RELIGIONS = [
  { id: 'islamic', label: 'Islamic' },
  { id: 'jewish', label: 'Jewish' },
  { id: 'christian', label: 'Christian' },
  { id: 'hindu', label: 'Hindu' },
];

const oneOf = (ids) => (v) => (ids.has(v) ? v : null);

export const calendarPref = createStoredPref({ key: 'calendar_system', mirrorKey: 'iweb:calendar', fallback: 'gregory', normalize: oneOf(CALENDAR_IDS) });
export const altCalendarPref = createStoredPref({ key: 'calendar_alt', mirrorKey: 'iweb:calendarAlt', fallback: 'none', normalize: oneOf(new Set(['none', ...CALENDAR_IDS])) });
export const weekStartPref = createStoredPref({ key: 'calendar_week_start', mirrorKey: 'iweb:weekStart', fallback: 'auto', normalize: oneOf(new Set(WEEK_STARTS.map((w) => w.id))) });
export const holidayRegionPref = createStoredPref({
  key: 'calendar_holiday_region',
  mirrorKey: 'iweb:holidayRegion',
  fallback: 'auto',
  normalize: (v) => (v === 'auto' || v === 'none' || /^[A-Z]{2}$/.test(v) ? v : null),
});
export const observancesPref = createStoredPref({ key: 'calendar_observances', mirrorKey: 'iweb:observances', fallback: true, normalize: toBoolean });
export const religionsPref = createStoredPref({
  key: 'calendar_religions',
  mirrorKey: 'iweb:religions',
  fallback: [],
  normalize: (v) => (Array.isArray(v) ? v.filter((r) => RELIGIONS.some((x) => x.id === r)) : null),
});
