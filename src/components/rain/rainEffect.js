// The rain, as an effect of the Seasonal Engine (registered in libs/seasonal/index.js as the
// provider of 'rainfall', 'overcast', 'drops-on-glass' and 'distant-lightning'). This module and
// everything it imports (libs/rain: the drops, the weather, the renderer) is fetched only when an
// experience that's on asks for rain, and given back entirely when none does.
//
// Its lifecycle, as the Seasonal Engine runs it (libs/seasonal/units.js):
//   create      the rain starts with nothing showing
//   activate    it arrives: the sky darkens and the rain begins at the top and fills in
//   update      new config: the rain's own settings, how much of it falls, whether anything may
//               move
//   pause       the tab was hidden: nothing runs (resume carries on)
//   deactivate  no new drops start, those falling finish, the sky clears
//   dispose     its canvas and its WebGL context, sprites, listeners, timers, frames and its
//               seat in the frame budget all go

import { startRain } from '../../libs/rain/engine.js';
import '../../styles/rain.css';

const debug = () => import.meta.env.DEV && typeof window !== 'undefined';

function create({ config, services = {} }) {
  const engine = startRain(config, { presence: 0, budget: services.budget });
  if (debug()) window.__iwebRain = engine;
  return {
    engine,
    activate: ({ duration = 0 } = {}) => engine.show(duration),
    update: (next) => engine.update(next),
    pause: () => engine.suspend(),
    resume: () => engine.resume(),
    deactivate: ({ duration = 0 } = {}) => engine.hide(duration),
    dispose() {
      engine.dispose();
      if (debug() && window.__iwebRain === engine) delete window.__iwebRain;
    },
  };
}

export default { create };
