import { useMemo, useState } from 'react';
import GlassSurface from '../glass/GlassSurface';
import { usePref } from '../../libs/prefs/storedPref';
import { altCalendarPref, calendarPref, weekStartPref } from '../../libs/calendar/calendarPrefs';
import { dayKey, dayLabel, monthGrid, monthTitle, sameDay, shiftMonth } from '../../libs/calendar/month';
import { useHolidays } from '../../libs/calendar/holidays';

// Notification Center's calendar, as in macOS: today on the left, the month on the right, in
// the calendar chosen in Settings → General → Calendar (and an alternate calendar's dates,
// small, under each day). Days with holidays have a dot. Hovering the widget expands it, as
// macOS's does, to list the month's holidays; pointing at a day shows that day's.

const longDate = (d, calendar) => new Intl.DateTimeFormat(undefined, { calendar, weekday: 'short', day: 'numeric', month: 'short' }).format(d);

export default function CalendarWidget({ now }) {
  const calendar = usePref(calendarPref);
  const altCalendar = usePref(altCalendarPref);
  const weekStart = usePref(weekStartPref);
  const holidays = useHolidays();
  const today = new Date(now);
  const [shown, setShown] = useState(null); // a day in the month shown; null: this month
  const [pointed, setPointed] = useState(null); // the day under the pointer
  const anchor = shown || today;
  const grid = useMemo(() => monthGrid(anchor, { calendar, altCalendar, weekStart }), [anchor, calendar, altCalendar, weekStart]);
  const isThisMonth = grid.days.some((d) => sameDay(d, today));
  const gregorianToo = calendar !== 'gregory';

  // The list under the calendar: the pointed day's holidays, else the month's.
  const monthHolidays = grid.days.flatMap((d) => (holidays.get(dayKey(d)) || []).map((h) => ({ ...h, date: d })));
  const pointedHolidays = pointed ? (holidays.get(dayKey(pointed)) || []).map((h) => ({ ...h, date: pointed })) : null;
  const list = pointedHolidays ?? monthHolidays;

  const go = (delta) => {
    setPointed(null);
    setShown(shiftMonth(anchor, calendar, delta));
  };

  return (
    <section className="nc-widget nc-calendar glass-host" aria-label="Calendar" onMouseLeave={() => setPointed(null)}>
      <GlassSurface preset="tile" />
      <div className="nc-cal-top">
        <div className="nc-cal-today">
          <span className="nc-cal-weekday">{today.toLocaleDateString(undefined, { weekday: 'long' })}</span>
          <span className="nc-cal-day">{dayLabel(today, calendar)}</span>
          <span className="nc-cal-month">{monthTitle(today, calendar)}</span>
          {gregorianToo && <span className="nc-cal-gregorian">{today.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
        </div>
        <div className="nc-cal-month-view">
          <div className="nc-cal-nav">
            <button
              type="button"
              className={`nc-cal-title${isThisMonth ? '' : ' is-away'}`}
              onClick={() => setShown(null)}
              title={isThisMonth ? undefined : 'Back to this month'}
            >
              {grid.title}
            </button>
            <button type="button" className="nc-cal-arrow" aria-label="Previous month" onClick={() => go(-1)}>‹</button>
            <button type="button" className="nc-cal-arrow" aria-label="Next month" onClick={() => go(1)}>›</button>
          </div>
          <div className="nc-cal-grid" role="grid" aria-label={grid.title}>
            {grid.weekdays.map((w, i) => <span key={`w${i}`} className="nc-cal-wd">{w}</span>)}
            {grid.cells.map((cell, i) => {
              if (!cell) return <span key={i} className="nc-cal-cell is-empty" />;
              const dayHolidays = holidays.get(cell.key);
              const kind = dayHolidays?.some((h) => h.kind === 'public') ? 'public' : dayHolidays ? 'observance' : null;
              const isToday = sameDay(cell.date, today);
              return (
                <span
                  key={cell.key}
                  role="gridcell"
                  tabIndex={dayHolidays ? 0 : -1}
                  className={`nc-cal-cell${isToday ? ' is-today' : ''}${kind ? ` has-${kind}` : ''}${sameDay(cell.date, pointed) ? ' is-pointed' : ''}`}
                  aria-label={`${longDate(cell.date, calendar)}${dayHolidays ? `: ${dayHolidays.map((h) => h.name).join(', ')}` : ''}`}
                  onMouseEnter={() => setPointed(cell.date)}
                  onFocus={() => setPointed(cell.date)}
                >
                  <span className="nc-cal-num">{cell.label}</span>
                  {cell.alt && <span className="nc-cal-alt">{cell.alt}</span>}
                  {kind && <span className="nc-cal-dot" aria-hidden="true" />}
                </span>
              );
            })}
          </div>
        </div>
      </div>

      {/* Revealed while the widget is hovered (or a day is focused): the holidays. */}
      <div className="nc-cal-more">
        <div className="nc-cal-more-inner">
          <div className="nc-cal-more-title">
            {pointed ? longDate(pointed, calendar) : `Holidays in ${grid.title}`}
          </div>
          {list.length ? (
            <ul className="nc-cal-holidays">
              {list.map((h, i) => (
                <li key={`${dayKey(h.date)}-${i}`} className={`nc-cal-holiday is-${h.kind}`}>
                  <span className="nc-cal-holiday-dot" aria-hidden="true" />
                  <span className="nc-cal-holiday-name">{h.name}</span>
                  {!pointed && <span className="nc-cal-holiday-date">{longDate(h.date, calendar)}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="nc-cal-none">{pointed ? 'No holidays.' : holidays.size ? 'No holidays this month.' : 'Choose holidays in Settings → General → Calendar.'}</p>
          )}
        </div>
      </div>
    </section>
  );
}
