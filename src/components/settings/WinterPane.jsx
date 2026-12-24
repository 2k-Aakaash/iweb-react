import MacSlider from '../ui/MacSlider';
import { usePref } from '../../libs/prefs/storedPref';
import { INTENSITIES, QUALITIES, TERRAINS, clearSnow, removeSnowman, resetWinter, setWinter, winterPref } from '../../libs/winter/prefs';
import { useWinterStatus } from '../../libs/winter/status';
import { showConfirm } from '../../libs/dialogs/dialogs';
import { controlsPref } from '../../libs/controlcenter/ccPrefs';
import '../../styles/settings-winter.css';

// Settings → Winter Wonderland. Every control here changes the running scene at once (or the
// saved one, when Winter Wonderland is off). Day to day it's run from Control Center's Snow
// module: turning it on here adds Snow to Control Center when it isn't there.

const PROFILE_NAMES = { low: 'Low', balanced: 'Balanced', high: 'High', ultra: 'Ultra' };

function Switch({ id, label, checked, onChange, disabled }) {
  return (
    <div className="settings-row">
      <label className="settings-label" htmlFor={id}>{label}</label>
      <input id={id} type="checkbox" className="settings-switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </div>
  );
}

function Slider({ id, label, value, onChange, disabled, lo, hi }) {
  return (
    <div className="settings-row winter-slider-row">
      <label className="settings-label" htmlFor={id}>{label}</label>
      <div className="winter-slider">
        {lo && <span className="winter-slider-end" aria-hidden="true">{lo}</span>}
        <MacSlider id={id} min={0} max={100} value={value} onChange={onChange} disabled={disabled} aria-valuetext={`${value}%`} />
        {hi && <span className="winter-slider-end" aria-hidden="true">{hi}</span>}
      </div>
    </div>
  );
}

export default function WinterPane() {
  const w = usePref(winterPref);
  const status = useWinterStatus();
  const off = !w.enabled;
  const set = (patch) => setWinter(patch);
  const shown = usePref(controlsPref);
  const inCc = shown.includes('winter');
  const showInCc = (on) => controlsPref.set((cur) => (on ? (cur.includes('winter') ? cur : [...cur, 'winter']) : cur.filter((x) => x !== 'winter')));
  const turn = (on) => {
    set({ enabled: on });
    if (on) showInCc(true);
  };

  const confirmThen = async (title, message, run, confirmLabel) => {
    if (await showConfirm({ title, message, confirmLabel, destructive: true })) run();
  };

  return (
    <div className="winter-pane">
      <div className="settings-group-card">
        <Switch id="winter-on" label="Winter Wonderland" checked={w.enabled} onChange={turn} />
        <div className="settings-row-hint">
          Snow falls through your wallpaper, lit by it, and settles on what’s in it: hilltops, branches, a hat brim. It
          gathers on the Dock and widgets too, and falls off when you brush past. Hold on the snowy ground to make a
          snowball and drag it to roll it bigger; drop it on a bigger one to stack it. Two make a little snowman,
          who comes to life with coal eyes and a carrot nose; a third makes him taller and gives him arms. Fling one at the edge of the screen and it breaks apart.
          Drag back on the sky to throw.
        </div>
        {w.enabled && status.running && (
          <div className="settings-row-hint winter-settings-status">
            <span>Drawing with {status.renderer === 'webgl' ? 'WebGL' : 'Canvas (no WebGL here)'}</span>
            <span>Quality now: {PROFILE_NAMES[status.quality] || '—'}</span>
            {status.reducedMotion && <span>Reduce Motion is on: the snow holds still</span>}
          </div>
        )}
      </div>

      <div className="settings-group-card-title">Atmosphere</div>
      <div className="settings-group-card">
        <div className="settings-row">
          <label className="settings-label" htmlFor="winter-intensity">Snowfall</label>
          <select id="winter-intensity" className="settings-select" value={w.intensity} disabled={off} onChange={(e) => set({ intensity: e.target.value })}>
            {INTENSITIES.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </div>
        <Slider id="winter-wind" label="Wind" value={w.wind} disabled={off} onChange={(v) => set({ wind: v })} lo="Still" hi="Gusty" />
        <Slider id="winter-acc" label="Snow settling" value={w.accumulation} disabled={off} onChange={(v) => set({ accumulation: v })} lo="None" hi="Fast" />
        <Slider id="winter-depth" label="Depth of field" value={w.depth} disabled={off} onChange={(v) => set({ depth: v })} lo="Near" hi="Far" />
        <Switch id="winter-fg" label="Close flakes in front" checked={w.foreground} disabled={off} onChange={(v) => set({ foreground: v })} />
        <Switch id="winter-pause" label="Pause snowfall" checked={w.paused} disabled={off} onChange={(v) => set({ paused: v })} />
        <Switch id="winter-cc" label="Show Snow in Control Center" checked={inCc} onChange={showInCc} />
      </div>

      <div className="settings-group-card-title">Where Snow Settles</div>
      <div className="settings-group-card">
        <Switch id="winter-scene" label="On the wallpaper" checked={w.sceneSnow} disabled={off} onChange={(v) => set({ sceneSnow: v })} />
        <Switch id="winter-widgets" label="On the Dock and widgets" checked={w.widgetSnow} disabled={off} onChange={(v) => set({ widgetSnow: v })} />
        <div className="settings-row">
          <label className="settings-label" htmlFor="winter-terrain">Ground</label>
          <select id="winter-terrain" className="settings-select" value={w.terrain} disabled={off} onChange={(e) => set({ terrain: e.target.value })}>
            {TERRAINS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </div>
        <div className="settings-row-hint">
          Snow settles on the tops of things in your wallpaper, thicker as it keeps snowing, but never on the clock,
          the search bar or your widgets. Snowballs roll on the wallpaper’s own ground when it’s near, low on the
          screen (a meadow, a hill in front); when the ground is far off or there isn’t one, they roll on a drift
          along the bottom of the screen.
        </div>
      </div>

      <div className="settings-group-card-title">Interactions</div>
      <div className="settings-group-card">
        <Switch id="winter-interactive" label="Snow parts around the pointer" checked={w.interactiveSnow} disabled={off} onChange={(v) => set({ interactiveSnow: v })} />
        <Switch id="winter-cursor" label="Pointer stirs a breeze" checked={w.cursorWind} disabled={off} onChange={(v) => set({ cursorWind: v })} />
        <Switch id="winter-rolling" label="Roll snowballs" checked={w.rolling} disabled={off} onChange={(v) => set({ rolling: v })} />
        <Switch id="winter-snowman" label="Build a snowman" checked={w.snowman} disabled={off} onChange={(v) => set({ snowman: v })} />
        <Switch id="winter-throwing" label="Throw snowballs" checked={w.throwing} disabled={off} onChange={(v) => set({ throwing: v })} />
      </div>

      <div className="settings-group-card-title">Performance</div>
      <div className="settings-group-card">
        <div className="settings-row">
          <label className="settings-label" htmlFor="winter-quality">Quality</label>
          <select id="winter-quality" className="settings-select" value={w.quality} disabled={off} onChange={(e) => set({ quality: e.target.value })}>
            {QUALITIES.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </div>
        <div className="settings-row-hint">
          Automatic starts from your screen’s size and steps quality down if frames run long, and back up when there’s
          room. The snow is drawn on the graphics card at 30 frames a second (24 on Low, 60 on Ultra), in one pass for
          the flakes and one for the snow on the wallpaper; snowballs move smoothly at your screen’s rate while you
          play. Nothing runs while the tab is hidden.
        </div>
      </div>

      <div className="settings-group-card-title">Other</div>
      <div className="settings-group-card">
        <Switch id="winter-island" label="Show in the Dynamic Island" checked={w.island} disabled={off} onChange={(v) => set({ island: v })} />
        <div className="settings-row">
          <span className="settings-label">Your winter scene</span>
          <div className="winter-settings-actions">
            <button type="button" className="settings-btn" onClick={() => confirmThen('Remove the snowman?', 'The snowballs and everything the snowman wears go.', removeSnowman, 'Remove')}>Remove Snowman</button>
            <button type="button" className="settings-btn" onClick={clearSnow}>Clear Snow</button>
            <button type="button" className="settings-btn" onClick={() => confirmThen('Reset the winter scene?', 'Snowballs, the snowman and the snow on the ground start afresh. Your settings stay.', resetWinter, 'Reset')}>Reset</button>
          </div>
        </div>
        <div className="settings-row-hint">The snowman, what it wears and the snow on the ground are kept between visits (and in backups).</div>
      </div>
    </div>
  );
}
