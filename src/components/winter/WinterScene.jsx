import { useEffect, useRef } from 'react';
import { startWinter } from '../../libs/winter/engine';
import WinterControls from './WinterControls';
import '../../styles/winter.css';

// The running winter scene: starts the engine when mounted, passes it new settings, and
// disposes of it when unmounted (Winter Wonderland turned off). The engine draws on its own
// canvases outside React; React renders only the controls.

export default function WinterScene({ settings }) {
  const engine = useRef(null);
  const first = useRef(settings);

  useEffect(() => {
    const e = startWinter(first.current);
    engine.current = e;
    if (import.meta.env.DEV) window.__iwebWinter = e;
    return () => {
      e.dispose();
      engine.current = null;
      if (import.meta.env.DEV) delete window.__iwebWinter;
    };
  }, []);

  useEffect(() => {
    engine.current?.update(settings);
  }, [settings]);

  return <WinterControls settings={settings} />;
}
