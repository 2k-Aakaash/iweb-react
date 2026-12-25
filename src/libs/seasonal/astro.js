// Moon phases and solstices, for date rules whose festivals follow the sky (calendar.js).
//
// Many festivals are kept by a lunar or lunisolar calendar: Diwali at a new moon, Holi and
// Vesak at a full moon, Lunar New Year at the second new moon after the December solstice. A
// published table (tableRule) covers only the years it lists; these give the astronomical
// events for any year, so a rule can compute its dates without a network and without a table
// running out.
//
// From Jean Meeus, Astronomical Algorithms (2nd ed.): chapter 49 (phases of the Moon, to within
// a minute or so of the true instant for years near 2000) and chapter 27 (equinoxes and
// solstices, to within a minute between the years 1000 and 3000). Their times are in dynamical
// time; ΔT (from NASA's polynomial fits) turns them into universal time.
//
// What this can't do on its own: say which DAY a festival falls on. That depends on the
// festival's own rules (the Hindu calendar's tithi at sunrise or at sunset, the Chinese
// calendar's leap months, a crescent being sighted), and on the time zone those rules are kept
// in. An instant within a few minutes of midnight there can land on either day. A rule built on
// these must say it's 'approximate' unless its own tests show otherwise (see calendar.js).
//
// Nothing imports this until a date rule needs it, so it adds nothing to iWeb's bundle until
// then.

import { fromDayNumber } from './calendar.js';

const RAD = Math.PI / 180;
const sin = (deg) => Math.sin(deg * RAD);
const cos = (deg) => Math.cos(deg * RAD);
const UNIX_EPOCH_JD = 2440587.5; // 1970-01-01 00:00 UT

/** ΔT, dynamical time minus universal time, in seconds, for a (decimal) year. */
export function deltaT(year) {
  if (year >= 2005 && year < 2050) {
    const t = year - 2000;
    return 62.92 + 0.32217 * t + 0.005589 * t * t;
  }
  if (year >= 2050 && year < 2150) return -20 + 32 * ((year - 1820) / 100) ** 2 - 0.5628 * (2150 - year);
  if (year >= 1986 && year < 2005) {
    const t = year - 2000;
    return 63.86 + 0.3345 * t - 0.060374 * t ** 2 + 0.0017275 * t ** 3 + 0.000651814 * t ** 4 + 0.00002373599 * t ** 5;
  }
  if (year >= 1961 && year < 1986) {
    const t = year - 1975;
    return 45.45 + 1.067 * t - (t * t) / 260 - (t * t * t) / 718;
  }
  return -20 + 32 * ((year - 1820) / 100) ** 2; // the long-term parabola
}

const yearOfJD = (jd) => 2000 + (jd - 2451545.0) / 365.25;
/** A Julian Ephemeris Day (dynamical time) as a Julian Day in universal time. */
const toUT = (jde) => jde - deltaT(yearOfJD(jde)) / 86400;

/** The Julian Day (universal time) of an instant, and back. */
export const julianDay = (date) => date.getTime() / 86400000 + UNIX_EPOCH_JD;
export const instantOf = (jd) => new Date(Math.round((jd - UNIX_EPOCH_JD) * 86400000));

/**
 * The calendar date at a Julian Day (universal time) in a time zone `offsetHours` from UTC (a
 * fixed offset: festivals are kept in their own country's time, not the user's): { y, m, d }.
 */
export const dateAt = (jd, offsetHours = 0) => fromDayNumber(Math.floor(jd - UNIX_EPOCH_JD + offsetHours / 24));

// ── Phases of the Moon (Meeus, chapter 49) ──────────────────────────────────────────────────

// Periodic terms: [coefficient, power of E, multiples of M, M′, F, Ω]. New and full moons
// differ only in the first few coefficients.
const MOON_TERMS = {
  new: [
    [-0.4072, 0, 0, 1, 0, 0], [0.17241, 1, 1, 0, 0, 0], [0.01608, 0, 0, 2, 0, 0], [0.01039, 0, 0, 0, 2, 0],
    [0.00739, 1, -1, 1, 0, 0], [-0.00514, 1, 1, 1, 0, 0], [0.00208, 2, 2, 0, 0, 0],
  ],
  full: [
    [-0.40614, 0, 0, 1, 0, 0], [0.17302, 1, 1, 0, 0, 0], [0.01614, 0, 0, 2, 0, 0], [0.01043, 0, 0, 0, 2, 0],
    [0.00734, 1, -1, 1, 0, 0], [-0.00515, 1, 1, 1, 0, 0], [0.00209, 2, 2, 0, 0, 0],
  ],
};
// The rest are shared by new and full moons.
const MOON_SHARED = [
  [-0.00111, 0, 0, 1, -2, 0], [-0.00057, 0, 0, 1, 2, 0], [0.00056, 1, 1, 2, 0, 0], [-0.00042, 0, 0, 3, 0, 0],
  [0.00042, 1, 1, 0, 2, 0], [0.00038, 1, 1, 0, -2, 0], [-0.00024, 1, -1, 2, 0, 0], [-0.00017, 0, 0, 0, 0, 1],
  [-0.00007, 0, 2, 1, 0, 0], [0.00004, 0, 0, 2, -2, 0], [0.00004, 0, 3, 0, 0, 0], [0.00003, 0, 1, 1, -2, 0],
  [0.00003, 0, 0, 2, 2, 0], [-0.00003, 0, 1, 1, 2, 0], [0.00003, 0, -1, 1, 2, 0], [-0.00002, 0, -1, 1, -2, 0],
  [-0.00002, 0, 1, 3, 0, 0], [0.00002, 0, 0, 4, 0, 0],
];
// The planetary arguments A1–A14: [coefficient, constant, per lunation].
const PLANETARY = [
  [0.000325, 299.77, 0.107408], [0.000165, 251.88, 0.016321], [0.000164, 251.83, 26.651886],
  [0.000126, 349.42, 36.412478], [0.00011, 84.66, 18.206239], [0.000062, 141.74, 53.303771],
  [0.00006, 207.14, 2.453732], [0.000056, 154.84, 7.30686], [0.000047, 34.52, 27.261239],
  [0.000042, 207.19, 0.121824], [0.00004, 291.34, 1.844379], [0.000037, 161.72, 24.198154],
  [0.000035, 239.56, 25.513099], [0.000023, 331.55, 3.592518],
];

/**
 * The Julian Ephemeris Day (dynamical time) of lunation `k`'s new moon (k a whole number, 0 for
 * the new moon of 6 January 2000) or, with phase 'full', the full moon after it.
 */
export function moonPhaseJDE(k, phase = 'new') {
  const kk = phase === 'full' ? k + 0.5 : k;
  const T = kk / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const T4 = T3 * T;
  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  const M = 2.5534 + 29.1053567 * kk - 0.0000014 * T2 - 0.00000011 * T3;
  const Mp = 201.5643 + 385.81693528 * kk + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4;
  const F = 160.7108 + 390.67050284 * kk - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4;
  const Om = 124.7746 - 1.56375588 * kk + 0.0020672 * T2 + 0.00000215 * T3;
  let jde = 2451550.09766 + 29.530588861 * kk + 0.00015437 * T2 - 0.00000015 * T3 + 0.00000000073 * T4;
  for (const [c, e, m, mp, f, om] of [...MOON_TERMS[phase === 'full' ? 'full' : 'new'], ...MOON_SHARED]) {
    jde += c * E ** e * sin(m * M + mp * Mp + f * F + om * Om);
  }
  const A1 = 299.77 + 0.107408 * kk - 0.009173 * T2; // the only one with a T² term
  jde += PLANETARY[0][0] * sin(A1);
  for (let i = 1; i < PLANETARY.length; i += 1) jde += PLANETARY[i][0] * sin(PLANETARY[i][1] + PLANETARY[i][2] * kk);
  return jde;
}

const SYNODIC = 29.530588861;
const K0_JD = 2451550.09766; // the new moon of 6 January 2000 (k = 0), roughly

/**
 * The first new (or full) moon at or after a Julian Day (universal time), as a Julian Day in
 * universal time.
 */
export function nextMoon(jd, phase = 'new') {
  const offset = phase === 'full' ? 0.5 : 0;
  let k = Math.floor((jd - K0_JD) / SYNODIC - offset) - 1;
  for (;;) {
    const at = toUT(moonPhaseJDE(k, phase));
    if (at >= jd) return at;
    k += 1;
  }
}

/** Every new (or full) moon from one Julian Day up to (not including) another, in universal time. */
export function moonsBetween(fromJD, toJD, phase = 'new') {
  const out = [];
  for (let at = nextMoon(fromJD, phase); at < toJD; at = nextMoon(at + 1, phase)) out.push(at);
  return out;
}

// ── Equinoxes and solstices (Meeus, chapter 27) ─────────────────────────────────────────────

// Mean instants for the years 1000–3000, polynomials in Y = (year − 2000) / 1000.
const SEASON_MEAN = {
  march: [2451623.80984, 365242.37404, 0.05169, -0.00411, -0.00057],
  june: [2451716.56767, 365241.62603, 0.00325, 0.00888, -0.0003],
  september: [2451810.21715, 365242.01767, -0.11575, 0.00337, 0.00078],
  december: [2451900.05952, 365242.74049, -0.06223, -0.00823, 0.00032],
};
// Periodic terms: [A, B, C], Σ A cos(B + C·T).
const SEASON_TERMS = [
  [485, 324.96, 1934.136], [203, 337.23, 32964.467], [199, 342.08, 20.186], [182, 27.85, 445267.112],
  [156, 73.14, 45036.886], [136, 171.52, 22518.443], [77, 222.54, 65928.934], [74, 296.72, 3034.906],
  [70, 243.58, 9037.513], [58, 119.81, 33718.147], [52, 297.17, 150.678], [50, 21.02, 2281.226],
  [45, 247.54, 29929.562], [44, 325.15, 31555.956], [29, 60.93, 4443.417], [18, 155.12, 67555.328],
  [17, 288.79, 4562.452], [16, 198.04, 62894.029], [14, 199.76, 31436.921], [12, 95.39, 14577.848],
  [12, 287.11, 31931.756], [12, 320.81, 34777.259], [9, 227.73, 1222.114], [8, 15.45, 16859.074],
];

/**
 * The instant of a year's equinox or solstice ('march', 'june', 'september', 'december'), as a
 * Julian Day in universal time. For the years 1000–3000.
 */
export function seasonJD(year, which) {
  const c = SEASON_MEAN[which];
  if (!c) throw new RangeError(`“${which}” isn’t march, june, september or december.`);
  if (!(year >= 1000 && year <= 3000)) throw new RangeError('Equinoxes and solstices are worked out for the years 1000–3000.');
  const Y = (year - 2000) / 1000;
  const jde0 = c[0] + c[1] * Y + c[2] * Y ** 2 + c[3] * Y ** 3 + c[4] * Y ** 4;
  const T = (jde0 - 2451545.0) / 36525;
  const W = 35999.373 * T - 2.47;
  const dl = 1 + 0.0334 * cos(W) + 0.0007 * cos(2 * W);
  let S = 0;
  for (const [A, B, C] of SEASON_TERMS) S += A * cos(B + C * T);
  return toUT(jde0 + (0.00001 * S) / dl);
}
