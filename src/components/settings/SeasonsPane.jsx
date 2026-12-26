import { useEffect } from 'react';
import SegmentedControl from '../wallpaper/SegmentedControl';
import { usePref } from '../../libs/prefs/storedPref';
import { controlsPref } from '../../libs/controlcenter/ccPrefs';
import { MODES, QUALITIES, seasonalPref, setExperience, setSeasonal } from '../../libs/seasonal/prefs';
import { listRegions } from '../../libs/seasonal/regions';
import { optionValues } from '../../libs/seasonal/schema';
import { dayLabel, seasonText, seasonalSummary, windowsText } from './seasonsText';
import { Select, Switch } from './seasonsControls';
import { SETTINGS_PARTS } from '../seasonal/settingsParts';
import {
  activeProviders,
  calendarStatus,
  calendarWindows,
  experiencesUsing,
  playSoundscape,
  seasonal,
  seasonalEffects,
  seasonalExperiences,
  setExperienceOn,
  useExperienceOn,
  useSeasonal,
  useSeasonalBudget,
} from '../../libs/seasonal';
import '../../styles/wallpaper-settings.css';
import '../../styles/settings-winter.css';

// Settings → Seasons: the Seasonal Engine's settings (libs/seasonal), each experience's own, and
// each effect's. Every control here changes what's on screen at once, or what will be when that
// experience or effect next comes.
//
//   General       what applies to every experience and effect: the region, Animations,
//                 Interactions, where seasonal things show (the Dynamic Island, Control
//                 Center), soundscape suggestions
//   experiences   a card each, from the registry: when it's on, its switch, and its own settings
//                 (its `options`, drawn from its data)
//   effects       a section each, for every registered effect provider with settings
//                 (settingsParts.js): the snow's
//   Performance   the quality every effect shares, and what the frame budget is doing

const LEVEL_NAMES = { low: 'Low', balanced: 'Balanced', high: 'High', ultra: 'Ultra' };
const SEASONS_TILE = 'winter'; // Control Center's Seasons tile (its id from 3.5, when it was Snow)

const countryName = (code) => {
  try {
    return new Intl.DisplayNames(undefined, { type: 'region' }).of(code) || code;
  } catch {
    return code;
  }
};

/** What the automatic region goes by, in words. */
function regionSource(from) {
  if (from?.kind === 'city') return `the city in your Weather widget (${from.label})`;
  if (from?.kind === 'holidays') return `your holiday country in Calendar (${countryName(from.label)})`;
  if (from?.kind === 'location') return `your Weather widget’s location (${from.label})`;
  return null;
}

/** An experience's own settings, from its data (schema.js: options). */
function Options({ config, own }) {
  if (!config.options.length) return null;
  const values = optionValues(config, own);
  return config.options.map((o) => {
    const id = `exp-${config.id}-${o.id}`;
    const set = (v) => setExperience(config.id, { [o.id]: v });
    if (o.type === 'switch') return <Switch key={o.id} id={id} label={o.label} checked={values[o.id]} onChange={set} />;
    return <Select key={o.id} id={id} label={o.label} value={values[o.id]} options={o.choices.map((c) => ({ id: c.value, label: c.label }))} onChange={set} />;
  });
}

/**
 * A card for an experience the calendar brings: a holiday on its dates (Christmas), or a season
 * in the region's (Winter).
 */
function CalendarExperience({ config, state, p }) {
  const own = p.experiences[config.id] || {};
  const enabled = own.enabled ?? config.enabled;
  const cal = calendarStatus(config.id, state, p);
  const shown = state.shown.includes(config.id);
  const key = (suffix) => `exp-${config.id}-${suffix}`;
  const md = ({ month, day }) => dayLabel(`2024-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
  const season = config.schedule.type === 'season';
  // When it comes: a holiday's own dates; a season's, this year or next, by the region's calendar
  // (both of them, where the region has the season twice a year).
  let schedule = null;
  if (config.schedule.type === 'annual') schedule = `from ${md(config.schedule.start)} to ${md(config.schedule.end)}`;
  else if (season && cal?.start) schedule = windowsText(calendarWindows(config.id, state)) || `from ${dayLabel(cal.start)} to ${dayLabel(cal.end)}`;
  const absent = season && !cal?.start; // the region's calendar has no such season
  const lower = config.name.toLowerCase();
  const overlap = state.overlapping.find((o) => o.id === config.id);

  let status;
  if (shown && state.mode === 'preview') status = 'Previewing now.';
  else if (shown) status = cal?.on ? `On now, until ${dayLabel(cal.end)}.` : 'On now.';
  else if (absent) status = `Your region (${state.region.name}) has no ${lower}, so it doesn’t come by itself. Manual can still show it.`;
  else if (!enabled) status = `Off. Turned on, it comes by itself every year${schedule ? `, ${schedule}` : ''}.`;
  else if (cal?.snoozed) status = `Turned off for this ${season ? lower : 'year'}: it comes back next time by itself.`;
  else if (state.choice === 'off') status = 'Seasonal experiences are off.';
  else if (state.choice === 'manual') status = `Manual is showing ${seasonalExperiences.get(state.manual)?.name || 'something else'}.`;
  else if (overlap?.role === 'base') status = `On today too, but ${state.base?.name || 'something else'} is showing in its place.`;
  else if (overlap) status = `On today too, but ${state.occasion?.name || 'another holiday'} is showing.`;
  else if (cal?.start) status = `Comes on ${dayLabel(cal.start, true)}.`;

  return (
    <>
      <div className="settings-group-card-title">{config.name}</div>
      <div className="settings-group-card">
        <Switch id={key('on')} label={config.name} checked={enabled} onChange={(v) => setExperience(config.id, { enabled: v })} />
        <div className="settings-row-hint">
          {config.description}
          {config.schedule.type === 'annual' ? ' Every year, by your own calendar date.' : ''}
          {season ? ' Every year, by your region’s calendar.' : ''}
        </div>
        {status && (
          <div className="settings-row seasons-status-row">
            <span className="settings-row-hint seasons-status" role="status">{status}</span>
            {cal?.snoozed && enabled && <button type="button" className="settings-btn" onClick={() => seasonal.restore()}>Turn Back On</button>}
          </div>
        )}
        <Options config={config} own={own} />
        {config.soundscape && (
          <div className="settings-row">
            <span className="settings-label">{config.soundscape.title || 'Soundscape'}</span>
            <button type="button" className="settings-btn" onClick={() => playSoundscape(config.soundscape.scene)}>Play</button>
          </div>
        )}
      </div>
    </>
  );
}

/** A card for an experience switched on by hand (Winter Wonderland). */
function ManualExperience({ config, p, showInCc }) {
  const checked = useExperienceOn(config.id);
  const turn = (v) => {
    setExperienceOn(config.id, v);
    if (v) showInCc(true); // as in 3.5: switching it on puts its tile in Control Center
  };
  return (
    <>
      <div className="settings-group-card-title">{config.name}</div>
      <div className="settings-group-card">
        <Switch id={`exp-${config.id}-on`} label={config.name} checked={checked} onChange={turn} />
        <div className="settings-row-hint">{config.description} While it’s on, it shows in place of the season’s own, and a holiday still brings its own touches on top.</div>
        <Options config={config} own={p.experiences[config.id] || {}} />
      </div>
    </>
  );
}

/** What the shared frame budget is doing: each running effect's level, and the last change. */
function BudgetStatus() {
  const { seats, changes } = useSeasonalBudget();
  if (!seats.length) return null;
  const name = (owner) => seasonalEffects.get(owner)?.name || owner;
  const last = [...changes].reverse().find((c) => c.reason !== 'chosen');
  return (
    <div className="settings-row-hint winter-settings-status" role="status">
      {seats.map((s) => (
        <span key={s.owner}>
          {name(s.owner)}: {LEVEL_NAMES[s.level]}{s.auto ? ` (Automatic, up to ${LEVEL_NAMES[s.ceiling]})` : ''}
        </span>
      ))}
      {last && <span>Last change: {name(last.owner)}, {LEVEL_NAMES[last.from]} to {LEVEL_NAMES[last.to]} ({last.reason})</span>}
    </div>
  );
}

export default function SeasonsPane() {
  const state = useSeasonal();
  // A fresh look as the pane opens: the region may have something new to go by (the Weather
  // widget found its place after the page loaded).
  useEffect(() => {
    seasonal.evaluate('settings');
  }, []);
  const p = usePref(seasonalPref);
  const shownCc = usePref(controlsPref);
  const inCc = shownCc.includes(SEASONS_TILE);
  const showInCc = (on) => controlsPref.set((cur) => (on ? (cur.includes(SEASONS_TILE) ? cur : [...cur, SEASONS_TILE]) : cur.filter((x) => x !== SEASONS_TILE)));
  const experiences = seasonalExperiences.list();

  if (!state) return null;
  const region = state.region;
  const detected = region.detected;
  const source = regionSource(detected?.from);
  const regions = listRegions();
  const previewing = state.mode === 'preview';
  const season = seasonText(state);
  const active = activeProviders(state);
  const effectParts = seasonalEffects.list().filter((provider) => SETTINGS_PARTS[provider.id]);

  let regionHint;
  if (p.region === 'auto') regionHint = source ? `Automatic goes by ${source}.` : 'Automatic has nothing to go by yet (choose a holiday country in Calendar, or a city in the Weather widget), so it uses the Northern Hemisphere’s seasons.';
  else regionHint = `Automatic would use ${detected.name}${source ? `, by ${source}` : ''}.`;

  return (
    <div className="winter-pane seasons-pane">
      <div className="settings-group-card">
        <div className="settings-row">
          <span className="settings-label" id="seasons-mode-label">Seasonal experiences</span>
          <SegmentedControl
            label="Seasonal experiences"
            size="sm"
            value={p.mode}
            options={MODES.map((m) => ({ value: m.id, label: m.label }))}
            onChange={(v) => setSeasonal({ mode: v })}
          />
        </div>
        <div className="settings-row-hint" role="status">{seasonalSummary(state)}</div>
        {p.mode === 'manual' && (
          <Select
            id="seasons-manual"
            label="Show"
            value={experiences.some((e) => e.id === p.manual) ? p.manual : experiences[0]?.id}
            options={experiences.map((e) => ({ id: e.id, label: e.name }))}
            onChange={(v) => setSeasonal({ manual: v })}
          />
        )}
        <div className="settings-row-hint">
          {p.mode === 'auto' && 'Automatic follows the calendar: the seasons by your region’s, holidays on their own days, each coming and going by itself, every year.'}
          {p.mode === 'manual' && 'Manual shows what you choose, whatever the date, until you change it. Holidays still come on their own days; a holiday you choose comes with its season where you are.'}
          {p.mode === 'off' && 'Nothing seasonal is shown, and nothing for it runs.'}
        </div>
        <div className="settings-row">
          <span className="settings-label">Preview</span>
          <div className="winter-settings-actions">
            {previewing ? (
              <button type="button" className="settings-btn" onClick={() => seasonal.endPreview()}>End Preview</button>
            ) : (
              experiences.filter((e) => e.schedule.type !== 'manual').map((e) => (
                <button key={e.id} type="button" className="settings-btn" onClick={() => seasonal.preview(e.id)}>Preview {e.name}</button>
              ))
            )}
          </div>
        </div>
        <div className="settings-row-hint">A preview shows an experience now, whatever the date, until you end it or reload iWeb. Your settings don’t change.</div>
      </div>

      <div className="settings-group-card-title">General</div>
      <div className="settings-group-card">
        <Select
          id="seasons-region"
          label="Region"
          value={p.region}
          options={[
            { id: 'auto', label: `Automatic (${detected?.name || region.name})` },
            ...regions.map((r) => ({ id: r.id, label: r.name })),
          ]}
          onChange={(v) => setSeasonal({ region: v })}
        />
        {season && (
          <div className="settings-row">
            <span className="settings-label">Season</span>
            <span className="settings-value">{season.now}</span>
          </div>
        )}
        <div className="settings-row-hint">
          {season?.next ? `Then ${season.next}. ` : ''}
          {regionHint}
          {' '}The region sets the seasons; holidays keep their own dates. iWeb never asks for your location for this.
        </div>
        <Switch id="seasons-animations" label="Animations" checked={p.animations} onChange={(v) => setSeasonal({ animations: v })} />
        <Switch id="seasons-interactions" label="Interactions" checked={p.interactions} onChange={(v) => setSeasonal({ interactions: v })} />
        <div className="settings-row-hint">
          {p.animations ? 'Seasonal effects move.' : 'Every seasonal effect holds still.'}
          {' '}{p.interactions ? 'Effects that can be played with respond to the pointer.' : 'Seasonal effects can’t be touched.'}
          {' '}With Reduce Motion on in your system, everything holds still either way.
        </div>
        <Switch id="seasons-island" label="Show in the Dynamic Island" checked={p.island} onChange={(v) => setSeasonal({ island: v })} />
        <Switch id="seasons-cc" label="Show in Control Center" checked={inCc} onChange={showInCc} />
        <div className="settings-row-hint">The island shows what’s on while no music plays; Control Center gets a Seasons tile.</div>
        <Switch id="seasons-soundscapes" label="Suggest soundscapes" checked={p.soundscapes} onChange={(v) => setSeasonal({ soundscapes: v })} />
        <div className="settings-row-hint">When an experience with a soundscape arrives, a notification offers it once. Nothing ever plays by itself.</div>
      </div>

      {experiences.map((config) => (config.schedule.type === 'manual'
        ? <ManualExperience key={config.id} config={config} p={p} showInCc={showInCc} />
        : <CalendarExperience key={config.id} config={config} state={state} p={p} />))}

      {effectParts.map((provider) => {
        const Part = SETTINGS_PARTS[provider.id];
        return <Part key={provider.id} active={active.includes(provider.id)} usedBy={experiencesUsing(provider.id)} interactions={p.interactions} />;
      })}

      <div className="settings-group-card-title">Performance</div>
      <div className="settings-group-card">
        <Select id="seasons-quality" label="Quality" value={p.quality} options={QUALITIES} onChange={(v) => setSeasonal({ quality: v })} />
        <div className="settings-row-hint">
          For every seasonal effect. Automatic starts from your screen and steps an effect down when its frames run
          long, the costliest first when several run, and back up when there’s room. Nothing runs while the tab is
          hidden, and with seasonal experiences off, nothing for them is even loaded.
        </div>
        <BudgetStatus />
      </div>
    </div>
  );
}

/** Settings → Appearance: a row for Seasonal Experiences, opening Seasons. */
export function SeasonalAppearanceRow({ onOpen }) {
  const state = useSeasonal();
  return (
    <>
      <div className="settings-group-card-title">Seasonal Experiences</div>
      <div className="settings-group-card">
        <div className="settings-row">
          <span className="settings-label">Seasonal experiences</span>
          <button type="button" className="settings-btn" onClick={onOpen}>Seasons…</button>
        </div>
        <div className="settings-row-hint">{seasonalSummary(state)}</div>
      </div>
    </>
  );
}
