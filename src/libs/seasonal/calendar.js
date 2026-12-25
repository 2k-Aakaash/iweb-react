// The Seasonal Engine's calendar: when each experience is on, from the user's own calendar.
//
// Dates here are calendar dates, { y, m, d } (m 1–12), never instants. "Is it Christmas?" is a
// question about the date on the user's own calendar, so it's answered from the local date's
// parts and compared as dates: no millisecond arithmetic, nothing in UTC, so a time zone or a
// daylight-saving change can never move a holiday by a day. (Date.UTC appears below only as a
// formula for counting days between calendar dates; no time zone is involved in that.)
//
// A schedule says when an experience is on:
//
//   { type: 'annual', start: { month, day }, end: { month, day }, main?: { month, day } }
//       every year, both days included; the range may cross the new year (20 Dec – 6 Jan).
//       29 February: in other years it's the 28th, or 1 March with leapDay: 'mar1'
//   { type: 'range', start: 'YYYY-MM-DD', end: 'YYYY-MM-DD', main?: 'YYYY-MM-DD' }
//       once
//   { type: 'movable', rule, params, before, after }
//       around a date that moves each year (Easter; the fourth Thursday of November), found by a
//       named rule (registerRule); `before` and `after` days around it. That date is its main day
//   { type: 'season', season }
//       while the user's regional calendar is in that season (regions.js)
//   { type: 'manual' }
//       never by itself: only when the user turns it on
//
// Each time a schedule comes round is an occurrence: { start, end, main, key }, full dates (key:
// the start, 'YYYY-MM-DD', naming this year's Christmas apart from next year's).
//
// A day within an occurrence is named the same way everywhere (phase keyframes, named days and
// greetings, countdowns), and resolved against the occurrence, so it's always a full date:
//   'MM-DD'           that date, in whichever of the occurrence's years it falls in ('02-29'
//                     is simply absent in a year without one: no stand-in day)
//   n                 n days from the start (0 is the first day); negative counts from the end
//                     (-1 is the last day)
//   'main', 'main+1'  the occurrence's main day (a movable date's own day, or a schedule's
//                     `main`), or days counted from it
// So a countdown from 28 December to '01-01' counts to next year's New Year's Day, and a
// festival whose date moves is named by its main day, not by a month and day.
//
// `phases` set how far an experience has come on each day of an occurrence (its level, 0–1), as
// keyframes: { at: a day, as above, level }. Days between keyframes are interpolated.

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const DAY_MS = 86400000;

export const isLeapYear = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export const daysInMonth = (y, m) => (m === 2 && isLeapYear(y) ? 29 : MONTH_DAYS[m - 1]);

const int = (v) => Number.isInteger(v);
export const isDate = (v) => Boolean(v) && int(v.y) && int(v.m) && int(v.d) && v.m >= 1 && v.m <= 12 && v.d >= 1 && v.d <= daysInMonth(v.y, v.m);

/** Days since 1 January 1970 in the (proleptic) Gregorian calendar. */
export const dayNumber = ({ y, m, d }) => Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
export function fromDayNumber(n) {
  const t = new Date(n * DAY_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}
export const addDays = (date, n) => fromDayNumber(dayNumber(date) + n);
export const compareDates = (a, b) => dayNumber(a) - dayNumber(b);
export const sameDate = (a, b) => Boolean(a && b) && a.y === b.y && a.m === b.m && a.d === b.d;

const pad = (n) => String(n).padStart(2, '0');
export const toISO = ({ y, m, d }) => `${y}-${pad(m)}-${pad(d)}`;
export function fromISO(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : '');
  if (!m) return null;
  const date = { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
  return isDate(date) ? date : null;
}

/**
 * The date on the user's calendar at `now`: in the browser's own time zone, or in `timeZone` (an
 * IANA name) when given. Read afresh each time, so a changed time zone is followed.
 */
export function localDate(now = new Date(), timeZone) {
  if (!timeZone) return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(now);
  const get = (type) => Number(parts.find((p) => p.type === type)?.value);
  return { y: get('year'), m: get('month'), d: get('day') };
}

/** The next local midnight after `now` (from the local calendar, so right across daylight saving). */
export const nextMidnight = (now = new Date()) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);

// ── Dates that move ─────────────────────────────────────────────────────────────────────────

/** Western Easter Sunday (the Gregorian computus, Meeus/Jones/Butcher). */
export function easter(y) {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { y, m: month, d: day };
}

/** The `n`th `weekday` (0 Sunday – 6 Saturday) of `month`; n = -1 is the last one. */
export function nthWeekday(y, { month, weekday, n }) {
  if (n > 0) {
    const first = new Date(Date.UTC(y, month - 1, 1)).getUTCDay();
    const d = 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
    return d <= daysInMonth(y, month) ? { y, m: month, d } : null;
  }
  const lastDay = daysInMonth(y, month);
  const last = new Date(Date.UTC(y, month - 1, lastDay)).getUTCDay();
  return { y, m: month, d: lastDay - ((last - weekday + 7) % 7) };
}

// Date rules: how a movable schedule finds its date in a given year. A rule is independent of
// any experience (Diwali's date is a calendar question; what Diwali looks like isn't), and it
// says how far it can be trusted:
//   kind      'computed'  an algorithm (Easter's computus; a new moon from astro.js)
//             'table'     published dates, one per year (tableRule)
//   accuracy  'exact'     always the date the festival is kept on
//             'approximate'  computed from astronomy or a simplified rule: it can be a day off
//                         in some years (a moon phase near midnight in the festival's own time
//                         zone, a date that depends on the moon being sighted)
//   years     [from, to]  the years it gives dates for (a table's, or an algorithm's range);
//                         outside them it gives none, rather than a guess
// Nothing here fetches anything: every date comes from code or data shipped with iWeb.
export const RULE_KINDS = ['computed', 'table'];
export const RULE_ACCURACY = ['exact', 'approximate'];
const RULE_NAME = /^[a-z][a-z0-9-]{1,40}$/;
const RULES = new Map();

function makeRule(name, { find, check = () => [], kind = 'computed', accuracy = 'exact', years = null, note = '' }) {
  const errors = [];
  if (typeof name !== 'string' || !RULE_NAME.test(name)) errors.push('its name must be lower-case letters, digits and hyphens');
  if (typeof find !== 'function') errors.push('find(year, params) must be a function');
  if (typeof check !== 'function') errors.push('check(params) must be a function');
  if (!RULE_KINDS.includes(kind)) errors.push(`kind must be one of ${RULE_KINDS.join(', ')}`);
  if (!RULE_ACCURACY.includes(accuracy)) errors.push(`accuracy must be one of ${RULE_ACCURACY.join(', ')}`);
  if (years !== null && !(Array.isArray(years) && years.length === 2 && years.every(int) && years[0] <= years[1])) errors.push('years must be [from, to]');
  if (typeof note !== 'string') errors.push('note must be text');
  if (errors.length) throw new TypeError(`Date rule “${name}”: ${errors.join('; ')}`);
  const [from, to] = years || [-Infinity, Infinity];
  return Object.freeze({
    name,
    kind,
    accuracy,
    years: years ? Object.freeze([...years]) : null,
    note,
    check,
    // Outside its years, or when it has no date for a year: none (never a guess).
    find(y, params) {
      if (y < from || y > to) return null;
      const date = find(y, params);
      return isDate(date) ? { y: date.y, m: date.m, d: date.d } : null;
    },
  });
}

RULES.set('easter', makeRule('easter', { find: (y) => easter(y), kind: 'computed', accuracy: 'exact', years: [1583, 4099], note: 'Western (Gregorian) Easter Sunday' }));
RULES.set('nth-weekday', makeRule('nth-weekday', {
  find: (y, p) => nthWeekday(y, p),
  kind: 'computed',
  accuracy: 'exact',
  note: 'The nth weekday of a month (the fourth Thursday of November), or the last one (n: -1)',
  check: (p) => {
    const errors = [];
    if (!p || !int(p.month) || p.month < 1 || p.month > 12) errors.push('params.month must be 1–12');
    if (!p || !int(p.weekday) || p.weekday < 0 || p.weekday > 6) errors.push('params.weekday must be 0–6');
    if (!p || !int(p.n) || p.n === 0 || p.n < -1 || p.n > 5) errors.push('params.n must be 1–5, or -1 for the last');
    return errors;
  },
}));

/**
 * Adds a rule for dates that move from year to year (a lunar festival, a regional holiday):
 * { find(year, params) → { y, m, d } or null, check?(params) → [what's wrong], kind?, accuracy?,
 * years?, note? } (see above). Throws if the name is taken or the rule is malformed.
 */
export function registerRule(name, def) {
  if (RULES.has(name)) throw new Error(`A date rule called “${name}” is already registered.`);
  RULES.set(name, makeRule(name, def || {}));
}
export const hasRule = (name) => RULES.has(name);

/** What a rule is: { name, kind, accuracy, years, note }, or null. */
export function ruleInfo(name) {
  const r = RULES.get(name);
  return r ? { name: r.name, kind: r.kind, accuracy: r.accuracy, years: r.years ? [...r.years] : null, note: r.note } : null;
}

/**
 * A rule from a table of published dates, one per year (['2025-10-20', '2026-11-08', …]): for
 * registerRule. It knows only the years it lists, and says so (`years`).
 */
export function tableRule(dates, { accuracy = 'exact', note = '' } = {}) {
  if (!Array.isArray(dates) || !dates.length) throw new TypeError('A table rule needs a list of dates, YYYY-MM-DD.');
  const byYear = new Map();
  for (const iso of dates) {
    const date = fromISO(iso);
    if (!date) throw new TypeError(`“${iso}” isn’t a real date, YYYY-MM-DD.`);
    if (byYear.has(date.y)) throw new TypeError(`The table lists ${date.y} twice.`);
    byYear.set(date.y, date);
  }
  const years = [...byYear.keys()].sort((a, b) => a - b);
  return { kind: 'table', accuracy, note, years: [years[0], years[years.length - 1]], find: (y) => byYear.get(y) ?? null };
}

// ── Schedules ───────────────────────────────────────────────────────────────────────────────

const md = (month, day) => month * 100 + day;

/** An annual { month, day } in year `y` (29 February outside a leap year: the 28th or 1 March). */
function annualDate(y, { month, day }, leapDay = 'feb28') {
  if (month === 2 && day === 29 && !isLeapYear(y)) return leapDay === 'mar1' ? { y, m: 3, d: 1 } : { y, m: 2, d: 28 };
  return { y, m: month, d: day };
}

/** Whether `date` falls inside the occurrence `occ` (both its days included). */
export const within = (occ, date) => Boolean(occ && date) && compareDates(occ.start, date) <= 0 && compareDates(date, occ.end) <= 0;

/**
 * The date with this month and day inside `occ` (in whichever of its years), or null. A
 * schedule's own 29 February (its start, end or main) has a stand-in in other years (`leapDay`);
 * a day reference's (`strict`) doesn't, so '02-29' names no day in those years.
 */
function monthDayIn(occ, month, day, leapDay, strict = false) {
  for (const y of new Set([occ.start.y, occ.end.y])) {
    if (strict && month === 2 && day === 29 && !isLeapYear(y)) continue;
    const date = annualDate(y, { month, day }, leapDay);
    if (within(occ, date)) return date;
  }
  return null;
}

function annualOccurrence(s, startYear) {
  const crosses = md(s.end.month, s.end.day) < md(s.start.month, s.start.day);
  const occ = {
    start: annualDate(startYear, s.start, s.leapDay),
    end: annualDate(crosses ? startYear + 1 : startYear, s.end, s.leapDay),
    main: null,
  };
  if (s.main) occ.main = monthDayIn(occ, s.main.month, s.main.day, s.leapDay);
  return occ;
}

function rangeOccurrence(s) {
  const occ = { start: fromISO(s.start), end: fromISO(s.end), main: null };
  if (!occ.start || !occ.end) return null;
  if (s.main) occ.main = fromISO(s.main);
  return occ;
}

function movableOccurrence(s, y) {
  const at = RULES.get(s.rule)?.find(y, s.params);
  if (!at) return null;
  return { start: addDays(at, -(s.before || 0)), end: addDays(at, s.after || 0), main: at };
}

const keyed = (occ) => (occ ? { start: occ.start, end: occ.end, main: occ.main ?? null, key: toISO(occ.start) } : null);

/**
 * The occurrence of `schedule` that `date` falls in: { start, end, main, key }, or null. Seasons
 * are found through `ctx.season(id, date)` (regions.js); manual schedules never occur by
 * themselves.
 */
export function occurrenceOn(schedule, date, ctx = {}) {
  switch (schedule?.type) {
    case 'annual':
      for (const y of [date.y - 1, date.y]) {
        const occ = annualOccurrence(schedule, y);
        if (within(occ, date)) return keyed(occ);
      }
      return null;
    case 'range': {
      const occ = rangeOccurrence(schedule);
      return within(occ, date) ? keyed(occ) : null;
    }
    case 'movable':
      for (const y of [date.y - 1, date.y, date.y + 1]) {
        const occ = movableOccurrence(schedule, y);
        if (within(occ, date)) return keyed(occ);
      }
      return null;
    case 'season':
      return keyed(ctx.season?.(schedule.season, date) || null);
    default:
      return null;
  }
}

/** The next occurrence of `schedule` starting after `date`, within `years` (or null). */
export function nextOccurrence(schedule, date, ctx = {}, years = 2) {
  const after = (occ) => occ && compareDates(occ.start, date) > 0;
  switch (schedule?.type) {
    case 'annual':
      for (let y = date.y; y <= date.y + years; y += 1) {
        const occ = annualOccurrence(schedule, y);
        if (after(occ)) return keyed(occ);
      }
      return null;
    case 'range': {
      const occ = rangeOccurrence(schedule);
      return after(occ) ? keyed(occ) : null;
    }
    case 'movable':
      for (let y = date.y; y <= date.y + years; y += 1) {
        const occ = movableOccurrence(schedule, y);
        if (after(occ)) return keyed(occ);
      }
      return null;
    case 'season':
      return keyed(ctx.nextSeason?.(schedule.season, date) || null);
    default:
      return null;
  }
}

/**
 * Occurrences to check a schedule's day references against (schema.js): an annual schedule's
 * starting in 2023, 2024 and 2025 (so one has a 29 February, whether or not the schedule crosses
 * the new year), a one-off's own, and a movable date's in 2024–2026 (those its rule can find).
 * A season's dates depend on the region, so its occurrences come from regions.js; a manual
 * schedule has none.
 */
export function sampleOccurrences(schedule) {
  switch (schedule?.type) {
    case 'annual':
      return [2023, 2024, 2025].map((y) => keyed(annualOccurrence(schedule, y)));
    case 'range': {
      const occ = rangeOccurrence(schedule);
      return occ ? [keyed(occ)] : [];
    }
    case 'movable':
      return [2024, 2025, 2026].map((y) => keyed(movableOccurrence(schedule, y))).filter(Boolean);
    default:
      return [];
  }
}

// ── Days within an occurrence ───────────────────────────────────────────────────────────────

const MAIN_REF = /^main(?:([+-])(\d{1,3}))?$/;
const MONTH_DAY_REF = /^(\d{2})-(\d{2})$/;

/**
 * The full date a day reference names within `occ` (see the top of this file), or null: a
 * 'MM-DD' outside the occurrence ('02-29' in a year without one), or 'main' when it has no main
 * day. A number of days, or days from the main day, may reach outside it (a keyframe before the
 * start), as phases have always allowed; validation keeps named days and countdowns inside.
 */
export function dayIn(at, occ) {
  if (!occ) return null;
  if (typeof at === 'number') {
    if (!int(at)) return null;
    return at >= 0 ? addDays(occ.start, at) : addDays(occ.end, at + 1);
  }
  if (typeof at !== 'string') return null;
  const ref = MAIN_REF.exec(at);
  if (ref) {
    if (!occ.main) return null;
    return ref[1] ? addDays(occ.main, (ref[1] === '-' ? -1 : 1) * Number(ref[2])) : occ.main;
  }
  const m = MONTH_DAY_REF.exec(at);
  return m ? monthDayIn(occ, Number(m[1]), Number(m[2]), undefined, true) : null;
}

/** Whether a day reference names the main day ('main', 'main+1'): it needs a schedule with one. */
export const usesMain = (at) => typeof at === 'string' && MAIN_REF.test(at);

/** Whether a schedule has a main day. */
export const hasMain = (schedule) => schedule?.type === 'movable' || ((schedule?.type === 'annual' || schedule?.type === 'range') && Boolean(schedule.main));

/**
 * How far an experience has come on `date` within `occ` (0–1), from its keyframes. With none, 1.
 */
export function levelOn(phases, occ, date) {
  if (!phases?.length || !occ) return 1;
  const keys = phases
    .map((p) => ({ day: dayIn(p.at, occ), level: p.level }))
    .filter((k) => k.day)
    .map((k) => ({ n: dayNumber(k.day), level: k.level }))
    .sort((a, b) => a.n - b.n);
  if (!keys.length) return 1;
  const n = dayNumber(date);
  if (n <= keys[0].n) return keys[0].level;
  for (let i = 1; i < keys.length; i += 1) {
    if (n <= keys[i].n) {
      const a = keys[i - 1];
      const b = keys[i];
      return a.level + ((b.level - a.level) * (n - a.n)) / Math.max(1, b.n - a.n);
    }
  }
  return keys[keys.length - 1].level;
}

// ── Checking schedules ──────────────────────────────────────────────────────────────────────

function checkMonthDay(v, label) {
  if (!v || typeof v !== 'object' || !int(v.month) || !int(v.day)) return [`${label} must be { month, day }`];
  if (v.month < 1 || v.month > 12) return [`${label}.month must be 1–12`];
  if (v.day < 1 || v.day > daysInMonth(2024, v.month)) return [`${label}.day doesn’t exist in month ${v.month}`];
  return [];
}

/** What's wrong with a day reference (an empty list when it's fine). */
export function checkDayRef(at, label) {
  if (typeof at === 'number' && int(at) && Math.abs(at) <= 400) return [];
  if (typeof at === 'string') {
    if (MAIN_REF.test(at)) return [];
    const m = MONTH_DAY_REF.exec(at);
    if (m && checkMonthDay({ month: Number(m[1]), day: Number(m[2]) }, label).length === 0) return [];
  }
  return [`${label} must be 'MM-DD', 'main' (or 'main+1', 'main-2'), or a whole number of days`];
}

/** What's wrong with a schedule (an empty list when it's fine). */
export function checkSchedule(s) {
  if (!s || typeof s !== 'object') return ['schedule is required'];
  switch (s.type) {
    case 'annual': {
      const errors = [...checkMonthDay(s.start, 'schedule.start'), ...checkMonthDay(s.end, 'schedule.end')];
      if (s.leapDay !== undefined && s.leapDay !== 'feb28' && s.leapDay !== 'mar1') errors.push("schedule.leapDay must be 'feb28' or 'mar1'");
      if (s.main !== undefined) {
        const bad = checkMonthDay(s.main, 'schedule.main');
        if (bad.length) errors.push(...bad);
        else if (!errors.length && !annualOccurrence(s, 2025).main) errors.push('schedule.main must fall between its start and end');
      }
      return errors;
    }
    case 'range': {
      const start = fromISO(s.start);
      const end = fromISO(s.end);
      if (!start || !end) return ['schedule.start and schedule.end must be real dates, YYYY-MM-DD'];
      if (compareDates(start, end) > 0) return ['schedule.end is before schedule.start'];
      if (s.main !== undefined && !within({ start, end }, fromISO(s.main))) return ['schedule.main must be a date between its start and end'];
      return [];
    }
    case 'movable': {
      const rule = RULES.get(s.rule);
      if (!rule) return [`schedule.rule “${s.rule}” isn’t a known date rule`];
      const errors = rule.check(s.params);
      for (const k of ['before', 'after']) {
        if (s[k] !== undefined && (!int(s[k]) || s[k] < 0 || s[k] > 180)) errors.push(`schedule.${k} must be 0–180 days`);
      }
      return errors;
    }
    case 'season':
      return typeof s.season === 'string' && s.season ? [] : ['schedule.season must name a season'];
    case 'manual':
      return [];
    default:
      return [`schedule.type “${s.type}” isn’t one of annual, range, movable, season, manual`];
  }
}

/** What's wrong with a list of phase keyframes. */
export function checkPhases(phases) {
  if (phases === undefined) return [];
  if (!Array.isArray(phases)) return ['phases must be a list'];
  const errors = [];
  phases.forEach((p, i) => {
    if (!p || typeof p !== 'object') {
      errors.push(`phases[${i}] must be { at, level }`);
      return;
    }
    errors.push(...checkDayRef(p.at, `phases[${i}].at`));
    if (typeof p.level !== 'number' || !(p.level >= 0 && p.level <= 1)) errors.push(`phases[${i}].level must be 0–1`);
  });
  return errors;
}
