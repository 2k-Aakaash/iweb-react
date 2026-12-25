import MacSlider from '../ui/MacSlider';

// The rows Settings → Seasons is built from, shared by its own sections and each effect's
// (the snow's: components/winter/SnowSettings.jsx), in Settings' own look.

export function Switch({ id, label, checked, onChange, disabled }) {
  return (
    <div className="settings-row">
      <label className="settings-label" htmlFor={id}>{label}</label>
      <input id={id} type="checkbox" className="settings-switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </div>
  );
}

export function Slider({ id, label, value, onChange, disabled, lo, hi }) {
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

export function Select({ id, label, value, options, onChange, disabled }) {
  return (
    <div className="settings-row">
      <label className="settings-label" htmlFor={id}>{label}</label>
      <select id={id} className="settings-select" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </div>
  );
}
