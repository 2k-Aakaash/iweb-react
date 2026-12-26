import { usePref } from '../../libs/prefs/storedPref';
import { RAIN_INTENSITIES, rainPref, setRain } from '../../libs/rain/prefs';

// The rain's part of Control Center's Seasons module (registered in
// components/seasonal/controlParts.js): how hard it rains, how windy it is, pausing it.

export default function RainControls() {
  const r = usePref(rainPref);
  return (
    <>
      <div className="cc-winter-section">Rain</div>
      <div
        className="cc-winter-seg"
        role="radiogroup"
        aria-label="Rainfall"
        onKeyDown={(e) => {
          // One stop for Tab; the arrow keys choose (as a radio group does).
          const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
          if (!step) return;
          e.preventDefault();
          const i = RAIN_INTENSITIES.findIndex((o) => o.id === r.intensity);
          const next = RAIN_INTENSITIES[(i + step + RAIN_INTENSITIES.length) % RAIN_INTENSITIES.length];
          setRain({ intensity: next.id });
          e.currentTarget.querySelector(`[data-id="${next.id}"]`)?.focus();
        }}
      >
        {RAIN_INTENSITIES.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            data-id={o.id}
            tabIndex={r.intensity === o.id ? 0 : -1}
            aria-checked={r.intensity === o.id}
            className={r.intensity === o.id ? 'is-on' : ''}
            onClick={() => setRain({ intensity: o.id })}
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
          value={r.wind}
          aria-label="Wind"
          style={{ '--cc-fill': `${r.wind}%` }}
          onChange={(e) => setRain({ wind: Number(e.target.value) })}
        />
      </div>
      <button type="button" className="cc-text-btn cc-winter-pause" onClick={() => setRain({ paused: !r.paused })}>
        {r.paused ? 'Resume Rain' : 'Pause Rain'}
      </button>
    </>
  );
}
