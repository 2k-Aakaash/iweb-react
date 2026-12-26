import { describe, expect, it } from 'vitest';
import { addDays, fromISO, toISO } from '../calendar.js';
import {
  SEASON_KINDS,
  checkRegion,
  detectRegion,
  getRegion,
  hasSeason,
  kindName,
  listRegions,
  nextSeason,
  regionAt,
  regionForCountry,
  registerRegion,
  sameSeason,
  seasonAfter,
  seasonContext,
  seasonOn,
  seasonSamples,
  seasonsFrom,
} from '../regions.js';
import { REGIONS as CALENDAR_COUNTRIES } from '../../calendar/holidays.js';

const d = (iso) => fromISO(iso);

describe('regional calendars', () => {
  it('cover every day of the year, each in one season, leap years included', () => {
    expect(listRegions().map((r) => r.id)).toEqual(['north', 'south', 'india', 'tropical-north', 'tropical-south', 'equatorial', 'east-africa']);
    for (const region of listRegions()) {
      expect(checkRegion(region)).toEqual([]);
      for (const year of [2026, 2027, 2028]) {
        for (let day = d(`${year}-01-01`); day.y === year; day = addDays(day, 1)) {
          expect(seasonOn(region.id, day), `${region.id} ${toISO(day)}`).not.toBeNull();
        }
      }
    }
  });

  it('give each hemisphere its own seasons', () => {
    expect(seasonOn('north', d('2026-12-24'))).toMatchObject({ id: 'winter', name: 'Winter' });
    expect(toISO(seasonOn('north', d('2026-12-24')).end)).toBe('2027-02-28');
    expect(toISO(seasonOn('north', d('2028-01-10')).end)).toBe('2028-02-29');
    expect(seasonOn('south', d('2026-12-24')).id).toBe('summer');
    expect(seasonOn('north', d('2026-07-01')).id).toBe('summer');
    expect(seasonOn('south', d('2026-07-01')).id).toBe('winter');
    expect(seasonOn('india', d('2026-07-01')).id).toBe('monsoon');
    expect(seasonOn('india', d('2026-10-15')).id).toBe('post-monsoon');
    expect(seasonOn('nowhere', d('2026-07-01'))).toBeNull();
  });

  it('give the tropics a wet season and a dry one, on either side of the equator', () => {
    expect(seasonOn('tropical-north', d('2026-12-24'))).toMatchObject({ id: 'dry', name: 'Dry season' });
    expect(seasonOn('tropical-north', d('2026-07-01')).id).toBe('wet');
    expect(seasonOn('tropical-south', d('2026-12-24'))).toMatchObject({ id: 'wet', name: 'Wet season' });
    expect(toISO(seasonOn('tropical-south', d('2026-12-24')).end)).toBe('2027-04-30');
    expect(seasonOn('tropical-south', d('2026-07-01')).id).toBe('dry');
    expect(seasonOn('equatorial', d('2026-12-24')).id).toBe('northeast-monsoon');
    expect(seasonOn('equatorial', d('2026-06-15')).id).toBe('southwest-monsoon');
    expect(seasonOn('equatorial', d('2026-03-15')).name).toBe('Inter-monsoon');
    expect(seasonOn('east-africa', d('2026-04-15')).id).toBe('long-rains');
    expect(seasonOn('east-africa', d('2026-11-15')).id).toBe('short-rains');
    expect(toISO(seasonOn('east-africa', d('2028-02-10')).end)).toBe('2028-02-29');
  });

  it('tell whether two dates are in the same season (the same one, not next year’s)', () => {
    expect(sameSeason('north', d('2026-12-24'), d('2027-02-01'))).toBe(true);
    expect(sameSeason('north', d('2026-12-24'), d('2027-12-24'))).toBe(false);
    expect(sameSeason('north', d('2026-11-30'), d('2026-12-01'))).toBe(false);
  });

  it('refuse a calendar with a gap, an overlap or a taken id', () => {
    const season = (id, s, e) => ({ id, name: id, schedule: { type: 'annual', start: { month: s[0], day: s[1] }, end: { month: e[0], day: e[1] } } });
    expect(checkRegion({ id: 'gappy', name: 'Gappy', seasons: [season('a', [1, 1], [6, 30]), season('b', [7, 2], [12, 31])] })[0]).toMatch(/1\/7 is in no season/);
    expect(checkRegion({ id: 'overlap', name: 'Overlap', seasons: [season('a', [1, 1], [7, 1]), season('b', [7, 1], [12, 31])] })[0]).toMatch(/is in a and b/);
    expect(checkRegion({ id: 'twice', name: 'Twice', seasons: [season('a', [1, 1], [6, 30]), season('a', [7, 1], [12, 31])] })[0]).toMatch(/own id/);
    expect(() => registerRegion({ id: 'north', name: 'Again', seasons: [season('all', [1, 1], [12, 31])] })).toThrow(/already registered/);
    // A new one, whole: it's there for the resolver at once.
    registerRegion({ id: 'test-two-seasons', name: 'Wet and dry', seasons: [season('wet', [5, 1], [10, 31]), season('dry', [11, 1], [4, 30])] });
    expect(getRegion('test-two-seasons').name).toBe('Wet and dry');
    expect(seasonOn('test-two-seasons', d('2026-12-24')).id).toBe('dry');
  });
});

describe('the automatic region', () => {
  it('goes by the holiday country the user chose', () => {
    expect(detectRegion({ country: 'IN' })).toBe('india');
    expect(detectRegion({ country: 'AU' })).toBe('south');
    expect(detectRegion({ country: 'ZA' })).toBe('south');
    expect(detectRegion({ country: 'US' })).toBe('north');
    expect(detectRegion({ country: 'gb' })).toBe('north');
    // South Asia's monsoon countries share India's year; the tropics have theirs.
    for (const c of ['BD', 'NP', 'PK', 'BT']) expect(detectRegion({ country: c }), c).toBe('india');
    for (const c of ['LK', 'MY', 'SG']) expect(detectRegion({ country: c }), c).toBe('equatorial');
    expect(detectRegion({ country: 'ID' })).toBe('tropical-south');
    expect(detectRegion({ country: 'BR' })).toBe('tropical-south');
    expect(detectRegion({ country: 'TH' })).toBe('tropical-north');
    expect(detectRegion({ country: 'KE' })).toBe('east-africa');
    expect(detectRegion({ country: 'SA' })).toBe('north');
  });

  it('reads a Weather place by its own country, so the country and its cities agree', () => {
    const at = (country, latitude, longitude) => detectRegion({ country, latitude, longitude });
    // Where the map's outlines are wrong near a border, the country still decides.
    expect(at('PK', 35.85, 71.79)).toBe('india'); // Chitral
    expect(at('AF', 33.34, 69.92)).toBe('north'); // Khost
    expect(at('ID', 3.58, 98.67)).toBe('tropical-south'); // Medan
    expect(at('ID', 1.48, 124.85)).toBe('tropical-south'); // Manado
    expect(at('MY', 1.55, 110.35)).toBe('equatorial'); // Kuching
    expect(at('TH', 6.03, 101.97)).toBe('tropical-north'); // Su-ngai Kolok
    // A country's zones: the other region part of it has, where the map puts it.
    const CITIES = [
      ['AU', -12.46, 130.84, 'tropical-south', 'Darwin'],
      ['AU', -33.87, 151.21, 'south', 'Sydney'],
      ['BR', -25.43, -49.27, 'south', 'Curitiba'],
      ['BR', -23.55, -46.63, 'tropical-south', 'São Paulo'],
      ['BR', 2.82, -60.67, 'tropical-north', 'Boa Vista'],
      ['MX', 25.69, -100.32, 'north', 'Monterrey'],
      ['MX', 19.43, -99.13, 'tropical-north', 'Mexico City'],
      ['CN', 20.04, 110.34, 'tropical-north', 'Haikou'],
      ['CN', 23.13, 113.26, 'north', 'Guangzhou'],
      ['PE', -13.53, -71.97, 'tropical-south', 'Cusco'],
      ['PE', -12.05, -77.04, 'south', 'Lima'],
      ['TZ', -8.9, 33.45, 'tropical-south', 'Mbeya'],
      ['TZ', -6.79, 39.21, 'east-africa', 'Dar es Salaam'],
      ['CO', -4.21, -69.94, 'tropical-south', 'Leticia'],
      ['CO', 4.71, -74.07, 'tropical-north', 'Bogotá'],
      ['CD', 0.52, 25.19, 'tropical-north', 'Kisangani'],
      ['CD', -1.68, 29.23, 'east-africa', 'Goma'],
      ['CD', -4.32, 15.31, 'tropical-south', 'Kinshasa'],
      ['ZA', -22.35, 30.04, 'tropical-south', 'Musina'],
      ['ZA', -26.2, 28.05, 'south', 'Johannesburg'],
      ['MZ', -25.97, 32.58, 'south', 'Maputo'],
      ['MZ', -19.84, 34.84, 'tropical-south', 'Beira'],
      // Countries in one region keep it everywhere, whatever the map says nearby.
      ['SO', 9.56, 44.06, 'east-africa', 'Hargeisa'],
      ['EC', 0.96, -79.65, 'tropical-south', 'Esmeraldas'],
      ['GQ', 1.86, 9.77, 'tropical-north', 'Bata'],
      ['MM', 25.38, 97.4, 'tropical-north', 'Myitkyina'],
      ['BS', 25.06, -77.34, 'tropical-north', 'Nassau'],
      ['MR', 18.09, -15.98, 'tropical-north', 'Nouakchott'],
      ['CL', -18.48, -70.31, 'south', 'Arica'],
    ];
    for (const [cc, lat, lon, region, name] of CITIES) {
      expect(at(cc, lat, lon), name).toBe(region);
      // and the map, for a place saved without its country, agrees
      expect(regionAt(lat, lon), `${name} on the map`).toBe(region);
    }
  });

  it('reads a territory by where it is, even under its country’s code', () => {
    const at = (country, latitude, longitude) => detectRegion({ country, latitude, longitude });
    expect(at('FR', -20.88, 55.45)).toBe('tropical-south'); // Saint-Denis, Réunion
    expect(at('RE', -20.88, 55.45)).toBe('tropical-south');
    expect(at('FR', 16.24, -61.53)).toBe('tropical-north'); // Pointe-à-Pitre, Guadeloupe
    expect(at('US', 18.47, -66.11)).toBe('tropical-north'); // San Juan, Puerto Rico
    expect(at('PR', 18.47, -66.11)).toBe('tropical-north');
    expect(at('US', 21.31, -157.86)).toBe('north'); // Honolulu
    expect(at('NL', 12.15, -68.27)).toBe('tropical-north'); // Kralendijk, Bonaire
    // At home, the country's own.
    expect(at('FR', 48.86, 2.35)).toBe('north');
    expect(at('US', 61.22, -149.9)).toBe('north'); // Anchorage
  });

  it('gives a country and its cities the same region (every country the Calendar offers)', () => {
    const CITIES = {
      AE: [25.2, 55.27], AR: [-34.6, -58.38], AT: [48.21, 16.37], AU: [-33.87, 151.21], BD: [23.81, 90.41], BE: [50.85, 4.35],
      BR: [-23.55, -46.63], CA: [43.65, -79.38], CH: [47.38, 8.54], CN: [39.9, 116.41], DE: [52.52, 13.4], DK: [55.68, 12.57],
      EG: [30.04, 31.24], ES: [40.42, -3.7], FI: [60.17, 24.94], FR: [48.86, 2.35], GB: [51.51, -0.13], GR: [37.98, 23.73],
      HK: [22.32, 114.17], ID: [-6.21, 106.85], IE: [53.35, -6.26], IL: [31.77, 35.21], IN: [28.61, 77.21], IT: [41.9, 12.5],
      JP: [35.68, 139.69], KE: [-1.29, 36.82], KR: [37.57, 126.98], LK: [6.93, 79.86], MX: [19.43, -99.13], MY: [3.14, 101.69],
      NG: [6.52, 3.38], NL: [52.37, 4.9], NO: [59.91, 10.75], NP: [27.72, 85.32], NZ: [-36.85, 174.76], PH: [14.6, 120.98],
      PK: [24.86, 67.0], PL: [52.23, 21.01], PT: [38.72, -9.14], RU: [55.76, 37.62], SA: [24.71, 46.68], SE: [59.33, 18.07],
      SG: [1.35, 103.82], TH: [13.76, 100.5], TR: [39.93, 32.86], TW: [25.03, 121.57], US: [40.71, -74.01], VN: [21.03, 105.85],
      ZA: [-26.2, 28.05],
    };
    expect(CALENDAR_COUNTRIES.map((c) => c.code).sort()).toEqual(Object.keys(CITIES).sort());
    for (const [code, [lat, lon]] of Object.entries(CITIES)) expect(regionAt(lat, lon), code).toBe(regionForCountry(code));
    // And the other cities of the countries that used to disagree
    expect(regionAt(31.55, 74.34)).toBe('india'); // Lahore
    expect(regionAt(33.68, 73.05)).toBe('india'); // Islamabad
    expect(regionAt(34.01, 71.58)).toBe('india'); // Peshawar
    expect(regionAt(22.36, 91.78)).toBe('india'); // Chittagong
    expect(regionAt(9.66, 80.01)).toBe('equatorial'); // Jaffna
    expect(regionAt(-7.25, 112.75)).toBe('tropical-south'); // Surabaya
  });

  it('or by the Weather widget’s place', () => {
    expect(detectRegion({ latitude: -33.87, longitude: 151.21 })).toBe('south'); // Sydney
    expect(detectRegion({ latitude: -34.6, longitude: -58.38 })).toBe('south'); // Buenos Aires
    expect(detectRegion({ latitude: 13.08, longitude: 80.27 })).toBe('india'); // Chennai
    expect(detectRegion({ latitude: 28.61, longitude: 77.21 })).toBe('india'); // Delhi
    expect(detectRegion({ latitude: 26.14, longitude: 91.74 })).toBe('india'); // Guwahati
    expect(detectRegion({ latitude: 34.08, longitude: 74.8 })).toBe('india'); // Srinagar
    expect(detectRegion({ latitude: 51.51, longitude: -0.13 })).toBe('north'); // London
    expect(detectRegion({ latitude: 35.68, longitude: 139.69 })).toBe('north'); // Tokyo
    expect(detectRegion({ latitude: 1.35, longitude: 103.82 })).toBe('equatorial'); // Singapore
    expect(detectRegion({ latitude: 25.2, longitude: 55.27 })).toBe('north'); // Dubai
  });

  it('keeps South Asia’s neighbours out of its year', () => {
    expect(regionAt(34.56, 69.21)).toBe('north'); // Kabul
    expect(regionAt(29.65, 91.17)).toBe('north'); // Lhasa
    expect(regionAt(21.97, 96.08)).toBe('tropical-north'); // Mandalay
    expect(regionAt(20.15, 92.9)).toBe('tropical-north'); // Sittwe
    expect(regionAt(29.5, 60.86)).toBe('north'); // Zahedan
    expect(regionAt(11.62, 92.73)).toBe('india'); // Port Blair
    expect(regionAt(34.15, 77.58)).toBe('india'); // Leh
  });

  it('draws South Asia’s and South-east Asia’s borders closely enough for their towns', () => {
    const IN = {
      Chitral: [35.85, 71.79], Buni: [36.27, 72.26], Parachinar: [33.9, 70.1], Chaman: [30.92, 66.45],
      Tuting: [28.99, 94.9], Anini: [28.8, 95.9], Demchok: [32.7, 79.45], 'Lo Manthang': [29.18, 83.96],
      Lunana: [28.07, 90.2], 'Saint Martin’s Island': [20.63, 92.32], Tawang: [27.59, 91.86], Moreh: [24.25, 94.3],
    };
    for (const [name, [lat, lon]] of Object.entries(IN)) expect(regionAt(lat, lon), name).toBe('india');
    const OUT = {
      Khost: [33.34, 69.92, 'north'], Achin: [34.13, 70.71, 'north'], Saravan: [27.37, 62.33, 'north'],
      Jalq: [27.6, 62.71, 'north'], Pishin: [26.08, 61.75, 'north'], Yadong: [27.48, 88.9, 'north'],
      Nyalam: [28.16, 85.98, 'north'], Zhangmu: [27.99, 85.98, 'north'], Cona: [27.99, 91.96, 'north'],
      Medog: [29.33, 95.33, 'north'], Hakha: [22.64, 93.61, 'tropical-north'], Falam: [22.92, 93.68, 'tropical-north'],
      Tiddim: [23.37, 93.67, 'tropical-north'], Maungdaw: [20.82, 92.37, 'tropical-north'],
      'Coco Islands': [14.1, 93.37, 'tropical-north'],
    };
    for (const [name, [lat, lon, region]] of Object.entries(OUT)) expect(regionAt(lat, lon), name).toBe(region);
    // Indonesia keeps its year north of the equator; the Malay Peninsula and northern Borneo don't.
    const ID = {
      Manado: [1.48, 124.85], Singkawang: [0.91, 108.98], Sintang: [0.07, 111.5], Ranai: [3.94, 108.38],
      'Tanjung Pinang': [0.92, 104.46], Batam: [1.08, 104.03], Pekanbaru: [0.52, 101.44], Medan: [3.58, 98.67],
      Tarakan: [3.3, 117.6], Putussibau: [0.84, 112.93], Ternate: [0.79, 127.38],
    };
    for (const [name, [lat, lon]] of Object.entries(ID)) expect(regionAt(lat, lon), name).toBe('tropical-south');
    for (const [name, [lat, lon]] of Object.entries({ Singapore: [1.29, 103.85], Malacca: [2.2, 102.25], Penang: [5.41, 100.33], Kuching: [1.55, 110.35], 'Kota Kinabalu': [5.98, 116.07], Tawau: [4.25, 117.89] })) {
      expect(regionAt(lat, lon), name).toBe('equatorial');
    }
    for (const [name, [lat, lon]] of Object.entries({ 'Hat Yai': [7.0, 100.47], Satun: [6.62, 100.07], Betong: [5.77, 101.07], Narathiwat: [6.43, 101.82] })) {
      expect(regionAt(lat, lon), name).toBe('tropical-north');
    }
  });

  it('doesn’t take the tropics for one season everywhere', () => {
    expect(regionAt(21.49, 39.19)).toBe('north'); // Jeddah: desert, not a wet season
    expect(regionAt(21.31, -157.86)).toBe('north'); // Honolulu
    expect(regionAt(22.32, 114.17)).toBe('north'); // Hong Kong
    expect(regionAt(-12.05, -77.04)).toBe('south'); // Lima
    expect(regionAt(-12.46, 130.84)).toBe('tropical-south'); // Darwin
    expect(regionAt(0.39, 9.45)).toBe('tropical-south'); // Libreville: dry from June
    expect(regionAt(-4.04, 39.67)).toBe('east-africa'); // Mombasa
    expect(regionAt(-25.43, -49.27)).toBe('south'); // Curitiba
    expect(regionAt(95, 0)).toBeNull();
  });

  it('never guesses from the language or the time zone', () => {
    expect(detectRegion({})).toBeNull();
    expect(detectRegion()).toBeNull();
    expect(detectRegion({ timeZone: 'Asia/Kolkata', language: 'hi-IN' })).toBeNull();
    expect(detectRegion({ country: 'auto' })).toBeNull();
    expect(detectRegion({ country: 'none', latitude: NaN })).toBeNull();
  });
});

const span = (occ) => occ && `${toISO(occ.start)}..${toISO(occ.end)}`;

describe('kinds of season', () => {

  it('are six, and every region’s season is one of them, or none', () => {
    expect(SEASON_KINDS.map((k) => k.id)).toEqual(['spring', 'summer', 'autumn', 'winter', 'monsoon', 'dry']);
    expect(kindName('dry')).toBe('Dry Season');
    expect(kindName('post-monsoon')).toBeNull();
    const kinds = (id) => getRegion(id).seasons.map((s) => `${s.id}:${s.kind}`);
    expect(kinds('north')).toEqual(['winter:winter', 'spring:spring', 'summer:summer', 'autumn:autumn']);
    expect(kinds('south')).toEqual(['summer:summer', 'autumn:autumn', 'winter:winter', 'spring:spring']);
    // India: winter, summer, the monsoon, and the post-monsoon months, its autumn.
    expect(kinds('india')).toEqual(['winter:winter', 'summer:summer', 'monsoon:monsoon', 'post-monsoon:autumn']);
    // The tropics: a wet season is a monsoon; the dry season is the dry season.
    expect(kinds('tropical-north')).toEqual(['wet:monsoon', 'dry:dry']);
    expect(kinds('tropical-south')).toEqual(['dry:dry', 'wet:monsoon']);
    expect(kinds('east-africa')).toEqual(['hot-dry:dry', 'long-rains:monsoon', 'cool-dry:dry', 'short-rains:monsoon']);
    // Between the equatorial monsoons, neither.
    expect(kinds('equatorial')).toEqual(['northeast-monsoon:monsoon', 'first-inter-monsoon:null', 'southwest-monsoon:monsoon', 'second-inter-monsoon:null']);
    expect(seasonOn('india', d('2026-10-15'))).toMatchObject({ id: 'post-monsoon', name: 'Post-monsoon', kind: 'autumn' });
  });

  it('a seasonal experience follows a kind (every winter, whatever a region calls it) or one season by its id', () => {
    const india = seasonContext('india');
    expect(span(india.season('autumn', d('2026-11-15')))).toBe('2026-10-01..2026-11-30');
    expect(span(india.season('post-monsoon', d('2026-11-15')))).toBe('2026-10-01..2026-11-30');
    expect(india.season('autumn', d('2026-09-15'))).toBeNull();
    // Not every tropical country has the same wet months.
    expect(span(seasonContext('tropical-north').season('monsoon', d('2026-07-01')))).toBe('2026-05-01..2026-10-31');
    expect(span(seasonContext('tropical-south').season('monsoon', d('2027-01-15')))).toBe('2026-11-01..2027-04-30');
    expect(span(seasonContext('east-africa').season('monsoon', d('2026-04-15')))).toBe('2026-03-01..2026-05-31');
    expect(span(seasonContext('equatorial').season('monsoon', d('2026-06-15')))).toBe('2026-05-01..2026-09-30');
    expect(seasonContext('equatorial').season('monsoon', d('2026-04-01'))).toBeNull(); // the inter-monsoon
    expect(seasonContext('nowhere').season('winter', d('2026-12-25'))).toBeNull();
    expect(hasSeason('tropical-north', 'winter')).toBe(false);
    expect(hasSeason('india', 'autumn')).toBe(true);
    expect(hasSeason('india', 'spring')).toBe(false);
  });

  it('two seasons of the same kind in a row are one occurrence of it', () => {
    registerRegion({
      id: 'test-long-winter',
      name: 'Long winter',
      seasons: seasonsFrom([
        { id: 'early-winter', name: 'Early winter', kind: 'winter', start: '11-01' },
        { id: 'deep-winter', name: 'Deep winter', kind: 'winter', start: '01-01' },
        { id: 'spring', name: 'Spring', start: '03-01' },
        { id: 'summer', name: 'Summer', start: '06-01' },
        { id: 'autumn', name: 'Autumn', start: '09-01' },
      ]),
    });
    const ctx = seasonContext('test-long-winter');
    expect(span(ctx.season('winter', d('2026-11-15')))).toBe('2026-11-01..2027-02-28');
    expect(span(ctx.season('winter', d('2027-02-01')))).toBe('2026-11-01..2027-02-28');
    expect(span(ctx.season('deep-winter', d('2027-02-01')))).toBe('2027-01-01..2027-02-28'); // by id, just that one
    expect(span(ctx.nextSeason('winter', d('2027-03-01')))).toBe('2027-11-01..2028-02-29');
    // East Africa's two dry seasons and two rainy ones are apart: four occurrences a year.
    expect(span(seasonContext('east-africa').season('dry', d('2026-07-01')))).toBe('2026-06-01..2026-09-30');
  });

  it('say what comes next: the next season, and the next time a kind comes', () => {
    expect(seasonAfter('north', d('2026-12-25'))).toMatchObject({ id: 'spring', start: { y: 2027, m: 3, d: 1 } });
    expect(seasonAfter('south', d('2026-12-25'))).toMatchObject({ id: 'autumn', start: { y: 2027, m: 3, d: 1 } });
    expect(seasonAfter('india', d('2026-10-15'))).toMatchObject({ id: 'winter', start: { y: 2026, m: 12, d: 1 } });
    expect(seasonAfter('tropical-north', d('2026-12-25'))).toMatchObject({ id: 'wet', kind: 'monsoon', start: { y: 2027, m: 5, d: 1 } });
    expect(seasonAfter('nowhere', d('2026-12-25'))).toBeNull();
    expect(span(nextSeason('north', 'winter', d('2026-07-01')))).toBe('2026-12-01..2027-02-28');
    expect(span(nextSeason('north', 'winter', d('2026-12-25')))).toBe('2027-12-01..2028-02-29');
    expect(span(nextSeason('south', 'winter', d('2026-12-25')))).toBe('2027-06-01..2027-08-31');
    expect(nextSeason('tropical-south', 'winter', d('2026-12-25'))).toBeNull();
  });

  it('give an experience’s checks a winter that has a 29 February', () => {
    expect(seasonSamples('north', 'winter').map((o) => span(o))).toEqual(['2023-12-01..2024-02-29', '2024-12-01..2025-02-28', '2025-12-01..2026-02-28']);
    expect(seasonSamples('tropical-north', 'winter')).toEqual([]);
  });
});

describe('more calendars: a country’s, a state’s, the user’s own', () => {
  const YEAR = [
    { id: 'winter', name: 'Winter', start: '11-15' },
    { id: 'spring', name: 'Spring', start: '03-15' },
    { id: 'summer', name: 'Summer', start: '06-15' },
    { id: 'autumn', name: 'Autumn', start: '09-15' },
  ];

  it('seasonsFrom: a year from the day each season starts, always whole', () => {
    const seasons = seasonsFrom(YEAR);
    expect(seasons[0]).toEqual({ id: 'winter', name: 'Winter', schedule: { type: 'annual', start: { month: 11, day: 15 }, end: { month: 3, day: 14 } } });
    expect(seasons[3].schedule.end).toEqual({ month: 11, day: 14 });
    expect(checkRegion({ id: 'test-check', name: 'Check', seasons })).toEqual([]);
    // Named after a kind, a season is that kind; any other has none, unless it says.
    registerRegion({ id: 'test-kinds', name: 'Kinds', seasons: seasonsFrom([...YEAR.slice(0, 3), { id: 'fall', name: 'Fall', start: '09-15' }]) });
    expect(getRegion('test-kinds').seasons.map((s) => s.kind)).toEqual(['winter', 'spring', 'summer', null]);
    // Ending the day before 1 March: 29 February in a leap year, 28 otherwise.
    registerRegion({ id: 'test-feb', name: 'Feb', seasons: seasonsFrom([{ id: 'winter', name: 'Winter', start: '12-01' }, { id: 'rest', name: 'Rest', kind: null, start: '03-01' }]) });
    expect(toISO(seasonOn('test-feb', d('2027-01-10')).end)).toBe('2027-02-28');
    expect(toISO(seasonOn('test-feb', d('2028-01-10')).end)).toBe('2028-02-29');
  });

  it('a state’s calendar is used for its places, its country’s elsewhere', () => {
    // Tamil Nadu's rains come with the north-east monsoon, from October.
    registerRegion({
      id: 'test-tamil-nadu',
      name: 'Tamil Nadu',
      subdivisions: ['IN-TN'],
      seasons: seasonsFrom([
        { id: 'winter', name: 'Winter', start: '01-01' },
        { id: 'summer', name: 'Summer', start: '03-01' },
        { id: 'southwest-monsoon', name: 'South-west monsoon', kind: 'monsoon', start: '06-01' },
        { id: 'northeast-monsoon', name: 'North-east monsoon', kind: 'monsoon', start: '10-01' },
      ]),
    });
    expect(detectRegion({ country: 'IN', subdivision: 'IN-TN', latitude: 13.08, longitude: 80.27 })).toBe('test-tamil-nadu');
    expect(detectRegion({ country: 'in', subdivision: 'in-tn' })).toBe('test-tamil-nadu');
    expect(detectRegion({ country: 'IN', subdivision: 'IN-KL' })).toBe('india');
    expect(detectRegion({ country: 'IN' })).toBe('india');
    expect(detectRegion({ subdivision: 'IN-TN' })).toBe('test-tamil-nadu');
    expect(detectRegion({ country: 'LK', subdivision: 'IN-TN' })).toBe('equatorial'); // not that country's
    // Its two monsoons run together: one monsoon, June to December.
    expect(span(seasonContext('test-tamil-nadu').season('monsoon', d('2026-11-15')))).toBe('2026-06-01..2026-12-31');
  });

  it('a country’s calendar is used there before the built-in table, and can be changed or moved', () => {
    expect(regionForCountry('XK')).toBe('north');
    registerRegion({ id: 'test-country', name: 'Test country', countries: ['XK'], seasons: seasonsFrom(YEAR) });
    expect(regionForCountry('XK')).toBe('test-country');
    expect(detectRegion({ country: 'XK', latitude: 42.66, longitude: 21.17 })).toBe('test-country');
    expect(() => registerRegion({ id: 'test-other', name: 'Other', countries: ['XK'], seasons: seasonsFrom(YEAR) })).toThrow(/XK already has a region/);
    // Changed in place (a user's own calendar, edited), then for no country at all.
    registerRegion({ id: 'test-country', name: 'Test country', countries: ['XK'], seasons: seasonsFrom([{ ...YEAR[0], start: '12-01' }, ...YEAR.slice(1)]) }, { replace: true });
    expect(toISO(seasonOn('test-country', d('2026-12-10')).start)).toBe('2026-12-01');
    registerRegion({ id: 'test-country', name: 'Test country', seasons: seasonsFrom(YEAR) }, { replace: true });
    expect(regionForCountry('XK')).toBe('north');
  });

  it('refuse what isn’t a calendar iWeb can follow', () => {
    const seasons = seasonsFrom(YEAR);
    expect(checkRegion({ id: 'test-bad-1', name: 'Bad', countries: ['India'], seasons })[0]).toMatch(/country codes/);
    expect(checkRegion({ id: 'test-bad-2', name: 'Bad', subdivisions: ['TN'], seasons })[0]).toMatch(/subdivision codes/);
    expect(checkRegion({ id: 'test-bad-3', name: 'Bad', seasons: seasonsFrom([{ id: 'wet', name: 'Wet', kind: 'rainy', start: '05-01' }, { id: 'dry', name: 'Dry', kind: 'dry', start: '11-01' }]) })[0]).toMatch(/kind must be one of/);
    expect(checkRegion({ id: 'test-bad-4', name: 'Bad', seasons: seasonsFrom([{ id: 'winter', name: 'Winter', kind: 'summer', start: '05-01' }, { id: 'dry', name: 'Dry', start: '11-01' }]) })[0]).toMatch(/named after a kind/);
    expect(checkRegion({ id: 'test-bad-5', name: 'Bad', seasons: seasonsFrom([{ id: 'a', name: 'A', start: '5-1' }, { id: 'b', name: 'B', start: '11-01' }]) })[0]).toMatch(/season “a”: schedule.start/);
    expect(checkRegion({ id: 'test-bad-6', name: 'Bad', seasons: [{ id: 'a', name: 'A', schedule: { type: 'range', start: '2026-01-01', end: '2026-12-31' } }] })[0]).toMatch(/annual schedule/);
  });
});
