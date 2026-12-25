import { usePref } from '../../libs/prefs/storedPref';
import { INTENSITIES, TERRAINS, clearSnow, removeSnowman, resetWinter, setWinter, winterPref } from '../../libs/winter/prefs';
import { useWinterStatus } from '../../libs/winter/status';
import { showConfirm } from '../../libs/dialogs/dialogs';
import { Select, Slider, Switch } from '../settings/seasonsControls';
import { listNames } from '../seasonal/island';

// The snow's settings in Settings → Seasons (registered in components/seasonal/settingsParts.js):
// how it falls, where it settles, playing in it, and the snow scene that's kept between visits.
// `active`: something that's on now uses the snow; `usedBy`: the experiences that bring it;
// `interactions`: the Seasons setting that lets effects be played with. The controls are always
// here, to set before it snows; what the snow does is only described while something on has it.

const PROFILE_NAMES = { low: 'Low', balanced: 'Balanced', high: 'High', ultra: 'Ultra' };

export default function SnowSettings({ active, usedBy = [], interactions = true }) {
  const w = usePref(winterPref);
  const status = useWinterStatus();
  const set = (patch) => setWinter(patch);
  const confirmThen = async (title, message, run, confirmLabel) => {
    if (await showConfirm({ title, message, confirmLabel, destructive: true })) run();
  };
  const names = listNames(usedBy.map((e) => e.name));
  const idle = usedBy.length
    ? `Nothing that’s on now has snow. These are for ${names}, and take effect the next time ${usedBy.length > 1 ? 'one of them' : 'it'} is on.`
    : 'Nothing that’s on now has snow.';

  return (
    <>
      <div className="settings-group-card-title">Snow</div>
      <div className="settings-group-card">
        <div className="settings-row-hint">
          {active
            ? `${usedBy.length ? `For ${names}. ` : ''}Snow falls through your wallpaper, lit by it, and settles on what’s in it: hilltops, branches, a hat brim. It gathers on the Dock and widgets too, and falls off when you brush past. Hold on the snowy ground to make a snowball and drag it to roll it bigger; drop it on a bigger one to stack it. Two make a little snowman, who comes to life with coal eyes and a carrot nose; a third makes him taller and gives him arms. Fling one at the edge of the screen and it breaks apart. Drag back on the sky to throw.`
            : idle}
        </div>
        {active && status.running && (
          <div className="settings-row-hint winter-settings-status">
            <span>Drawing with {status.renderer === 'webgl' ? 'WebGL' : 'Canvas (no WebGL here)'}</span>
            <span>Quality now: {PROFILE_NAMES[status.quality] || '—'}</span>
            {status.reducedMotion && <span>The snow holds still (Reduce Motion, or Animations off)</span>}
          </div>
        )}
        <Select id="winter-intensity" label="Snowfall" value={w.intensity} options={INTENSITIES} onChange={(v) => set({ intensity: v })} />
        <Slider id="winter-wind" label="Wind" value={w.wind} onChange={(v) => set({ wind: v })} lo="Still" hi="Gusty" />
        <Slider id="winter-acc" label="Snow settling" value={w.accumulation} onChange={(v) => set({ accumulation: v })} lo="None" hi="Fast" />
        <Slider id="winter-depth" label="Depth of field" value={w.depth} onChange={(v) => set({ depth: v })} lo="Near" hi="Far" />
        <Switch id="winter-fg" label="Close flakes in front" checked={w.foreground} onChange={(v) => set({ foreground: v })} />
        <Switch id="winter-pause" label="Pause snowfall" checked={w.paused} onChange={(v) => set({ paused: v })} />
      </div>

      <div className="settings-group-card-title">Where Snow Settles</div>
      <div className="settings-group-card">
        <Switch id="winter-scene" label="On the wallpaper" checked={w.sceneSnow} onChange={(v) => set({ sceneSnow: v })} />
        <Switch id="winter-widgets" label="On the Dock and widgets" checked={w.widgetSnow} onChange={(v) => set({ widgetSnow: v })} />
        <Select id="winter-terrain" label="Ground" value={w.terrain} options={TERRAINS} onChange={(v) => set({ terrain: v })} />
        {active && (
          <div className="settings-row-hint">
            Snow settles on the tops of things in your wallpaper, thicker as it keeps snowing, but never on the clock,
            the search bar or your widgets. Snowballs roll on the wallpaper’s own ground when it’s near, low on the
            screen (a meadow, a hill in front); when the ground is far off or there isn’t one, they roll on a drift
            along the bottom of the screen.
          </div>
        )}
      </div>

      <div className="settings-group-card-title">Playing in the Snow</div>
      <div className="settings-group-card">
        <Switch id="winter-interactive" label="Snow parts around the pointer" checked={w.interactiveSnow} disabled={!interactions} onChange={(v) => set({ interactiveSnow: v })} />
        <Switch id="winter-cursor" label="Pointer stirs a breeze" checked={w.cursorWind} disabled={!interactions} onChange={(v) => set({ cursorWind: v })} />
        <Switch id="winter-rolling" label="Roll snowballs" checked={w.rolling} disabled={!interactions} onChange={(v) => set({ rolling: v })} />
        <Switch id="winter-snowman" label="Build a snowman" checked={w.snowman} disabled={!interactions} onChange={(v) => set({ snowman: v })} />
        <Switch id="winter-throwing" label="Throw snowballs" checked={w.throwing} disabled={!interactions} onChange={(v) => set({ throwing: v })} />
        {!interactions && <div className="settings-row-hint">Interactions are off (General, above).</div>}
      </div>

      <div className="settings-group-card-title">Your Snow Scene</div>
      <div className="settings-group-card">
        <div className="settings-row">
          <span className="settings-label">The snowman and the snow</span>
          <div className="winter-settings-actions">
            <button type="button" className="settings-btn" onClick={() => confirmThen('Remove the snowman?', 'The snowballs and everything the snowman wears go.', removeSnowman, 'Remove')}>Remove Snowman</button>
            <button type="button" className="settings-btn" onClick={clearSnow}>Clear Snow</button>
            <button type="button" className="settings-btn" onClick={() => confirmThen('Reset the snow scene?', 'Snowballs, the snowman and the snow on the ground start afresh. Your settings stay.', resetWinter, 'Reset')}>Reset</button>
          </div>
        </div>
        {active && (
          <div className="settings-row-hint">
            The snowman, what he wears and the snow on the ground are kept between visits (and in backups), even
            after Christmas: he’s there again the next time snow falls.
          </div>
        )}
      </div>
    </>
  );
}
