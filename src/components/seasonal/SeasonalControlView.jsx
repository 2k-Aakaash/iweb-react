import ViewShell from '../controlcenter/ViewShell';
import { activeProviders, islandInfo, playSoundscape, turnOnExperiences, turnSeasonalOff, turnSeasonalOn, useSeasonal } from '../../libs/seasonal';
import { CONTROL_PARTS } from './controlParts';
import { listNames, occasionText } from './island';
import { useHomeParts } from './homeParts';
import { SeasonalIcon } from './seasonalIcons';
import { openSeasonsSettings } from './open';
import '../../styles/cc-winter.css';

// Control Center → Seasons: the module, as macOS opens one in place of the grid, named for
// what's on (Christmas, Winter Wonderland). Turn it on or off; below, the controls of each
// effect it uses (the snow's: how hard it snows, the wind, pausing it), and its soundscape.

export default function SeasonalControlView({ onBack, onClose }) {
  const state = useSeasonal();
  const parts = useHomeParts(state);
  const top = state?.occasion || state?.base || null;
  const on = Boolean(top);
  const names = [state?.occasion, state?.base].filter(Boolean).map((e) => e.name);
  const coming = on ? [] : turnOnExperiences();
  const icon = (top ? (state.occasion?.island || state.base?.island) : coming[0]?.island)?.icon ?? null;
  // What it's doing ('Snowing', 'Paused'), and the experience's own line ('Christmas Eve').
  const word = parts.find((p) => p.status)?.status.short || (state?.preview ? 'Preview' : 'On');
  const line = occasionText(islandInfo(state))?.long || listNames(names);
  const controls = on ? activeProviders(state).map((id) => [id, CONTROL_PARTS[id]]).filter(([, Part]) => Part) : [];
  const offLabel = state?.preview ? 'End the preview' : `Turn off ${listNames(names)}`;
  const onLabel = coming.length ? `Turn on ${listNames(coming.map((e) => e.name))}` : 'Turn on seasonal experiences';
  // A toggle: named for what it switches (pressed while it's on); the tooltip says what a click does.
  const subject = on ? listNames(names) : coming.length ? listNames(coming.map((e) => e.name)) : 'Seasonal experiences';

  return (
    <ViewShell title={top ? top.name : 'Seasons'} onBack={onBack} className="cc-winter cc-seasonal">
      <div className="cc-winter-hero">
        <button
          type="button"
          className={`cc-winter-toggle${on ? ' is-on' : ''}`}
          aria-pressed={on}
          aria-label={subject}
          title={on ? offLabel : onLabel}
          onClick={() => (on ? turnSeasonalOff() : turnSeasonalOn())}
        >
          <SeasonalIcon name={icon} title={top?.name || coming[0]?.name || 'Seasons'} size={21} />
        </button>
        <div>
          <strong>{on ? word : 'Off'}</strong>
          <span>{on ? line : subject}</span>
        </div>
      </div>

      {controls.map(([id, Part]) => <Part key={id} state={state} />)}
      {on && state.motion === false && <p className="cc-note">Everything holds still: Reduce Motion is on, or Seasonal animations are off.</p>}
      {on && state.soundscape && (
        <button type="button" className="cc-text-btn cc-winter-pause" onClick={() => playSoundscape(state.soundscape.scene)}>
          Play {state.soundscape.title || 'Soundscape'}
        </button>
      )}

      <button
        type="button"
        className="cc-text-btn cc-winter-settings"
        onClick={() => {
          onClose?.();
          openSeasonsSettings();
        }}
      >
        Seasons Settings…
      </button>
    </ViewShell>
  );
}
