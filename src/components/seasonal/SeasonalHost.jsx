import { useEffect } from 'react';
import { seasonal, startSeasonal, useSeasonal } from '../../libs/seasonal';

// The Seasonal Engine's place in iWeb (libs/seasonal). It starts the engine once the desktop
// has had its first quiet moment, so iWeb's start is never slower for it. With nothing seasonal
// on, starting fetches and runs nothing: no effect's code, no canvas, no WebGL context, no frame.
// The engine runs the rest outside React: effects draw on their own canvases, and decorations
// are their own elements.
//
// Here React renders only each running unit's overlay, if it has one: the snow's is the
// snowman's dress row (components/winter/WinterControls.jsx).

const whenIdle = (fn) => {
  if (window.requestIdleCallback) {
    const id = window.requestIdleCallback(fn, { timeout: 1500 });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(fn, 600);
  return () => clearTimeout(id);
};

export default function SeasonalHost() {
  const state = useSeasonal();
  useEffect(() => whenIdle(() => {
    startSeasonal(); // idempotent
  }), []);
  const overlays = [];
  for (const [id, unitState] of Object.entries(state?.units || {})) {
    if (unitState !== 'entering' && unitState !== 'active') continue;
    const Overlay = seasonal.instance(id)?.Overlay;
    if (Overlay) overlays.push(<Overlay key={id} />);
  }
  return overlays;
}
