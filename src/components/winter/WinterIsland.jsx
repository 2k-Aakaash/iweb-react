import { OPEN_CONTROL_CENTER } from '../../libs/controlcenter/controls';
import { setWinter } from '../../libs/winter/prefs';
import { winterController } from '../../libs/winter/status';
import { SnowflakeIcon } from './winterIcons';

// Winter Wonderland in the Dynamic Island (optional: Settings → Winter Wonderland → Show in the
// Dynamic Island). Music.jsx keeps the island; this is its content when nothing is playing and
// Atmosphere isn't on it, in the island's own classes so its states and animations apply.

const LABEL = {
  none: 'Snowing',
  rolling: 'Snowball',
  base: 'Building',
  middle: 'Building',
  complete: 'Snowman',
};

function winterIslandText(status, settings) {
  if (settings.paused) return { short: 'Paused', long: 'Winter paused' };
  // Two balls already make a little snowman.
  if (status.stage === 'middle' && status.snowman?.small) return { short: 'Snowman', long: 'A little snowman: add a head to make him taller' };
  const long = {
    none: 'Snow is falling',
    rolling: 'Rolling a snowball',
    base: 'Building a snowman: the base',
    middle: 'Building a snowman: add the head',
    complete: 'Your snowman is finished',
  }[status.stage] || 'Snow is falling';
  return { short: LABEL[status.stage] || 'Snowing', long };
}

const btn = (label, onClick, icon, extra = '') => (
  <button type="button" className={`expanded-control-btn${extra ? ` ${extra}` : ''}`} title={label} aria-label={label} onClick={onClick}>
    {icon}
  </button>
);

export default function WinterIsland({ status, settings, expanded }) {
  const text = winterIslandText(status, settings);
  const glyph = (size, className) => (
    <span className={`island-winter-glyph ${className}`} style={{ width: size, height: size }}>
      <SnowflakeIcon size={Math.round(size * 0.62)} />
    </span>
  );
  // Its controls are Control Center's Snow module (opened even when Snow isn't on the grid).
  const openControls = () => window.dispatchEvent(new CustomEvent(OPEN_CONTROL_CENTER, { detail: { view: 'winter' } }));
  return (
    <>
      <div className="island-collapsed-content island-winter">
        {glyph(22, 'island-art')}
        <span className="island-elapsed-time island-ambience-name">{text.short}</span>
      </div>
      <div className="island-hovered-content island-winter">
        {glyph(24, 'island-art')}
        <div className="island-info">
          <span className="island-title">Winter Wonderland</span>
          <span className="island-artist">{text.long}</span>
        </div>
      </div>
      {expanded && (
        <div className="island-expanded-content island-winter">
          <div className="expanded-top-row">
            {glyph(40, 'island-art-large')}
            <div className="expanded-info">
              <span className="expanded-title">Winter Wonderland</span>
              <span className="expanded-artist" role="status">{text.long}</span>
            </div>
          </div>
          <div className="expanded-controls-row">
            {btn('Snow controls', openControls, <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></svg>)}
            <div className="controls-center">
              {btn(settings.paused ? 'Resume snowfall' : 'Pause snowfall', () => setWinter({ paused: !settings.paused }), settings.paused
                ? <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
                : <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" /></svg>, 'btn-play')}
              {status.stage === 'complete' && btn('Wave hello (poke the snowman)', () => winterController()?.poke(), <SnowflakeIcon size={20} />)}
            </div>
            {btn('Turn off Winter Wonderland', () => setWinter({ enabled: false }), <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 3v9" /><path d="M6.3 7.5a8 8 0 1 0 11.4 0" /></svg>)}
          </div>
        </div>
      )}
    </>
  );
}
