import { usePref } from '../../libs/prefs/storedPref';
import {
  CALENDARS,
  RELIGIONS,
  WEEK_STARTS,
  altCalendarPref,
  calendarPref,
  holidayRegionPref,
  observancesPref,
  religionsPref,
  weekStartPref,
} from '../../libs/calendar/calendarPrefs';
import { REGIONS, browserRegion } from '../../libs/calendar/holidays';
import { monthTitle } from '../../libs/calendar/month';

// Settings → General → Calendar: the calendar system Notification Center's calendar shows, an
// alternate calendar under each date, the first day of the week, and which holidays it marks.

const regionName = (code) => REGIONS.find((r) => r.code === code)?.name
  || (() => {
    try {
      return new Intl.DisplayNames(undefined, { type: 'region' }).of(code);
    } catch {
      return code;
    }
  })();

export default function CalendarSettings() {
  const calendar = usePref(calendarPref);
  const altCalendar = usePref(altCalendarPref);
  const weekStart = usePref(weekStartPref);
  const region = usePref(holidayRegionPref);
  const observances = usePref(observancesPref);
  const religions = usePref(religionsPref);
  const detected = browserRegion();
  const toggleReligion = (id, on) => religionsPref.set(on ? [...new Set([...religions, id])] : religions.filter((r) => r !== id));
  const now = new Date();

  return (
    <>
      <div className="settings-group-card-title" style={{ marginTop: 18 }}>Calendar</div>
      <div className="settings-group-card">
        <div className="settings-row">
          <label className="settings-label" htmlFor="cal-system">Calendar</label>
          <select id="cal-system" className="settings-select" value={calendar} onChange={(e) => calendarPref.set(e.target.value)}>
            {CALENDARS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
        <div className="settings-row">
          <label className="settings-label" htmlFor="cal-alt">Alternate calendar</label>
          <select id="cal-alt" className="settings-select" value={altCalendar} onChange={(e) => altCalendarPref.set(e.target.value)}>
            <option value="none">None</option>
            {CALENDARS.filter((c) => c.id !== calendar).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
        <div className="settings-row">
          <label className="settings-label" htmlFor="cal-week">First day of week</label>
          <select id="cal-week" className="settings-select" value={weekStart} onChange={(e) => weekStartPref.set(e.target.value)}>
            {WEEK_STARTS.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
          </select>
        </div>
        <div className="settings-row-hint">
          This month in the {CALENDARS.find((c) => c.id === calendar)?.label} calendar: {monthTitle(now, calendar)}.
          {altCalendar !== 'none' && altCalendar !== calendar && ' The alternate calendar’s dates show in small type under each day.'}
        </div>
      </div>

      <div className="settings-group-card-title">Holidays</div>
      <div className="settings-group-card">
        <div className="settings-row">
          <label className="settings-label" htmlFor="cal-region">Holidays of</label>
          <select id="cal-region" className="settings-select" value={region} onChange={(e) => holidayRegionPref.set(e.target.value)}>
            <option value="auto">Automatic{detected ? ` (${regionName(detected)})` : ''}</option>
            <option value="none">None</option>
            {REGIONS.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
          </select>
        </div>
        <div className="settings-row">
          <label className="settings-label" htmlFor="cal-observances">Festivals and observances</label>
          <input id="cal-observances" type="checkbox" className="settings-switch" checked={observances} onChange={(e) => observancesPref.set(e.target.checked)} />
        </div>
        {RELIGIONS.map((r) => (
          <div className="settings-row" key={r.id}>
            <label className="settings-label" htmlFor={`cal-rel-${r.id}`}>{r.label} holidays</label>
            <input id={`cal-rel-${r.id}`} type="checkbox" className="settings-switch" checked={religions.includes(r.id)} onChange={(e) => toggleReligion(r.id, e.target.checked)} />
          </div>
        ))}
        <div className="settings-row-hint">
          Holidays show as dots in Notification Center&rsquo;s calendar; hover the calendar to see them. Red marks public holidays. They come from public holiday calendars and are updated weekly.
        </div>
      </div>
    </>
  );
}
