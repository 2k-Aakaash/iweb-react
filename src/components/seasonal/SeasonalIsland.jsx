import { turnSeasonalOff } from '../../libs/seasonal';
import { SeasonalIcon } from './seasonalIcons';
import { openSeasonalControls } from './open';

// What's on, in the Dynamic Island (Settings → Seasons → Show in the Dynamic Island): the
// experience's title, icon and line (its day, the days until it), with what its effects add
// (the snow's 'Snowing', its Pause button). `model`: island.js, islandModel. Music.jsx keeps
// the island; this is its content when nothing is playing and Atmosphere isn't on it, in the
// island's own classes so its states and animations apply.

const btn = ({ id, label, onClick, icon, primary }) => (
  <button key={id} type="button" className={`expanded-control-btn${primary ? ' btn-play' : ''}`} title={label} aria-label={label} onClick={onClick}>
    {icon}
  </button>
);

const CONTROLS_ICON = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" />
    <circle cx="16" cy="6" r="2" />
    <circle cx="10" cy="12" r="2" />
    <circle cx="18" cy="18" r="2" />
  </svg>
);
const OFF_ICON = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d="M12 3v9" />
    <path d="M6.3 7.5a8 8 0 1 0 11.4 0" />
  </svg>
);

export default function SeasonalIsland({ model, expanded }) {
  const { title, icon, text, actions } = model;
  const glyph = (size, className) => (
    <span className={`island-seasonal-glyph ${className}`} style={{ width: size, height: size }}>
      <SeasonalIcon name={icon} title={title} size={Math.round(size * 0.62)} />
    </span>
  );
  return (
    <>
      <div className="island-collapsed-content island-seasonal">
        {glyph(22, 'island-art')}
        <span className="island-elapsed-time island-ambience-name">{text.short}</span>
      </div>
      <div className="island-hovered-content island-seasonal">
        {glyph(24, 'island-art')}
        <div className="island-info">
          <span className="island-title">{title}</span>
          <span className="island-artist">{text.long}</span>
        </div>
      </div>
      {expanded && (
        <div className="island-expanded-content island-seasonal">
          <div className="expanded-top-row">
            {glyph(40, 'island-art-large')}
            <div className="expanded-info">
              <span className="expanded-title">{title}</span>
              <span className="expanded-artist" role="status">{text.long}</span>
            </div>
          </div>
          <div className="expanded-controls-row">
            {btn({ id: 'controls', label: model.controlsLabel, onClick: openSeasonalControls, icon: CONTROLS_ICON })}
            <div className="controls-center">{actions.map(btn)}</div>
            {btn({ id: 'off', label: model.offLabel, onClick: turnSeasonalOff, icon: OFF_ICON })}
          </div>
        </div>
      )}
    </>
  );
}
