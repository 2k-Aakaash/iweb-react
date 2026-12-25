// The snow, as an effect of the Seasonal Engine (registered in libs/seasonal/index.js as the
// provider of 'snowfall' and 'snow-accumulation'). This module and everything it imports (the
// engine, its physics, renderer and controls) is fetched only when an experience that's on asks
// for snow, and given back entirely when none does.
//
// The engine's lifecycle, as the Seasonal Engine runs it (libs/seasonal/units.js):
//   create      the engine starts with nothing showing and nothing to touch
//   activate    the snow arrives (the snowfall builds up flake by flake); only once it's all
//               there does it settle, and can it be touched
//   update      new config: the snow's own settings, the experiences' interactions, density
//               and look (a Santa hat at Christmas), and whether anything may move
//   pause       the tab was hidden: nothing runs (resume carries on)
//   deactivate  it stops settling and can't be touched (a held snowball is let go safely), then
//               the snowfall dies away and the lying snow fades
//   dispose     the WebGL context, canvases, listeners, observers, timers and frames go. The
//               snowman and the lying snow are saved first (libs/winter/prefs.js: worldPref),
//               so they're still there the next time snow falls.

import { startWinter } from '../../libs/winter/engine.js';
import WinterControls from './WinterControls.jsx';
import '../../styles/winter.css';

function create({ config, services = {} }) {
  let cfg = config;
  let entered = false;
  const engine = startWinter(cfg.settings, {
    presence: 0,
    interactive: false,
    accumulate: false,
    density: cfg.density,
    allow: cfg.allow,
    look: cfg.look,
    still: !cfg.animations,
    budget: services.budget, // its quality: a seat in the Seasonal Engine's shared frame budget
  });
  if (import.meta.env.DEV) window.__iwebWinter = engine;

  return {
    // What SeasonalHost renders while the snow is on: the snowman's dress row, and the stage's
    // announcements for screen readers.
    Overlay: WinterControls,
    engine,
    async activate({ duration = 0 } = {}) {
      await engine.show(duration);
      entered = true;
      engine.setInteractive(true);
      engine.setAccumulate(cfg.accumulate);
    },
    update(next) {
      cfg = next;
      engine.update(next.settings);
      engine.setLook(next.look);
      engine.setStill(!next.animations);
      engine.setAllow(next.allow);
      engine.setDensity(next.density);
      if (entered) engine.setAccumulate(next.accumulate);
    },
    pause: () => engine.suspend(),
    resume: () => engine.resume(),
    async deactivate({ duration = 0 } = {}) {
      entered = false;
      engine.setInteractive(false);
      engine.setAccumulate(false);
      await engine.hide(duration);
    },
    dispose() {
      engine.dispose();
      if (import.meta.env.DEV && window.__iwebWinter === engine) delete window.__iwebWinter;
    },
  };
}

export default { create };
