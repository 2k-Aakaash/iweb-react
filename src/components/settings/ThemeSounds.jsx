import { useEffect, useRef, useState } from 'react';
import MacSlider from '../ui/MacSlider';
import { usePref } from '../../libs/prefs/storedPref';
import { showAlert } from '../../libs/dialogs/dialogs';
import { previewUiSound, themedSounds, themeSoundsPref, themeVolumePref } from '../../libs/theme/sounds';
import { listOwnSounds, removeOwnSound, setOwnSound } from '../../libs/theme/ownSounds';

// Settings → Appearance → Theme, for a theme with sounds: on or off, how loud, and the user's
// own file in place of any of them.

const LABELS = [
  ['move', 'Move', 'Going through a menu or list'],
  ['select', 'Select', 'Choosing something'],
  ['back', 'Back', 'Esc, or leaving a menu'],
  ['switchOn', 'Switch on'],
  ['switchOff', 'Switch off'],
  ['panelOpen', 'Panel opens', 'Spotlight, Apps, Control Center'],
  ['panelClose', 'Panel closes'],
  ['open', 'Window opens'],
  ['close', 'Window closes'],
  ['minimize', 'Window minimizes'],
  ['notification', 'Notification'],
  ['alert', 'Alert', 'iWeb asks or tells you something'],
  ['error', 'Error', 'Something didn’t work'],
];

export default function ThemeSounds({ theme }) {
  const on = usePref(themeSoundsPref);
  const volume = usePref(themeVolumePref);
  const themed = themedSounds.use();
  const [open, setOpen] = useState(false);
  const [own, setOwn] = useState({});
  const fileRef = useRef(null);
  const choosing = useRef(null); // the sound the file is for

  useEffect(() => {
    let live = true;
    listOwnSounds().then((sounds) => live && setOwn(sounds)).catch(() => {});
    return () => { live = false; };
  }, []);

  const choose = (event) => {
    choosing.current = event;
    fileRef.current.click();
  };
  const add = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setOwn(await setOwnSound(choosing.current, file));
      previewUiSound(choosing.current);
    } catch (err) {
      showAlert({ title: 'The sound couldn’t be added', message: err?.message || String(err) });
    }
  };
  const reset = (event) => removeOwnSound(event).then(setOwn)
    .catch((err) => showAlert({ title: 'The sound couldn’t be removed', message: err?.message || String(err) }));

  return (
    <>
      <div className="settings-row th-sounds">
        <label className="settings-label" htmlFor="theme-sounds">Theme sounds</label>
        <input
          id="theme-sounds"
          type="checkbox"
          className="settings-switch"
          checked={on}
          onChange={(e) => themeSoundsPref.set(e.target.checked)}
        />
      </div>

      {on && (
        <div className="settings-row th-sounds">
          <label className="settings-label" htmlFor="theme-sound-volume">Sound volume</label>
          <span className="th-sound-volume">
            <MacSlider
              id="theme-sound-volume"
              value={Math.round(volume * 100)}
              onChange={(v) => themeVolumePref.set(v / 100)}
              onPointerUp={() => previewUiSound('select')}
              onKeyUp={(e) => /^Arrow|Page|Home|End/.test(e.key) && previewUiSound('select')}
            />
          </span>
        </div>
      )}

      {on && (
        <div className="settings-row th-sounds">
          <span>
            <span className="settings-label">Your own sounds</span>
            <span className="settings-row-hint th-sound-hint">WAV, MP3 or OGG, up to 5 seconds. They stay in this browser.</span>
          </span>
          <button type="button" className="settings-btn" aria-expanded={open} aria-controls="theme-own-sounds" onClick={() => setOpen(!open)}>
            {open ? 'Done' : 'Choose…'}
          </button>
        </div>
      )}

      {on && open && (
        <div id="theme-own-sounds">
          <input ref={fileRef} type="file" accept=".wav,.mp3,.ogg,audio/wav,audio/mpeg,audio/ogg" hidden onChange={add} />
          {LABELS.map(([event, label, hint]) => (
            <div key={event} className="settings-row th-sound-row" data-sound={event}>
              <span className="th-sound-name">
                <span className="settings-label">{label}</span>
                <span className="settings-row-hint th-sound-hint" title={own[event]?.name}>{own[event]?.name || hint || theme.name}</span>
              </span>
              <span className="th-sound-btns">
                {(own[event] || themed[event]) && (
                  <button type="button" className="settings-btn" data-ui-sound="none" aria-label={`Play ${label}`} onClick={() => previewUiSound(event)}>Play</button>
                )}
                {own[event] && (
                  <button type="button" className="settings-btn" aria-label={`Use ${theme.name}’s sound for ${label}`} onClick={() => reset(event)}>Reset</button>
                )}
                <button type="button" className="settings-btn" aria-label={`Choose a file for ${label}`} onClick={() => choose(event)}>File…</button>
              </span>
            </div>
          ))}
          {Object.keys(own).length > 1 && (
            <div className="settings-row th-sound-row">
              <span className="settings-row-hint">{Object.keys(own).length} of your own</span>
              <button type="button" className="settings-btn" onClick={() => reset(null)}>Reset All</button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
