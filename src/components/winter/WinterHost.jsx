import { Suspense, lazy, useEffect, useState } from 'react';
import { usePref } from '../../libs/prefs/storedPref';
import { winterPref } from '../../libs/winter/prefs';

// Winter Wonderland's place in iWeb. All of it that loads with the page is this and one setting:
// the scene (its engine, physics, renderer and controls) is fetched only when Winter
// Wonderland is on, and once the desktop has had its first quiet moment, so it never slows
// iWeb's start. Turned off, the scene unmounts and gives everything back (engine.js: dispose).

const WinterScene = lazy(() => import('./WinterScene').catch((err) => {
  console.warn('[winter] The scene couldn’t be loaded:', err);
  return { default: () => null };
}));

const whenIdle = (fn) => {
  if (window.requestIdleCallback) {
    const id = window.requestIdleCallback(fn, { timeout: 1500 });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(fn, 600);
  return () => clearTimeout(id);
};

export default function WinterHost() {
  const settings = usePref(winterPref);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!settings.enabled || ready) return undefined;
    return whenIdle(() => setReady(true));
  }, [settings.enabled, ready]);
  if (!settings.enabled || !ready) return null;
  return (
    <Suspense fallback={null}>
      <WinterScene settings={settings} />
    </Suspense>
  );
}
