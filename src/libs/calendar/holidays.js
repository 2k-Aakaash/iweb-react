// Holidays for the calendar (Settings → General → Calendar):
//
//   Your country's    Google's public holiday calendar for it (public holidays, and festivals
//                     and observances unless turned off). On the website, where Google's
//                     calendars can't be read, Nager.Date's public holidays instead.
//   Religious ones    Google's Islamic, Jewish, Christian and Hindu holiday calendars.
//
// Each source is fetched at most once a week and kept in localStorage, so the calendar shows
// holidays at once and offline. Holidays are keyed by local day, 'YYYY-MM-DD'.
import { useEffect, useMemo, useState } from 'react';
import { usePref } from '../prefs/storedPref.js';
import { holidayRegionPref, observancesPref, religionsPref } from './calendarPrefs.js';

const CACHE_PREFIX = 'iweb:holidays2:'; // 2: drops lists cached empty before India's bundled holidays
const CACHE_MS = 7 * 24 * 60 * 60 * 1000;
const RETRY_MS = 6 * 60 * 60 * 1000; // after a failed fetch

// Countries, and the name of their Google holiday calendar (older calendars are named, newer
// ones use the country code). Countries Google doesn't list fall back to Nager.Date.
export const REGIONS = [
  ['AE', 'United Arab Emirates', 'ae'], ['AR', 'Argentina', 'ar'], ['AT', 'Austria', 'austrian'],
  ['AU', 'Australia', 'australian'], ['BD', 'Bangladesh', 'bd'], ['BE', 'Belgium', 'be'],
  ['BR', 'Brazil', 'brazilian'], ['CA', 'Canada', 'canadian'], ['CH', 'Switzerland', 'ch'],
  ['CN', 'China', 'china'], ['DE', 'Germany', 'german'], ['DK', 'Denmark', 'danish'],
  ['EG', 'Egypt', 'eg'], ['ES', 'Spain', 'spain'], ['FI', 'Finland', 'finnish'],
  ['FR', 'France', 'french'], ['GB', 'United Kingdom', 'uk'], ['GR', 'Greece', 'greek'],
  ['HK', 'Hong Kong', 'hong_kong'], ['ID', 'Indonesia', 'indonesian'], ['IE', 'Ireland', 'irish'],
  ['IL', 'Israel', 'il'], ['IN', 'India', 'indian'], ['IT', 'Italy', 'italian'],
  ['JP', 'Japan', 'japanese'], ['KE', 'Kenya', 'ke'], ['KR', 'South Korea', 'south_korea'],
  ['LK', 'Sri Lanka', 'lk'], ['MX', 'Mexico', 'mexican'], ['MY', 'Malaysia', 'malaysia'],
  ['NG', 'Nigeria', 'ng'], ['NL', 'Netherlands', 'dutch'], ['NO', 'Norway', 'norwegian'],
  ['NP', 'Nepal', 'np'], ['NZ', 'New Zealand', 'new_zealand'], ['PH', 'Philippines', 'philippines'],
  ['PK', 'Pakistan', 'pk'], ['PL', 'Poland', 'polish'], ['PT', 'Portugal', 'portuguese'],
  ['RU', 'Russia', 'russian'], ['SA', 'Saudi Arabia', 'sa'], ['SE', 'Sweden', 'swedish'],
  ['SG', 'Singapore', 'singapore'], ['TH', 'Thailand', 'th'], ['TR', 'Türkiye', 'turkish'],
  ['TW', 'Taiwan', 'taiwan'], ['US', 'United States', 'usa'], ['VN', 'Vietnam', 'vietnamese'],
  ['ZA', 'South Africa', 'za'],
].map(([code, name, feed]) => ({ code, name, feed }));

const RELIGION_FEEDS = { islamic: 'islamic', jewish: 'jewish', christian: 'christian', hindu: 'hinduism' };

// Holidays bundled with iWeb, for countries no open source covers: loaded only when needed.
const BUNDLED = {
  IN: () => import('./india-holidays.json').then((m) => Object.entries(m.default)
    .flatMap(([key, days]) => days.map(([name, pub]) => ({ key, name, kind: pub ? 'public' : 'observance' })))),
};

// Time zones that name a country better than the browser's language does (English (US) Chrome
// in India still means India).
const ZONE_REGIONS = {
  'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Karachi': 'PK', 'Asia/Dhaka': 'BD', 'Asia/Colombo': 'LK',
  'Asia/Kathmandu': 'NP', 'Asia/Singapore': 'SG', 'Asia/Dubai': 'AE', 'Asia/Riyadh': 'SA', 'Asia/Tokyo': 'JP',
  'Asia/Seoul': 'KR', 'Asia/Shanghai': 'CN', 'Asia/Hong_Kong': 'HK', 'Asia/Manila': 'PH', 'Asia/Jakarta': 'ID',
  'Asia/Kuala_Lumpur': 'MY', 'Asia/Bangkok': 'TH', 'Europe/London': 'GB', 'Europe/Dublin': 'IE', 'Europe/Paris': 'FR',
  'Europe/Berlin': 'DE', 'Europe/Madrid': 'ES', 'Europe/Rome': 'IT', 'Europe/Amsterdam': 'NL', 'Africa/Lagos': 'NG',
  'Africa/Nairobi': 'KE', 'Africa/Johannesburg': 'ZA', 'Australia/Sydney': 'AU', 'Pacific/Auckland': 'NZ',
};

/** The browser's region: from its time zone when that names one, else its language ('IN' for en-IN); or null. */
export function browserRegion() {
  try {
    const zone = ZONE_REGIONS[Intl.DateTimeFormat().resolvedOptions().timeZone];
    if (zone) return zone;
  } catch {
    // No time zone: the language decides.
  }
  try {
    const region = new Intl.Locale(navigator.language).maximize().region;
    return region && /^[A-Z]{2}$/.test(region) ? region : null;
  } catch {
    return null;
  }
}

/** The region the setting means: a code, or null for none. */
export const resolveRegion = (setting) => (setting === 'none' ? null : setting === 'auto' ? browserRegion() : setting);

const googleUrl = (feed) => `https://calendar.google.com/calendar/ical/en.${feed}%23holiday%40group.v.calendar.google.com/public/basic.ics`;

/**
 * Holidays in an iCalendar file: [{ key, name, kind }] where kind is 'public' or
 * 'observance' (Google marks observances in the description).
 */
export function parseIcs(text) {
  const unfolded = String(text).replace(/\r?\n[ \t]/g, '');
  const out = [];
  for (const block of unfolded.split('BEGIN:VEVENT').slice(1)) {
    const start = /\nDTSTART(?:;[^:\n]*)?:(\d{4})(\d{2})(\d{2})/.exec(block);
    const summary = /\nSUMMARY(?:;[^:\n]*)?:(.*)/.exec(block);
    if (!start || !summary) continue;
    const description = /\nDESCRIPTION(?:;[^:\n]*)?:(.*)/.exec(block)?.[1] || '';
    const name = summary[1].replace(/\\([,;\\])/g, '$1').replace(/\\n/gi, ' ').trim();
    if (!name) continue;
    out.push({ key: `${start[1]}-${start[2]}-${start[3]}`, name, kind: /^observance/i.test(description) ? 'observance' : 'public' });
  }
  return out;
}

/** Nager.Date's public holidays for a year: [{ key, name, kind }]. */
const fromNager = (list) => (Array.isArray(list) ? list : [])
  .filter((h) => h?.date && h.name && (h.global !== false || !h.counties))
  .map((h) => ({ key: h.date, name: h.localName && h.localName !== h.name ? `${h.name} (${h.localName})` : h.name, kind: 'public' }));

function readCache(id) {
  try {
    return JSON.parse(localStorage.getItem(CACHE_PREFIX + id) || 'null');
  } catch {
    return null;
  }
}

function writeCache(id, value) {
  try {
    localStorage.setItem(CACHE_PREFIX + id, JSON.stringify(value));
  } catch {
    // Storage full or blocked: fetched again next time.
  }
}

async function getText(url, signal) {
  const res = await fetch(url, { signal, cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

/**
 * The holidays of one source: { id, label, kind: 'country' | 'religion', list }.
 * From the cache when it's fresh; otherwise fetched (and kept), falling back to the cache.
 */
async function loadSource(source, signal) {
  const cached = readCache(source.id);
  const fresh = cached && Date.now() - cached.fetchedAt < (cached.failed ? RETRY_MS : CACHE_MS);
  if (fresh) return cached.list;
  try {
    let list;
    try {
      list = parseIcs(await getText(googleUrl(source.feed), signal));
      if (!list.length) throw new Error('Empty calendar');
    } catch (err) {
      if (err?.name === 'AbortError' || !source.code) throw err;
      // Google's calendar can't be read here (the website): Nager.Date, this year and next.
      const year = new Date().getFullYear();
      const years = await Promise.all([year - 1, year, year + 1].map((y) => getText(`https://date.nager.at/api/v3/PublicHolidays/${y}/${source.code}`, signal).then(JSON.parse).catch(() => [])));
      list = years.flatMap(fromNager);
      // Nager.Date has no data for some countries (India): the list bundled with iWeb.
      if (!list.length && BUNDLED[source.code]) list = await BUNDLED[source.code]();
      if (!list.length) throw err;
    }
    writeCache(source.id, { fetchedAt: Date.now(), list });
    return list;
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    writeCache(source.id, { fetchedAt: Date.now(), failed: true, list: cached?.list || [] });
    return cached?.list || [];
  }
}

/** The sources the settings ask for. */
export function sourcesFor({ region, religions }) {
  const out = [];
  if (region) {
    const known = REGIONS.find((r) => r.code === region);
    out.push({ id: `country:${region}`, code: region, feed: known?.feed || region.toLowerCase(), label: known?.name || region, type: 'country' });
  }
  for (const r of religions) {
    if (RELIGION_FEEDS[r]) out.push({ id: `religion:${r}`, code: null, feed: RELIGION_FEEDS[r], label: r[0].toUpperCase() + r.slice(1), type: 'religion' });
  }
  return out;
}

/**
 * Merges sources into a map: key → [{ name, kind, source }], without repeating a holiday
 * two sources share (same day and name).
 */
export function mergeHolidays(loaded, { observances = true } = {}) {
  const map = new Map();
  for (const { source, list } of loaded) {
    for (const h of list) {
      if (!observances && h.kind === 'observance' && source.type === 'country') continue;
      const day = map.get(h.key) || [];
      if (day.some((x) => x.name.toLowerCase() === h.name.toLowerCase())) continue;
      // A religion's holidays aren't days off unless the country's calendar says so.
      day.push({ name: h.name, kind: source.type === 'religion' ? 'observance' : h.kind, source: source.label });
      map.set(h.key, day);
    }
  }
  for (const day of map.values()) day.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'public' ? -1 : 1));
  return map;
}

/** The holidays the settings ask for, as a Map key → [{ name, kind, source }]. */
export function useHolidays() {
  const regionSetting = usePref(holidayRegionPref);
  const observances = usePref(observancesPref);
  const religions = usePref(religionsPref);
  const region = resolveRegion(regionSetting);
  const sources = useMemo(() => sourcesFor({ region, religions }), [region, religions]);
  const [loaded, setLoaded] = useState(() => sources.map((source) => ({ source, list: readCache(source.id)?.list || [] })));

  useEffect(() => {
    const ctl = new AbortController();
    // Cached lists at once, then fresh ones.
    setLoaded(sources.map((source) => ({ source, list: readCache(source.id)?.list || [] }))); // eslint-disable-line react-hooks/set-state-in-effect
    Promise.all(sources.map((source) => loadSource(source, ctl.signal).then((list) => ({ source, list }))))
      .then((all) => { if (!ctl.signal.aborted) setLoaded(all); })
      .catch(() => {});
    return () => ctl.abort();
  }, [sources]);

  return useMemo(() => mergeHolidays(loaded, { observances }), [loaded, observances]);
}
