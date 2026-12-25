// The snow as an effect of the Seasonal Engine: what the experiences that are on ask of it,
// turned into its engine's config. Pure (tested in winter.test.js); the engine itself is
// fetched only when an experience needs snow (components/winter/snowEffect.js).
//
// It draws these effects:
//   snowfall           the falling snow
//   snow-accumulation  snow settling on the wallpaper, the ground, the Dock and widgets
// and offers these interactions (each also needs its own switch in the snow's settings):
//   snow-parting       flakes part around the pointer
//   cursor-wind        moving the pointer stirs a breeze
//   snow-brushing      brushing past the Dock or a widget knocks its snow off
//   snowball-rolling   hold on the ground to make a snowball and roll it
//   snowman-building   stack snowballs into a snowman
//   snowball-throwing  drag back on the sky to throw one

export const SNOW_EFFECTS = ['snowfall', 'snow-accumulation'];
export const SNOW_INTERACTIONS = ['snow-parting', 'cursor-wind', 'snow-brushing', 'snowball-rolling', 'snowman-building', 'snowball-throwing'];

// What the snow needs from the shared frame budget (libs/seasonal/budget.js): the frames a
// second the falling snow is drawn at, at each quality level (quality.js's profiles use these),
// and the highest level Automatic may take it to (Ultra only when chosen).
export const SNOW_FRAME_RATES = Object.freeze({ low: 24, balanced: 30, high: 30, ultra: 60 });
export const SNOW_AUTO_CEILING = 'high';

const clamp01 = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 1));

/**
 * `context` (from the Seasonal Engine): { effects, interactions, visual, level, quality,
 * animations, settings (winter_settings) }.
 */
export function snowConfig({ effects = [], interactions = [], visual = {}, level = 1, quality = 'auto', animations = true, settings = {} }) {
  const has = (x) => interactions.includes(x);
  return {
    // Quality is the Seasonal Engine's (it's shared by every effect).
    settings: { ...settings, quality },
    accumulate: effects.includes('snow-accumulation'),
    allow: {
      parting: has('snow-parting'),
      wind: has('cursor-wind'),
      brushing: has('snow-brushing'),
      rolling: has('snowball-rolling'),
      snowman: has('snowman-building'),
      throwing: has('snowball-throwing'),
    },
    // How much of the snowfall falls: a holiday arriving starts gently and thickens.
    density: effects.includes('snowfall') ? 0.55 + 0.45 * clamp01(level) : 0,
    look: visual?.snowman ?? null,
    animations,
  };
}
