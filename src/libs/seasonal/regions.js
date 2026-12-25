// Regional seasonal calendars. Not everyone has the same seasons at the same time: winter in
// Sydney is June to August, much of India has a monsoon rather than a spring, and in the tropics
// the year is a wet season and a dry one. A region is data: its seasons, each an annual range,
// together covering every day of the year exactly once.
//
// These are calendar seasons, never the weather: Winter is the months a region calls winter,
// whatever today's forecast says.
//
// Christmas and other fixed holidays don't depend on any of this: a region only decides which
// season it is (and so which seasonal experiences fit), never whether a holiday is on.
//
// Which region the user is in (detectRegion) comes from what they've told iWeb: a country, or
// the Weather widget's place. A place is read by its country whenever that's known (the Weather
// lookups give it), so a country and the cities in it agree; only a few large countries have
// parts with another region's year, listed in ZONES. The map (PLACE_RULES and the latitude
// bands) is for a place whose country isn't known, and draws the same lines, roughly.

import { daysInMonth, fromDayNumber, dayNumber, occurrenceOn, nextOccurrence, sameDate } from './calendar.js';

const REGIONS = new Map();

const season = (id, name, start, end) => ({
  id,
  name,
  schedule: {
    type: 'annual',
    start: { month: Number(start.slice(0, 2)), day: Number(start.slice(3)) },
    end: { month: Number(end.slice(0, 2)), day: Number(end.slice(3)) },
  },
});

/**
 * Adds a regional calendar: { id, name, description?, seasons: [{ id, name, schedule: annual }] }.
 * The seasons must cover every day of the year once (29 February included). Throws if not.
 */
export function registerRegion(def) {
  const errors = checkRegion(def);
  if (errors.length) throw new Error(`Region “${def?.id}”: ${errors.join('; ')}`);
  if (REGIONS.has(def.id)) throw new Error(`A region called “${def.id}” is already registered.`);
  REGIONS.set(def.id, Object.freeze({ description: '', ...def, seasons: Object.freeze(def.seasons.map((s) => Object.freeze(s))) }));
}

/** What's wrong with a regional calendar (an empty list when it's fine). */
export function checkRegion(def) {
  if (!def || typeof def !== 'object') return ['a region must be an object'];
  const errors = [];
  if (typeof def.id !== 'string' || !/^[a-z][a-z0-9-]{1,30}$/.test(def.id)) errors.push('id must be lower-case letters, digits and hyphens');
  if (typeof def.name !== 'string' || !def.name) errors.push('name is required');
  if (!Array.isArray(def.seasons) || !def.seasons.length) return [...errors, 'seasons must be a list'];
  if (new Set(def.seasons.map((s) => s?.id)).size !== def.seasons.length) errors.push('each season needs its own id');
  // Every day of a leap year (2024), in exactly one season.
  const start = dayNumber({ y: 2024, m: 1, d: 1 });
  for (let n = start; n < start + 366; n += 1) {
    const date = fromDayNumber(n);
    const holders = def.seasons.filter((s) => s?.schedule?.type === 'annual' && occurrenceOn(s.schedule, date));
    if (holders.length !== 1) {
      errors.push(`${date.d}/${date.m} is in ${holders.length ? holders.map((s) => s.id).join(' and ') : 'no season'}`);
      break;
    }
  }
  return errors;
}

registerRegion({
  id: 'north',
  name: 'Northern Hemisphere',
  description: 'Winter from December to February, spring from March, summer from June, autumn from September.',
  seasons: [
    season('winter', 'Winter', '12-01', '02-29'),
    season('spring', 'Spring', '03-01', '05-31'),
    season('summer', 'Summer', '06-01', '08-31'),
    season('autumn', 'Autumn', '09-01', '11-30'),
  ],
});
registerRegion({
  id: 'south',
  name: 'Southern Hemisphere',
  description: 'Summer from December to February, autumn from March, winter from June, spring from September.',
  seasons: [
    season('summer', 'Summer', '12-01', '02-29'),
    season('autumn', 'Autumn', '03-01', '05-31'),
    season('winter', 'Winter', '06-01', '08-31'),
    season('spring', 'Spring', '09-01', '11-30'),
  ],
});
registerRegion({
  id: 'india',
  name: 'India and South Asia',
  description: 'Winter from December to February, summer from March, the monsoon from June to September, then the post-monsoon months. India, Pakistan, Nepal, Bhutan and Bangladesh.',
  seasons: [
    season('winter', 'Winter', '12-01', '02-29'),
    season('summer', 'Summer', '03-01', '05-31'),
    season('monsoon', 'Monsoon', '06-01', '09-30'),
    season('post-monsoon', 'Post-monsoon', '10-01', '11-30'),
  ],
});
registerRegion({
  id: 'tropical-north',
  name: 'Northern Tropics',
  description: 'The dry season from November to April, the wet season from May to October: Mexico, Central America and the Caribbean, West Africa, mainland South-east Asia and the Philippines.',
  seasons: [
    season('dry', 'Dry season', '11-01', '04-30'),
    season('wet', 'Wet season', '05-01', '10-31'),
  ],
});
registerRegion({
  id: 'tropical-south',
  name: 'Southern Tropics',
  description: 'The wet season from November to April, the dry season from May to October: Brazil, Indonesia, northern Australia, southern Africa’s tropics and the South Pacific.',
  seasons: [
    season('wet', 'Wet season', '11-01', '04-30'),
    season('dry', 'Dry season', '05-01', '10-31'),
  ],
});
registerRegion({
  id: 'equatorial',
  name: 'Equatorial Monsoon',
  description: 'The north-east monsoon from December to February, the south-west monsoon from May to September, and the inter-monsoon months between: Sri Lanka, the Maldives, Malaysia, Singapore and Brunei.',
  seasons: [
    season('northeast-monsoon', 'North-east monsoon', '12-01', '02-29'),
    season('first-inter-monsoon', 'Inter-monsoon', '03-01', '04-30'),
    season('southwest-monsoon', 'South-west monsoon', '05-01', '09-30'),
    season('second-inter-monsoon', 'Inter-monsoon', '10-01', '11-30'),
  ],
});
registerRegion({
  id: 'east-africa',
  name: 'East Africa',
  description: 'Two rainy seasons, the long rains from March to May and the short rains from October to December, with dry seasons between: Kenya, Uganda, Tanzania, Rwanda, Burundi and Somalia.',
  seasons: [
    season('hot-dry', 'Dry season', '01-01', '02-29'),
    season('long-rains', 'Long rains', '03-01', '05-31'),
    season('cool-dry', 'Cool dry season', '06-01', '09-30'),
    season('short-rains', 'Short rains', '10-01', '12-31'),
  ],
});

export const getRegion = (id) => REGIONS.get(id) || null;
export const listRegions = () => [...REGIONS.values()];

/** The season `region` is in on `date`: { id, name, start, end }, or null for an unknown region. */
export function seasonOn(regionId, date) {
  const region = REGIONS.get(regionId);
  if (!region) return null;
  for (const s of region.seasons) {
    const occ = occurrenceOn(s.schedule, date);
    if (occ) return { id: s.id, name: s.name, start: occ.start, end: occ.end };
  }
  return null;
}

/** The next time `region` enters `seasonId` after `date`: { start, end }, or null. */
export function nextSeason(regionId, seasonId, date) {
  const s = REGIONS.get(regionId)?.seasons.find((x) => x.id === seasonId);
  return s ? nextOccurrence(s.schedule, date) : null;
}

/** The context the calendar needs to evaluate `{ type: 'season' }` schedules in `regionId`. */
export function seasonContext(regionId) {
  return {
    season: (seasonId, date) => {
      const now = seasonOn(regionId, date);
      return now && now.id === seasonId ? { start: now.start, end: now.end } : null;
    },
    nextSeason: (seasonId, date) => nextSeason(regionId, seasonId, date),
  };
}

// ── Where the user is ───────────────────────────────────────────────────────────────────────

// Countries and territories by the seasons most of their people live with (ISO 3166-1
// alpha-2). Any not listed is 'north': most of the world's countries, and its temperate north.
const COUNTRY_REGIONS = {
  india: 'BD BT IN NP PK',
  equatorial: 'BN LK MV MY SG',
  'east-africa': 'BI KE RW SO TZ UG',
  south: 'AQ AR AU BV BW CL FK GS HM LS NF NZ PE PN PY SZ TF UY ZA',
  'tropical-south': 'AO AS BO BR CC CD CG CK CX EC FJ GA ID IO KI KM MG MU MW MZ NA NC NR NU PF PG RE SB SC SH ST TK TL TO TV VU WF WS YT ZM ZW',
  'tropical-north': 'AG AI AW BB BF BJ BL BQ BS BZ CF CI CM CO CR CU CV CW DJ DM DO ER ET FM GD GF GH GM GN GP GQ GT GU GW GY HN HT JM KH KN KY LA LC LR MF MH ML MM MP MQ MR MS MX NE NG NI PA PH PR PW SD SL SN SR SS SV SX TC TD TG TH TT VC VE VG VI VN',
};
const BY_COUNTRY = new Map(Object.entries(COUNTRY_REGIONS).flatMap(([region, codes]) => codes.split(' ').map((c) => [c, region])));
const countryCode = (code) => (typeof code === 'string' && /^[a-z]{2}$/i.test(code) ? code.toUpperCase() : '');

/** The region for a country code ('IN' → 'india'); 'north' for one not listed; null if not a code. */
export function regionForCountry(code) {
  const c = countryCode(code);
  return c ? BY_COUNTRY.get(c) || 'north' : null;
}

const TROPIC = 23.44;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const box = ([south, north, west, east]) => (lat, lon) => lat >= south && lat <= north && lon >= west && lon <= east;
/** Whether a place is inside an outline of [longitude, latitude] points. */
function inPolygon(points) {
  return (lat, lon) => {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
      const [xi, yi] = points[i];
      const [xj, yj] = points[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
}

// Outlines, [longitude, latitude], used by PLACE_RULES (and so by ZONES, through regionAt).
// They're rough on purpose: a few kilometres either side of a border doesn't matter, as a place
// whose country is known goes by the country first.

// India and South Asia: Pakistan, India, Nepal, Bhutan and Bangladesh, from the Iranian and
// Afghan borders to Myanmar's, south of the Himalaya's crest (Ladakh and Arunachal included,
// Tibet's Chumbi valley not). Sri Lanka and the Maldives are checked first; the Andaman and
// Nicobar Islands have their own box, so the Bay of Bengal edge stays west of the Coco Islands.
const SOUTH_ASIA = inPolygon([
  [61.55, 24.6], [61.62, 25.15], [61.75, 25.7], [61.9, 26.2], [62.3, 26.5], [63.2, 27.1], [62.85, 27.35],
  [62.85, 28.2], [61.9, 28.6], [61.53, 29.0], [60.87, 29.86], [62.5, 29.45], [64.3, 29.55], [66.25, 29.85],
  [66.38, 30.9], [66.7, 31.2], [67.3, 31.35], [67.8, 31.55], [68.2, 31.8], [68.8, 31.62], [69.3, 31.9],
  [69.5, 32.6], [69.9, 33.05], [70.1, 33.25], [69.85, 33.6], [69.85, 33.95], [70.3, 34.02], [70.8, 34.03],
  [71.08, 34.1], [71.1, 34.45], [71.45, 34.9], [71.6, 35.4], [71.4, 35.8], [71.6, 36.45], [72.5, 36.85],
  [73.3, 36.9], [74.5, 37.05], [75.4, 36.95], [76.0, 36.4], [77.0, 35.7], [77.8, 35.5], [78.3, 34.7],
  [78.75, 34.0], [79.0, 33.4], [79.55, 32.65], [78.9, 32.3], [78.75, 31.8], [79.1, 31.3], [79.4, 30.95],
  [80.25, 30.5], [80.95, 30.25], [81.3, 30.1], [82.1, 30.35], [82.6, 29.95], [83.5, 29.3], [83.9, 29.33],
  [84.2, 29.2], [84.8, 28.6], [85.2, 28.3], [85.7, 28.3], [85.95, 27.92], [86.9, 27.97], [87.8, 27.9],
  [88.15, 27.85], [88.6, 28.1], [88.85, 27.9], [88.83, 27.38], [89.0, 27.25], [89.3, 27.8], [89.6, 28.2],
  [90.3, 28.3], [91.1, 28.0], [91.65, 27.85], [92.0, 27.75], [92.6, 27.9], [93.3, 28.2], [94.2, 28.9],
  [94.6, 29.2], [95.0, 29.15], [95.4, 29.05], [96.1, 29.35], [96.6, 28.8], [97.3, 28.25], [97.4, 28.2],
  [96.6, 27.3], [96.15, 27.25], [95.2, 26.6], [94.65, 25.5], [94.33, 24.25], [94.25, 24.12], [93.75, 23.9], [93.42, 23.5],
  [93.38, 23.0], [93.2, 22.3], [92.6, 21.95], [92.6, 21.6], [92.35, 21.2], [92.33, 20.75], [92.4, 20.5],
  [92.0, 15.0], [92.0, 6.0], [71.5, 6.0], [71.5, 12.0], [68.5, 21.0],
]);
const ANDAMAN_NICOBAR = box([6.4, 13.9, 92.1, 94.0]);

// The Malay Peninsula south of the Thai border, and Singapore (not Sumatra across the Strait
// of Malacca, nor Batam and Bintan across the Singapore Strait).
const MALAY_PENINSULA = inPolygon([
  [99.6, 6.5], [100.1, 6.47], [100.2, 6.7], [100.35, 6.55], [100.8, 6.45], [100.95, 5.85], [101.05, 5.65], [101.25, 5.75],
  [101.6, 5.85], [101.95, 6.0], [102.1, 6.22], [102.4, 6.4], [104.5, 4.0], [104.6, 1.6], [104.3, 1.32],
  [104.05, 1.22], [103.85, 1.16], [103.6, 1.2], [103.35, 1.3], [102.1, 2.1], [101.2, 2.85], [100.6, 3.6],
  [100.2, 4.3], [99.9, 5.3], [99.5, 6.2],
]);
// Sarawak, Brunei and Sabah: northern Borneo, not Kalimantan or the Sulu islands.
const NORTH_BORNEO = inPolygon([
  [109.5, 2.2], [109.65, 2.08], [109.6, 1.6], [109.9, 1.4], [110.5, 0.9], [111.2, 0.95], [111.8, 1.05],
  [112.4, 1.5], [113.0, 1.4], [114.0, 1.5], [114.6, 2.4], [115.2, 2.9], [115.6, 3.5], [115.8, 4.2],
  [116.5, 4.35], [117.6, 4.17], [118.6, 4.17], [118.9, 4.4], [119.3, 5.2], [117.5, 7.4], [116.6, 7.4],
  [115.5, 5.6], [113.8, 4.7], [111.0, 3.0],
]);
// Kenya, Uganda, Rwanda, Burundi, Somalia and Tanzania down to 7°S, with the far east of the
// Congo (its west edge is 28.8°E): not South Sudan, Ethiopia (the Ogaden) or Djibouti.
const EAST_AFRICA = inPolygon([
  [28.8, -7.0], [28.8, 3.8], [30.85, 3.5], [31.5, 3.8], [32.0, 3.6], [33.0, 3.75], [33.5, 3.75],
  [34.0, 4.2], [34.4, 4.62], [35.9, 4.62], [36.9, 4.45], [38.1, 3.6], [39.06, 3.545], [40.0, 3.95],
  [40.76, 4.28], [41.2, 3.95], [41.9, 3.98], [42.1, 4.2], [43.0, 4.6], [44.0, 4.95], [45.0, 5.0],
  [45.6, 5.6], [46.2, 6.3], [46.5, 6.5], [47.0, 7.0], [48.0, 8.0], [47.0, 8.0], [46.0, 8.0], [45.0, 8.45], [44.0, 9.0],
  [43.3, 9.45], [43.0, 9.9], [42.9, 10.98], [43.25, 11.47], [43.3, 11.6], [51.5, 12.0], [52.0, -7.0],
]);
// Arabia within the tropics, the Red Sea's middle its west edge (not Eritrea's coast).
const TROPICAL_ARABIA = inPolygon([
  [43.6, 12.0], [43.05, 12.4], [42.9, 13.3], [41.5, 15.5], [40.9, 16.0], [40.0, 18.0], [38.8, 20.0],
  [38.0, 22.0], [37.5, 23.44], [60.0, 23.44], [60.0, 12.0],
]);
// Northern Myanmar beyond the tropic (Kachin): India's side is checked first.
const NORTH_MYANMAR = inPolygon([
  [93.0, 23.44], [93.0, 26.0], [96.0, 28.5], [97.35, 28.2], [98.6, 27.6], [98.7, 26.0], [98.25, 25.3],
  [97.7, 24.8], [97.55, 24.2], [97.85, 24.03], [98.2, 24.12], [98.45, 24.15], [98.7, 23.95], [98.9, 23.44],
]);
// Coastal Peru, Tumbes to Tacna: the desert west of the Andes, with a temperate year.
const PERU_COAST = inPolygon([
  [-80.3, -3.45], [-80.1, -3.9], [-80.2, -4.5], [-79.9, -5.3], [-79.4, -6.3], [-79.1, -7.2], [-78.6, -8.0],
  [-78.2, -9.0], [-77.7, -10.0], [-77.1, -11.0], [-76.6, -11.9], [-76.4, -12.5], [-75.9, -13.2],
  [-75.5, -13.9], [-75.0, -14.6], [-74.3, -15.3], [-72.8, -16.0], [-72.0, -16.6], [-71.2, -16.9],
  [-70.6, -17.3], [-69.9, -17.8], [-70.35, -18.35], [-71.5, -18.4], [-73.0, -17.4], [-76.6, -14.4],
  [-77.6, -12.4], [-79.6, -8.9], [-80.6, -7.0], [-81.6, -5.6], [-81.6, -4.0], [-80.9, -3.3],
]);
// Northern Chile within the tropics: the Atacama, with a temperate year (not Bolivia's Altiplano).
const NORTH_CHILE = inPolygon([
  [-70.4, -18.35], [-69.5, -17.5], [-69.0, -18.3], [-68.6, -19.4], [-68.4, -20.0], [-68.1, -21.3],
  [-67.85, -22.0], [-67.85, -22.85], [-67.2, -22.85], [-67.3, -23.44], [-71.5, -23.44], [-71.5, -18.35],
]);
// Ecuador north of the equator (Ibarra, Esmeraldas, Tulcán), not Colombia's south.
const NORTH_ECUADOR = inPolygon([
  [-80.3, -0.01], [-80.3, 1.0], [-79.2, 1.6], [-78.85, 1.47], [-78.3, 1.18], [-77.95, 0.9], [-77.68, 0.81],
  [-77.2, 0.42], [-76.5, 0.27], [-75.6, 0.05], [-75.25, -0.01],
]);
// Brazil's south-east just beyond the tropic (São Paulo), with the tropics' wet summers.
const SAO_PAULO = box([-24.5, -15.0, -53.0, -39.0]);
// China's subtropical south coast, Hong Kong, Macau and southern Taiwan: a temperate year.
const SOUTH_CHINA_COAST = box([21.5, 23.44, 108.0, 122.0]);

// Places whose seasons aren't their latitude band's, first match wins. Boxes are
// [south, north, west, east].
const PLACE_RULES = [
  // The equatorial monsoon: Sri Lanka, the Maldives, the Malay Peninsula and Singapore, and
  // northern Borneo (Sarawak, Brunei, Sabah).
  { region: 'equatorial', test: box([5.8, 9.9, 79.5, 82.0]) },
  { region: 'equatorial', test: box([-0.8, 7.2, 72.5, 73.9]) },
  { region: 'equatorial', test: MALAY_PENINSULA },
  { region: 'equatorial', test: NORTH_BORNEO },
  // Indonesia north of the equator keeps the country's wet season from November (Sumatra, the
  // Riau and Natuna Islands, Kalimantan, Sulawesi, Halmahera, Sangihe and Talaud).
  { region: 'tropical-south', test: box([0, 5.9, 95.0, 100.6]) },
  { region: 'tropical-south', test: box([0, 2.2, 100.6, 104.9]) },
  { region: 'tropical-south', test: box([1.5, 4.9, 105.5, 109.0]) },
  { region: 'tropical-south', test: box([0, 4.4, 108.8, 118.5]) },
  { region: 'tropical-south', test: box([0, 2.0, 118.8, 125.6]) },
  { region: 'tropical-south', test: box([0, 2.7, 125.6, 129.0]) },
  { region: 'tropical-south', test: box([2.0, 4.85, 124.8, 127.3]) },
  // East Africa's two rainy seasons.
  { region: 'east-africa', test: EAST_AFRICA },
  { region: 'india', test: SOUTH_ASIA },
  { region: 'india', test: ANDAMAN_NICOBAR },
  // Within the tropics, but with a temperate year (desert, or the subtropical coast of China):
  // Arabia, Egypt's and Algeria's far south, Hawaii, southern China, Hong Kong and southern Taiwan.
  { region: 'north', test: TROPICAL_ARABIA },
  { region: 'north', test: box([22.0, 23.44, 24.7, 37.0]) },
  { region: 'north', test: box([21.5, 23.44, 3.0, 9.5]) },
  { region: 'north', test: box([18.5, 22.5, -161.0, -154.0]) },
  { region: 'north', test: SOUTH_CHINA_COAST },
  // Beyond the tropic, but with the tropics' wet and dry seasons: the Bahamas and Kachin.
  { region: 'tropical-north', test: box([23.44, 27.3, -79.3, -72.7]) },
  { region: 'tropical-north', test: NORTH_MYANMAR },
  // Coastal Peru and the Atacama: desert, with a temperate year.
  { region: 'south', test: PERU_COAST },
  { region: 'south', test: NORTH_CHILE },
  { region: 'tropical-south', test: SAO_PAULO },
  // North of the equator, with the south's wet season: Ecuador's north, Kiribati (the Gilbert
  // and Line Islands).
  { region: 'tropical-south', test: NORTH_ECUADOR },
  { region: 'tropical-south', test: box([-3.0, 3.5, 172.0, 177.0]) },
  { region: 'tropical-south', test: box([-5.0, 4.8, -161.0, -150.0]) },
  // Mainland Equatorial Guinea keeps the north's seasons; just north of the equator around it,
  // dry from June to September like the south: Gabon, Congo and São Tomé.
  { region: 'tropical-north', test: box([1.0, 2.35, 9.3, 11.34]) },
  { region: 'tropical-south', test: box([-6.0, 2.25, 6.0, 19.0]) },
];

/** The region for a place whose country isn't known: PLACE_RULES, then its latitude. */
export function regionAt(latitude, longitude) {
  if (!finite(latitude) || Math.abs(latitude) > 90) return null;
  if (finite(longitude)) {
    for (const rule of PLACE_RULES) if (rule.test(latitude, longitude)) return rule.region;
  }
  if (latitude > TROPIC) return 'north';
  if (latitude < -TROPIC) return 'south';
  return latitude >= 0 ? 'tropical-north' : 'tropical-south';
}

// The other regions a country's places can have, for the countries that cross a line between
// two (which one a place has, the map says: regionAt). Everywhere else in them, and in every
// other country, a place has its country's region.
const ZONES = {
  AU: ['tropical-south'], // the tropical north (Darwin, Cairns)
  BR: ['south', 'tropical-north'], // the south beyond São Paulo; Roraima and Amapá, north of the equator
  CN: ['tropical-north'], // Hainan and southern Yunnan
  MX: ['north'], // north of the tropic (Monterrey, Chihuahua, Tijuana)
  PE: ['tropical-south'], // the Andes and the Amazon, off the coast
  TZ: ['tropical-south'], // the south and west, with one rainy season (Mbeya, Songea)
  CD: ['east-africa', 'tropical-north'], // the Kivu and Ituri highlands; the north, north of the equator
  CO: ['tropical-south'], // the Amazon south of the equator (Leticia)
  CG: ['tropical-north'], // the far north (Bétou), with the north's dry season from December
  // North of the Tropic of Capricorn: wet summers and dry winters, like their neighbours there.
  AR: ['tropical-south'],
  BW: ['tropical-south'],
  PY: ['tropical-south'],
  ZA: ['tropical-south'],
  // South of it: the temperate south's year.
  MG: ['south'],
  MZ: ['south'],
  NA: ['south'],
};

// Where a country's own region applies, for the countries with territories in other regions.
// Some lookups give a territory its country's code (OpenStreetMap can give 'FR' for Réunion,
// 'US' for Puerto Rico), so a place of theirs outside this goes by the map.
const HOME = {
  AU: box([-44.0, -9.0, 112.5, 154.0]),
  DK: box([54.5, 57.8, 8.0, 15.3]),
  FR: box([41.3, 51.2, -5.3, 9.7]),
  GB: box([49.8, 61.0, -8.7, 1.9]),
  NL: box([50.7, 53.7, 3.3, 7.3]),
  NO: box([57.9, 71.3, 4.4, 31.3]),
  NZ: box([-47.5, -34.0, 166.0, 179.0]),
  // The lower 48 and Alaska, the Aleutians on both sides of 180°.
  US: (lat, lon) => box([24.3, 49.5, -125.0, -66.8])(lat, lon) || box([51.0, 71.5, -180.0, -129.5])(lat, lon) || box([51.0, 53.1, 172.0, 180.0])(lat, lon),
};

/**
 * The regional calendar to use, from what the user has already told iWeb. It never asks the
 * browser (no location permission), and it never guesses from the language or the time zone,
 * which don't say where someone is. `signals`:
 *   country    a country: one the user chose, or the Weather place's own (ISO 3166: 'IN')
 *   latitude, longitude   a place the user's Weather widget shows
 * A place with its country has the country's region, or one of its ZONES where the map puts it
 * there; one of the country's territories elsewhere (outside HOME), or a place without a
 * country, goes by the map (regionAt). Returns null when there's nothing to go on.
 */
export function detectRegion({ country, latitude, longitude } = {}) {
  const code = countryCode(country);
  if (!code) return regionAt(latitude, longitude);
  const own = regionForCountry(code);
  if (!finite(latitude) || Math.abs(latitude) > 90 || !finite(longitude)) return own;
  const mapped = regionAt(latitude, longitude);
  if (HOME[code] && !HOME[code](latitude, longitude)) return mapped;
  return ZONES[code]?.includes(mapped) ? mapped : own;
}

/** Whether two dates fall in the same season of a region (the same occurrence of it). */
export function sameSeason(regionId, a, b) {
  const sa = seasonOn(regionId, a);
  const sb = seasonOn(regionId, b);
  return Boolean(sa && sb && sa.id === sb.id && sameDate(sa.start, sb.start));
}

export { daysInMonth };
