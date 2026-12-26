// Words for the Seasonal Engine's state, shared by Settings → Seasons and Settings → Appearance.

import { fromISO } from '../../libs/seasonal/calendar';

/** '2026-12-15' → '15 December' (in the user's own language). */
export function dayLabel(iso, withYear = false) {
  const d = fromISO(iso);
  if (!d) return '';
  return new Date(d.y, d.m - 1, d.d).toLocaleDateString(undefined, withYear ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'long' });
}

/**
 * When an experience comes in a year (calendarWindows): 'from 1 December to 28 February', or
 * 'from 1 May to 30 September, and from 1 December to 28 February'.
 */
export function windowsText(windows = []) {
  return windows.map((w) => `from ${dayLabel(w.start)} to ${dayLabel(w.end)}`).join(', and ');
}

/** 'A'; 'A and B'; 'A, B and C'. */
function and(names) {
  if (names.length < 2) return names[0] || '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

// An experience, with the day the calendar has it until: 'Christmas, until 26 December'.
const until = (e) => (e.end ? `${e.name}, until ${dayLabel(e.end)}` : e.name);
// What comes with the experience the user picked: ', with Christmas'.
const alongside = (list) => (list.length ? `, with ${and(list.map((e) => e.name))}` : '');

// What else is on today but not shown: a second holiday, or a season under the snow the user
// switched on (it shows in the season's place).
function alsoToday(state) {
  const list = state.overlapping || [];
  const holidays = list.filter((o) => o.role !== 'base').map((o) => o.name);
  const seasons = list.filter((o) => o.role === 'base').map((o) => o.name);
  let text = '';
  if (holidays.length) text += ` Also today: ${and(holidays)} (one holiday shows at a time).`;
  if (seasons.length && state.base) text += ` ${and(seasons)} ${seasons.length > 1 ? 'are' : 'is'} on too: ${state.base.name} shows in ${seasons.length > 1 ? 'their' : 'its'} place.`;
  return text;
}

/** One line on what's on now. */
export function seasonalSummary(state) {
  if (!state) return '';
  const shown = [state.occasion, state.base].filter(Boolean);
  // In Manual or a preview, the one the user picked, and what comes with it.
  const picked = (id) => {
    const e = shown.find((x) => x.id === id);
    return e && { name: e.name, rest: shown.filter((x) => x !== e) };
  };
  if (state.mode === 'preview') {
    const e = picked(state.preview);
    return e ? `Previewing ${e.name} for this session${alongside(e.rest)}.` : 'Previewing for this session.';
  }
  if (state.choice === 'off') return 'Off: nothing seasonal is shown.';
  if (state.mode === 'manual') {
    const e = picked(state.manual);
    return e ? `Showing ${e.name}, as you chose${alongside(e.rest)}.` : 'Choose what to show.';
  }
  if (shown.length) return `On now: ${shown.map(until).join(', and ')}.${alsoToday(state)}`;
  return state.next ? `Nothing seasonal today. Next: ${state.next.name}, from ${dayLabel(state.next.start)}.` : 'Nothing seasonal today.';
}

/**
 * The region's season, for Settings: { now: 'Winter, until 28 February', next: 'Spring, from
 * 1 March' }, or null when there's none to tell.
 */
export function seasonText(state) {
  const s = state?.season;
  if (!s) return null;
  return {
    now: `${s.name}, until ${dayLabel(s.until)}`,
    next: s.next ? `${s.next.name}, from ${dayLabel(s.next.start)}` : null,
  };
}
