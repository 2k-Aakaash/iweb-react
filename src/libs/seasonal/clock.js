// When to look at the calendar again: just after local midnight, and whenever the tab is shown.
//
// No polling. One timer, set for a second past the next local midnight; but never for more
// than an hour, because the time zone can change under it (travel, a changed system setting)
// and a sleeping computer's timers can be late. A tab coming back into view checks at once,
// since a hidden tab's timers are throttled. It all reads the local calendar afresh each time
// (calendar.js), so a daylight-saving change or a new time zone is simply followed.

import { localDate, nextMidnight, toISO } from './calendar.js';

const HOUR = 3600000;

/**
 * Calls `onCheck(reason, today)` when the local date changes ('midnight') and whenever the
 * page becomes visible again ('visible'). Returns stop().
 */
export function watchDay({
  onCheck,
  now = () => new Date(),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (t) => clearTimeout(t),
  doc = typeof document === 'undefined' ? null : document,
  maxWait = HOUR,
} = {}) {
  let day = toISO(localDate(now()));
  let timer = 0;
  let stopped = false;

  function arm() {
    clearTimer(timer);
    if (stopped) return;
    const t = now();
    const wait = Math.max(1000, Math.min(maxWait, nextMidnight(t).getTime() - t.getTime() + 1000));
    timer = setTimer(() => {
      timer = 0;
      const today = toISO(localDate(now()));
      if (today !== day) {
        day = today;
        onCheck('midnight', today);
      }
      arm();
    }, wait);
  }

  function onVisibility() {
    if (stopped || doc.visibilityState !== 'visible') return;
    day = toISO(localDate(now()));
    onCheck('visible', day);
    arm(); // its timer may have been held back while hidden
  }

  doc?.addEventListener('visibilitychange', onVisibility);
  arm();
  return () => {
    stopped = true;
    clearTimer(timer);
    doc?.removeEventListener('visibilitychange', onVisibility);
  };
}
