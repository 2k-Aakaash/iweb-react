// The experiences iWeb ships with, in registration order (Settings lists them so): the holiday,
// then the season, then what the user switches on by hand.
//
// To add one (Spring, Diwali, …): write its definition beside these (data, checked by
// schema.js), add it here with its module's loader if it has decorations, and register any
// new effect it asks for with the effect registry. Nothing in the engine changes.
// docs/SEASONAL.md walks through it.

import { CHRISTMAS } from './christmas.js';
import { WINTER } from './winter.js';
import { MONSOON } from './monsoon.js';
import { WINTER_WONDERLAND } from './winterWonderland.js';

export const BUILT_IN_EXPERIENCES = [CHRISTMAS, WINTER, MONSOON, WINTER_WONDERLAND];

/** Registers them; `loaders`: { [id]: () => import(module) } for those with a module. */
export function registerExperiences(registry, loaders = {}) {
  for (const def of BUILT_IN_EXPERIENCES) registry.register(def, { load: loaders[def.id] ?? null });
}
