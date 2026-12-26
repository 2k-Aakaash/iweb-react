// Monsoon: iWeb's second season. Data only; the rain effect (libs/rain) draws it.
//
// It follows the user's regional calendar (regions.js): it's on whenever their region is in a
// season of the monsoon kind, whatever the region calls it:
//   India and South Asia   the monsoon, June to September (the national baseline)
//   Northern Tropics       the wet season, May to October
//   Southern Tropics       the wet season, November to April
//   Equatorial Monsoon     both monsoons: the north-east (December to February) and the
//                          south-west (May to September), never the inter-monsoon months
//   East Africa            the long rains (March to May) and the short rains (October to December)
// The Northern and Southern Hemispheres have no monsoon, so there it never comes by itself
// (Manual can still show it). Its dates are always the calendar's, never its own, and never the
// weather's.
//
// It's a base: a holiday composes over it (Christmas in a tropical December hangs its lights over
// the rain). It comes gently: lighter rain on its first days, settling in over the first ten,
// and easing over its last fortnight.

import { RAIN_EFFECTS } from '../../rain/effectConfig.js';

export const MONSOON = {
  id: 'monsoon',
  name: 'Monsoon',
  description: 'Rain falls over your wallpaper under a soft, overcast sky through your monsoon months.',
  category: 'season',
  schedule: { type: 'season', season: 'monsoon' }, // every region's monsoon (its kind: regions.js)
  regions: ['all'], // a region without a monsoon never has it on
  phases: [
    { at: 0, level: 0.4 },
    { at: 10, level: 0.75 },
    { at: -15, level: 0.75 },
    { at: -1, level: 0.45 },
  ],
  effects: [...RAIN_EFFECTS],
  island: { icon: 'rain' }, // titled with its name; what the rain is doing says the rest
  visual: {},
  transitions: {
    enter: { type: 'fade', duration: 800, effectsDelay: 0, effectsDuration: 6000 },
    exit: { type: 'fade', duration: 800, decorationsDelay: 0, effectsDuration: 4000 },
  },
};
