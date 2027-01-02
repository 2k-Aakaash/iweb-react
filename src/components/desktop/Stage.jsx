import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStage } from '../../libs/window/stage';
import { getController } from '../../libs/window/windowRegistry';
import { keyPromptsPref, promptsFor } from '../../libs/theme/keyPrompts';
import { themedOptions } from '../../libs/theme/icons';
import { useAppName } from '../../libs/theme/names';
import { usePref } from '../../libs/prefs/storedPref';
import { focusPref } from '../../libs/controlcenter/ccPrefs';
import { APPS_TOGGLE } from '../apps/AppsLauncher';
import '../../styles/key-prompts.css';

// What's in front, written on <html> (data-iw-stage: desktop, window or panel; data-iw-front:
// which one) so a theme can change the desktop behind it, and the key prompts for it when the theme has them.
export default function Stage({ onSpotlight }) {
  const current = useStage();
  const themed = Boolean(themedOptions.use().keyPrompts);
  const wanted = usePref(keyPromptsPref);
  const focus = usePref(focusPref);

  useLayoutEffect(() => {
    const { dataset } = document.documentElement;
    dataset.iwStage = current.stage;
    if (current.id) dataset.iwFront = current.id;
    else delete dataset.iwFront;
  }, [current.stage, current.id]);

  if (!themed || !wanted) return null;
  if (focus && current.stage === 'desktop') return null; // Focus keeps the desktop clear
  return <KeyPrompts key={`${current.stage}:${current.id}`} current={current} onSpotlight={onSpotlight} />;
}

const pressEscape = () => (document.activeElement || document.body)
  .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));

const SETTLE_MS = 700; // a window's opening animation

function KeyPrompts({ current, onSpotlight }) {
  const name = useAppName();
  const ref = useRef(null);
  const prompts = promptsFor(current, name);
  const { stage, id, front } = current;

  // Out of the way while the front window covers this corner.
  const [covered, setCovered] = useState(stage === 'window'); // until it has opened
  useEffect(() => {
    if (stage !== 'window') return undefined;
    const check = () => {
      const win = getController(id)?.windowRef?.current?.getBoundingClientRect();
      const own = ref.current?.getBoundingClientRect();
      if (win && own) setCovered(win.right > own.left && win.bottom > own.top);
    };
    const settled = () => setTimeout(check, SETTLE_MS);
    let timer = settled();
    const later = () => {
      clearTimeout(timer);
      timer = settled();
    };
    document.addEventListener('pointerup', later);
    window.addEventListener('resize', later);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerup', later);
      window.removeEventListener('resize', later);
    };
  }, [stage, id, front?.maximized]);

  if (!prompts.length) return null;
  const actions = { back: pressEscape, spotlight: onSpotlight, apps: () => window.dispatchEvent(new Event(APPS_TOGGLE)) };

  return (
    <div ref={ref} className={`kp${covered ? ' is-covered' : ''}`} data-iw="key-prompts">
      {prompts.map(({ id: key, label, keys }) => {
        const content = (
          <>
            <span className="kp-label">{label}</span>
            {keys.map((k) => <kbd key={k} className="kp-key">{k}</kbd>)}
          </>
        );
        const run = actions[key];
        if (!run) return <span key={key} className="kp-item">{content}</span>;
        return (
          <button
            key={key}
            type="button"
            className="kp-item"
            tabIndex={-1} // the key itself is the keyboard's way
            // On press, and kept from the page: a panel would close at a press outside it, and
            // the Escape would then reach whatever is under it.
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (e.button === 0) run();
            }}
          >
            {content}
          </button>
        );
      })}
    </div>
  );
}
