// Christmas: a holiday, laid over whatever season it is. Data only; the engine reads it, and its
// module (components/seasonal/christmas) hangs its lights.
//
// It brings no snow of its own: the snow is Winter's (experiences/winter.js), so Christmas in the
// Northern Hemisphere or India comes with snow, and in the Southern Hemisphere's summer or the
// tropics it doesn't. Where there's snow, the snowman wears its Santa hat (`visual.snowman`).
//
// It arrives on 15 December, a little more of it each day (more of the Dock's lights lit, and,
// over Winter, the snow a little thicker) until Christmas Eve, when it's all there; stays so for
// Christmas Day; fades on the 26th; and is gone on the 27th, to come back next December by
// itself. Winter, if it's on, carries on.

export const CHRISTMAS = {
  id: 'christmas',
  name: 'Christmas',
  description: 'Lights on the Dock, a countdown and greetings, and the snowman’s Santa hat wherever it’s snowing, from 15 to 26 December.',
  category: 'holiday',
  schedule: { type: 'annual', start: { month: 12, day: 15 }, end: { month: 12, day: 26 } },
  phases: [
    { at: '12-15', level: 0.4 },
    { at: '12-24', level: 1 },
    { at: '12-25', level: 1 },
    { at: '12-26', level: 0.5 },
  ],
  regions: ['all'], // a fixed holiday: the same date whatever the user's seasons
  // Its named days: the island says the day's name, the greeting above the clock its greeting.
  days: [
    { at: '12-24', name: 'Christmas Eve', greeting: 'Happy Christmas Eve' },
    { at: '12-25', name: 'Christmas Day', greeting: 'Merry Christmas' },
  ],
  // Until Christmas Eve the island counts the days to Christmas Day.
  island: { title: 'Christmas', icon: 'snowflake', countdown: '12-25' },
  options: [
    {
      id: 'lights', // the lights along the Dock (its module: components/seasonal/christmas)
      label: 'Lights on the Dock',
      type: 'select',
      choices: [
        { value: 'colour', label: 'Colourful' },
        { value: 'warm', label: 'Warm White' },
        { value: 'off', label: 'Off' },
      ],
      default: 'colour',
    },
  ],
  // For the snow, when the season brings it: the snowman's Santa hat.
  visual: {
    snowman: { hat: 'santa', dress: ['eyes', 'nose', 'mouth', 'arms', 'hat'] },
  },
  soundscape: {
    scene: 'fireside', // Atmosphere's Fireside scene (libs/ambience/scenes.js)
    title: 'Christmas by the fire',
    body: 'Play Atmosphere’s Fireside scene for Christmas.',
  },
  transitions: {
    enter: { type: 'fade', duration: 1200, effectsDelay: 700, effectsDuration: 4500 },
    exit: { type: 'fade', duration: 1600, decorationsDelay: 2200, effectsDuration: 2600 },
  },
};
