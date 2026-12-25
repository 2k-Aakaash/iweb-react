import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import GlassSurface from '../glass/GlassSurface';
import { usePref } from '../../libs/prefs/storedPref';
import { winterPref } from '../../libs/winter/prefs';
import { useWinterStatus, winterController } from '../../libs/winter/status';
import { DressIcon } from './winterIcons';
import { DRESS, STAGE_TEXT } from './winterText';

// On the desktop itself, Winter Wonderland adds nothing but the snow: its controls are in
// Control Center (Snow) and the Dynamic Island. Here there is only
//
//   a row of accessories above a finished snowman, shown only while the pointer is over it
//   (he dresses himself with a face and arms when finished; a scarf or a hat is up to you);
//   a polite announcement of each stage (aria-live), for screen readers.
//
// It's the snow effect's overlay (snowEffect.js): SeasonalHost renders it while the snow is on.

export default function WinterControls() {
  const settings = usePref(winterPref);
  const status = useWinterStatus();
  const [message, setMessage] = useState('');
  const [near, setNear] = useState(false);
  const [seenStage, setSeenStage] = useState(status.stage);
  const ctl = winterController();
  const man = status.snowman;

  // Announce the stage as it changes (adjusted while rendering).
  if (status.stage !== seenStage) {
    setSeenStage(status.stage);
    setMessage(STAGE_TEXT[status.stage] || '');
  }

  // The accessories row shows while the pointer is near the snowman (watched, not captured).
  useEffect(() => {
    if (!man) return undefined;
    let frame = 0;
    const onMove = (e) => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const w = (man.bottom - man.top) * 0.6;
        setNear(e.clientX > man.x - w && e.clientX < man.x + w && e.clientY > man.top - 70 && e.clientY < man.bottom);
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(frame);
    };
  }, [man]);

  const toggleDress = (key) => {
    const on = !man?.dress?.[key];
    ctl?.setDress(key, on);
    const item = DRESS.find((d) => d.key === key)?.label || key;
    setMessage(on ? `${item} added.` : `${item} removed.`);
  };

  const dressRow = man && settings.snowman && near;

  return createPortal(
    <>
      <div className="winter-live" aria-live="polite" role="status">{message}</div>
      {dressRow && (
        <div className="winter-hover glass-host" style={{ left: man.x, top: Math.max(8, man.top - 52) }} role="toolbar" aria-label="Dress the snowman">
          <GlassSurface preset="pill" />
          {DRESS.filter((d) => !(man.small && d.key === 'arms')).map((d) => (
            <button key={d.key} type="button" className={`winter-hover-btn${man.dress[d.key] ? ' is-on' : ''}`} aria-pressed={man.dress[d.key]} title={d.label} aria-label={d.label} onClick={() => toggleDress(d.key)}>
              <DressIcon kind={d.key} />
            </button>
          ))}
        </div>
      )}
    </>,
    document.body,
  );
}
