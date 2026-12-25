// Christmas's own module: its decorations on the desktop. The snow is separate: it's an effect
// (libs/winter), shared with Winter Wonderland. The Seasonal Engine fetches this module only
// while Christmas is on, and gives it back when Christmas ends.
//
//   the lights along the top of the Dock (lights.js): colourful, warm white or off, as the
//   user chose (Christmas's `lights` option, handed over in config.settings)
//
// Nothing in iWeb's themes, appearance or accent changes. The page's html[data-season] is the
// engine's (engine.js), as are the greeting, the island's countdown and the snowman's Santa hat:
// they come from Christmas's data (libs/seasonal/experiences/christmas.js).

import { LIGHT_STYLES, createDockLights } from './lights.js';
import '../../../styles/seasonal-christmas.css';

/** The lights the user chose (Settings → Seasons), or Christmas's default. */
export function lightStyle(config) {
  const chosen = config?.settings?.lights;
  return LIGHT_STYLES.includes(chosen) ? chosen : 'colour';
}

function create({ config }) {
  // The same bulbs are lit first all season (this year's Christmas).
  const year = Number(String(config.occurrence || config.today || '').slice(0, 4)) || new Date().getFullYear();
  const lights = createDockLights({
    style: lightStyle(config),
    level: config.level,
    still: !config.animations, // the engine's: Animations off, or the system's Reduce Motion
    seed: year * 31 + 7,
  });
  return {
    lights,
    activate: ({ duration = 1200 } = {}) => lights.activate(duration),
    update(next) {
      lights.set({ style: lightStyle(next), level: next.level, still: !next.animations });
    },
    pause: () => lights.pause(),
    resume: () => lights.resume(),
    deactivate: ({ duration = 1600 } = {}) => lights.deactivate(duration),
    dispose: () => lights.dispose(),
  };
}

export default { create };
