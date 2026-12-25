// Winter Wonderland: snow on the wallpaper whenever the user wants it, not only at Christmas
// (the feature iWeb 3.5 introduced, now an experience like any other). It has no calendar: it's
// on while the user has it switched on (its switch is Winter Wonderland's own setting,
// winter_settings.enabled, kept from 3.5). As a base experience, a holiday composes on top of
// it: with snow all winter, Christmas still brings its lights and its Santa hat.

export const WINTER_WONDERLAND = {
  id: 'winter-wonderland',
  name: 'Winter Wonderland',
  description: 'Snow on your wallpaper any time of year.',
  category: 'ambient',
  schedule: { type: 'manual' },
  effects: ['snowfall', 'snow-accumulation'],
  interactions: ['snow-parting', 'cursor-wind', 'snow-brushing', 'snowball-rolling', 'snowman-building', 'snowball-throwing'],
  island: { icon: 'snowflake' }, // titled with its name; what the snow is doing says the rest
  visual: {},
  transitions: {
    enter: { type: 'fade', duration: 800, effectsDelay: 0, effectsDuration: 3500 },
    exit: { type: 'fade', duration: 800, decorationsDelay: 0, effectsDuration: 2400 },
  },
};
