import ViewShell from '../controlcenter/ViewShell';
import { usePref } from '../../libs/prefs/storedPref';
import { INTENSITIES, setWinter, winterPref } from '../../libs/winter/prefs';
import { useWinterStatus } from '../../libs/winter/status';
import { SnowflakeIcon } from './winterIcons';
import { openWinterSettings } from './winterText';
import '../../styles/cc-winter.css';

// Control Center → Winter Wonderland: the module, as macOS opens one in place of the grid.
// Turn the snow on, choose how hard it snows and how windy it is, pause it. Snowballs aren't
// played with here: they're made, rolled and stacked by hand on the snow itself.

export default function WinterView({ onBack, onClose }) {
  const w = usePref(winterPref);
  const status = useWinterStatus();
  const intensity = INTENSITIES.find((o) => o.id === w.intensity)?.label;
  const playing = w.rolling || w.snowman || w.throwing;

  return (
    <ViewShell title="Winter Wonderland" onBack={onBack} className="cc-winter">
      <div className="cc-winter-hero">
        <button
          type="button"
          className={`cc-winter-toggle${w.enabled ? ' is-on' : ''}`}
          aria-pressed={w.enabled}
          aria-label="Winter Wonderland"
          onClick={() => setWinter({ enabled: !w.enabled })}
        >
          <SnowflakeIcon size={21} />
        </button>
        <div>
          <strong>{!w.enabled ? 'Off' : w.paused ? 'Paused' : 'Snowing'}</strong>
          <span>{w.enabled ? `${intensity} snowfall` : 'Snow over your wallpaper'}</span>
        </div>
      </div>

      {w.enabled && (
        <>
          <div
            className="cc-winter-seg"
            role="radiogroup"
            aria-label="Snowfall"
            onKeyDown={(e) => {
              // One stop for Tab; the arrow keys choose (as a radio group does).
              const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
              if (!step) return;
              e.preventDefault();
              const i = INTENSITIES.findIndex((o) => o.id === w.intensity);
              const next = INTENSITIES[(i + step + INTENSITIES.length) % INTENSITIES.length];
              setWinter({ intensity: next.id });
              e.currentTarget.querySelector(`[data-id="${next.id}"]`)?.focus();
            }}
          >
            {INTENSITIES.map((o) => (
              <button
                key={o.id}
                type="button"
                role="radio"
                data-id={o.id}
                tabIndex={w.intensity === o.id ? 0 : -1}
                aria-checked={w.intensity === o.id}
                className={w.intensity === o.id ? 'is-on' : ''}
                onClick={() => setWinter({ intensity: o.id })}
              >
                {o.label}
              </button>
            ))}
          </div>
          <div className="cc-winter-wind">
            <span className="cc-winter-wind-label">Wind</span>
            <input
              type="range"
              className="cc-slider"
              min={0}
              max={100}
              value={w.wind}
              aria-label="Wind"
              style={{ '--cc-fill': `${w.wind}%` }}
              onChange={(e) => setWinter({ wind: Number(e.target.value) })}
            />
          </div>
          <button type="button" className="cc-text-btn cc-winter-pause" onClick={() => setWinter({ paused: !w.paused })}>
            {w.paused ? 'Resume Snowfall' : 'Pause Snowfall'}
          </button>

          {playing && (
            <p className="cc-note cc-winter-tip">
              {w.rolling ? 'Hold on the snow to make a snowball, drag it to roll it bigger, and drop it on a bigger one to stack it.' : ''}
              {w.rolling && w.throwing ? ' ' : ''}
              {w.throwing ? 'Drag back on the sky to throw.' : ''}
            </p>
          )}
          {status.reducedMotion && <p className="cc-note">Reduce Motion is on, so the snow holds still.</p>}
        </>
      )}

      <button
        type="button"
        className="cc-text-btn cc-winter-settings"
        onClick={() => {
          onClose?.();
          openWinterSettings();
        }}
      >
        Winter Wonderland Settings…
      </button>
    </ViewShell>
  );
}
