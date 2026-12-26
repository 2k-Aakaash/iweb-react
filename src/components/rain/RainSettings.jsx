import { usePref } from '../../libs/prefs/storedPref';
import { RAIN_INTENSITIES, rainPref, setRain } from '../../libs/rain/prefs';
import { rendererText, useRainStatus } from '../../libs/rain/status';
import { Select, Slider, Switch } from '../settings/seasonsControls';
import { listNames } from '../seasonal/island';

// The rain's settings in Settings → Seasons (registered in components/seasonal/settingsParts.js).
// `active`: something that's on now uses the rain; `usedBy`: the experiences that bring it. The
// controls are always here, to set before it rains; what the rain does is only described while
// something on has it.

const PROFILE_NAMES = { low: 'Low', balanced: 'Balanced', high: 'High', ultra: 'Ultra' };

export default function RainSettings({ active, usedBy = [] }) {
  const r = usePref(rainPref);
  const status = useRainStatus();
  const set = (patch) => setRain(patch);
  const names = listNames(usedBy.map((e) => e.name));
  const idle = usedBy.length
    ? `Nothing that’s on now has rain. These are for ${names}, and take effect the next time ${usedBy.length > 1 ? 'one of them' : 'it'} is on.`
    : 'Nothing that’s on now has rain.';

  return (
    <>
      <div className="settings-group-card-title">Rain</div>
      <div className="settings-group-card">
        <div className="settings-row-hint">
          {active
            ? `${usedBy.length ? `For ${names}. ` : ''}Rain falls over your wallpaper under a soft, overcast sky, nearer drops longer and brighter than the far ones. The wind slants it and shifts now and then, and every so often a heavier spell passes. A few drops gather on the glass at the edges of the screen, and now and then one runs down. The clock, search and widgets stay clear above it.`
            : idle}
        </div>
        {active && status.running && (
          <div className="settings-row-hint winter-settings-status">
            <span>{rendererText(status)}</span>
            <span>Quality now: {PROFILE_NAMES[status.quality] || '—'}</span>
            {status.still && <span>The rain holds still (Reduce Motion, or Animations off)</span>}
          </div>
        )}
        <Select id="rain-intensity" label="Rainfall" value={r.intensity} options={RAIN_INTENSITIES} onChange={(v) => set({ intensity: v })} />
        <Slider id="rain-wind" label="Wind" value={r.wind} onChange={(v) => set({ wind: v })} lo="Still" hi="Gusty" />
        <Switch id="rain-overcast" label="Overcast sky" checked={r.overcast} onChange={(v) => set({ overcast: v })} />
        <Switch id="rain-drops" label="Drops on the glass" checked={r.drops} onChange={(v) => set({ drops: v })} />
        <Switch id="rain-lightning" label="Distant lightning" checked={r.lightning} onChange={(v) => set({ lightning: v })} />
        <div className="settings-row-hint">
          Now and then, a faint glow in the clouds, never more than twice in a second and at least half a minute apart. It never comes while the rain holds still.
        </div>
        <Switch id="rain-pause" label="Pause rain" checked={r.paused} onChange={(v) => set({ paused: v })} />
      </div>
    </>
  );
}
