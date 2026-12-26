// Winter: the first of iWeb's seasons. Data only; the snow effect (libs/winter, the same snow
// Winter Wonderland and 3.5 had) draws it.
//
// It follows the user's regional calendar (regions.js): it's on whenever their region is in its
// winter, December to February in the Northern Hemisphere and India, June to August in the
// Southern Hemisphere, and never in the tropics, which have no winter. It's a base: a holiday
// (Christmas) composes over it, and when the holiday ends, Winter carries on.
//
// It comes gently: a few flakes on its first day, settling in over the first fortnight, and
// thinning in its last week. A holiday over it can bring the snow to its fullest (the level is
// the higher of the two).

import { SNOW_EFFECTS, SNOW_INTERACTIONS } from '../../winter/effectConfig.js';

export const WINTER = {
  id: 'winter',
  name: 'Winter',
  description: 'Snow falls and settles on your wallpaper through your winter months.',
  category: 'season',
  schedule: { type: 'season', season: 'winter' }, // every region's winter (its kind: regions.js)
  regions: ['all'], // a region without a winter never has it on
  phases: [
    { at: 0, level: 0.3 },
    { at: 14, level: 0.6 },
    { at: -8, level: 0.6 },
    { at: -1, level: 0.3 },
  ],
  effects: [...SNOW_EFFECTS],
  interactions: [...SNOW_INTERACTIONS],
  island: { icon: 'snowflake' }, // titled with its name; what the snow is doing says the rest
  visual: {},
  transitions: {
    enter: { type: 'fade', duration: 800, effectsDelay: 0, effectsDuration: 6000 },
    exit: { type: 'fade', duration: 800, decorationsDelay: 0, effectsDuration: 4000 },
  },
};
