import { usePref } from '../../libs/prefs/storedPref';
import { INTENSITIES, setWinter, winterPref } from '../../libs/winter/prefs';

// The snow's part of Control Center's Seasons module (registered in
// components/seasonal/controlParts.js): how hard it snows, how windy it is, pausing it. Snowballs
// aren't played with here: they're made, rolled and stacked by hand on the snow itself.

export default function SnowControls({ state }) {
  const w = usePref(winterPref);
  const playing = state?.interactions?.length > 0 && (w.rolling || w.snowman || w.throwing);
  return (
    <>
      <div className="cc-winter-section">Snow</div>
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
    </>
  );
}
