// Which experiences are on, and what they come to together. Pure: given the registry, a date,
// the user's choices and their region, it always gives the same answer, so it's tested
// without a browser, a clock or a homepage.
//
// Modes:
//   auto     the calendar decides (and anything the user has switched on, like snow all winter)
//   manual   only the experience the user chose; the calendar never overrides it
//   off      nothing
// A preview (Settings → Preview) shows one experience for the session, whatever the mode.
//
// Composition: at most one base (the environment: a season, or snow the user asked for) and
// one occasion (a holiday) are shown, each the highest priority of its kind. The occasion adds
// to the base: its effects join the base's (or replace them, with effectsMode 'replace'), its
// visual settings override the base's, and its transitions and soundscape win. Any other
// experiences that are on today are reported as overlapping but not shown, so two holidays
// never fight over the homepage.

import { levelOn, occurrenceOn, nextOccurrence, dayNumber } from './calendar.js';
import { seasonContext } from './regions.js';

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** `over` merged into `base`, recursively for plain objects (arrays and values replace). */
export function deepMerge(base, over) {
  if (!isObject(over)) return over === undefined ? base : over;
  const out = isObject(base) ? { ...base } : {};
  for (const [k, v] of Object.entries(over)) out[k] = isObject(v) && isObject(out[k]) ? deepMerge(out[k], v) : v;
  return out;
}

const unique = (list) => [...new Set(list)];
const regionMatches = (regions, region) => regions.includes('all') || regions.includes(region);
const startDay = (e) => (e.occurrence ? dayNumber(e.occurrence.start) : -Infinity);

// Higher priority first; then the occurrence that began most recently (the more specific one:
// a one-day occasion inside a longer one); then by id, so the answer never depends on order.
const byPriority = (a, b) => b.config.priority - a.config.priority || startDay(b) - startDay(a) || a.id.localeCompare(b.id);

/** The user's own settings for experience `id`, from prefs.experiences. */
const own = (prefs, id) => (isObject(prefs.experiences?.[id]) ? prefs.experiences[id] : {});

/** Whether the user has the experience on (its own default unless they've changed it). */
export const isEnabled = (config, prefs) => own(prefs, config.id).enabled ?? config.enabled;

/**
 * Experiences the calendar (or the user's switch) turns on today, before composition.
 * Each: { id, config, role, source: 'calendar' | 'user', occurrence, level }.
 */
export function candidates({ registry, date, prefs, region }) {
  const ctx = seasonContext(region);
  const out = [];
  for (const config of registry.list()) {
    if (!isEnabled(config, prefs) || !regionMatches(config.regions, region)) continue;
    if (config.schedule.type === 'manual') {
      if (own(prefs, config.id).on === true) out.push({ id: config.id, config, role: config.role, source: 'user', occurrence: null, level: 1 });
      continue;
    }
    const occurrence = occurrenceOn(config.schedule, date, ctx);
    if (!occurrence) continue;
    if (prefs.snoozed?.[config.id] === occurrence.key) continue; // turned off for this occurrence
    out.push({ id: config.id, config, role: config.role, source: 'calendar', occurrence, level: levelOn(config.phases, occurrence, date) });
  }
  return out;
}

/**
 * Resolves what's shown. `prefs`: { mode, manual, experiences, snoozed }. `preview`: an
 * experience id shown for this session, or null.
 * Returns { mode, base, occasion, shown, overlapping, composed }.
 */
export function resolveExperiences({ registry, date, prefs, region, preview = null }) {
  const ctx = seasonContext(region);
  const pinned = (config, source) => ({
    id: config.id,
    config,
    role: config.role,
    source,
    occurrence: occurrenceOn(config.schedule, date, ctx),
    level: 1, // chosen by hand: the experience at its fullest
  });
  let mode = prefs.mode;
  let active = [];
  if (preview && registry.get(preview)) {
    mode = 'preview';
    active = [pinned(registry.get(preview), 'preview')];
  } else if (prefs.mode === 'manual') {
    const config = registry.get(prefs.manual);
    if (config) active = [pinned(config, 'manual')];
  } else if (prefs.mode === 'auto') {
    active = candidates({ registry, date, prefs, region });
  }
  const bases = active.filter((e) => e.role === 'base').sort(byPriority);
  const occasions = active.filter((e) => e.role === 'occasion').sort(byPriority);
  const base = bases[0] || null;
  const occasion = occasions[0] || null;
  const shown = [base, occasion].filter(Boolean);
  return {
    mode,
    base,
    occasion,
    shown,
    overlapping: [...bases.slice(1), ...occasions.slice(1)].map((e) => e.id),
    composed: compose(base, occasion),
  };
}

/** What the shown experiences come to together. */
export function compose(base, occasion) {
  const layers = [base, occasion].filter(Boolean); // lowest priority first: later ones override
  if (!layers.length) return { effects: [], interactions: [], visual: {}, soundscape: null, transitions: null, level: 0, from: [] };
  const top = occasion || base;
  const replace = occasion?.config.effectsMode === 'replace';
  const pick = (key) => unique(replace ? occasion.config[key] : layers.flatMap((l) => l.config[key]));
  return {
    effects: pick('effects'),
    interactions: pick('interactions'),
    visual: layers.reduce((acc, l) => deepMerge(acc, l.config.visual), {}),
    soundscape: top.config.soundscape ?? base?.config.soundscape ?? null,
    transitions: top.config.transitions,
    // The effects run at the fullest of the experiences asking for them.
    level: Math.max(...layers.map((l) => l.level)),
    from: layers.map((l) => l.id),
  };
}

/**
 * The next experience the calendar will bring (for "Next: Christmas, from 15 December"):
 * { id, name, start } or null. Only enabled ones with a calendar schedule count.
 */
export function nextExperience({ registry, date, prefs, region }) {
  const ctx = seasonContext(region);
  let best = null;
  for (const config of registry.list()) {
    if (config.schedule.type === 'manual' || !isEnabled(config, prefs) || !regionMatches(config.regions, region)) continue;
    const occ = nextOccurrence(config.schedule, date, ctx);
    if (occ && (!best || dayNumber(occ.start) < dayNumber(best.start) || (dayNumber(occ.start) === dayNumber(best.start) && config.priority > best.priority))) {
      best = { id: config.id, name: config.name, start: occ.start, priority: config.priority };
    }
  }
  return best && { id: best.id, name: best.name, start: best.start };
}
