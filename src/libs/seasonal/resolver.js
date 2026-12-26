// Which experiences are on, and what they come to together. Pure: given the registry, a date,
// the user's choices and their region, it always gives the same answer, so it's tested
// without a browser, a clock or a homepage.
//
// Modes:
//   auto     the calendar decides (and anything the user has switched on, like snow all winter)
//   manual   the experience the user chose stands in for the calendar's choice of its kind:
//            a season (or snow) in place of today's season, with today's holidays still coming
//            over it; a holiday, whatever the date, over the season it comes in where the user
//            is (Christmas over Winter in the north, over nothing in the south's summer)
//   off      nothing
// A preview (Settings → Preview) is a manual choice for the session, whatever the mode. Neither
// changes anything the calendar goes by: back in Automatic, everything is as it was.
//
// Composition: at most one base (the environment: a season, or snow the user asked for) and
// one occasion (a holiday) are shown. Of each kind, what the user chose (by hand, or by
// switching it on) comes first, then the highest priority. The occasion adds to the base: its
// effects join the base's (or replace them, with effectsMode 'replace'), its visual settings
// override the base's, and its transitions and soundscape win. A holiday never brings a season
// of its own: Christmas in the Southern Hemisphere's summer is Christmas without snow. Any other
// experiences that are on today are reported as overlapping but not shown, so two holidays
// never fight over the homepage.

import { levelOn, occurrenceOn, nextOccurrence, dayNumber, sameDate } from './calendar.js';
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
// What the user chose (by hand, a preview, or a switch they turned on) before what the calendar
// brings: snow they switched on stays theirs through the calendar's winter.
const chosen = (e) => (e.source === 'calendar' ? 1 : 0);
const byChoice = (a, b) => chosen(a) - chosen(b) || byPriority(a, b);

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

const byRole = (list) => ({
  bases: list.filter((e) => e.role === 'base').sort(byChoice),
  occasions: list.filter((e) => e.role === 'occasion').sort(byChoice),
});

/**
 * An experience chosen by hand (`source` 'manual' or 'preview'), with what comes with it, each
 * kind in the order it's shown: { bases, occasions }.
 *   a base       stands in for today's season; today's occasions, from the calendar, come over it
 *   an occasion  comes over the base it has on its own day where the user is: today's while it's
 *                on, else that of its next main day (or first day), chosen as Automatic would
 *                choose then. One brought from another day is part of the choice (its source,
 *                and no occurrence of its own).
 * The calendar's own rules still apply to what comes with it: an experience the user has turned
 * off, or turned off for this time, doesn't come.
 */
function pinnedWith(config, source, { registry, date, prefs, region, ctx }) {
  // Chosen by hand: the experience at its fullest.
  const pin = { id: config.id, config, role: config.role, source, occurrence: occurrenceOn(config.schedule, date, ctx), level: 1 };
  if (config.role === 'base') return { bases: [pin], occasions: byRole(candidates({ registry, date, prefs, region })).occasions };
  const occ = pin.occurrence || nextOccurrence(config.schedule, date, ctx);
  const day = pin.occurrence || !occ ? date : occ.main || occ.start;
  const { bases } = byRole(candidates({ registry, date: day, prefs, region }));
  const brought = sameDate(day, date) ? bases : bases.map((b) => (b.source === 'calendar' ? { ...b, source, occurrence: null } : b));
  return { bases: brought, occasions: [pin] };
}

/**
 * Resolves what's shown. `prefs`: { mode, manual, experiences, snoozed }. `preview`: an
 * experience id shown for this session, or null.
 * Returns { mode, base, occasion, shown, overlapping, composed }.
 */
export function resolveExperiences({ registry, date, prefs, region, preview = null }) {
  const ctx = seasonContext(region);
  const at = { registry, date, prefs, region, ctx };
  let mode = prefs.mode;
  let picked = { bases: [], occasions: [] };
  if (preview && registry.get(preview)) {
    mode = 'preview';
    picked = pinnedWith(registry.get(preview), 'preview', at);
  } else if (prefs.mode === 'manual') {
    const config = registry.get(prefs.manual);
    if (config) picked = pinnedWith(config, 'manual', at);
  } else if (prefs.mode === 'auto') {
    picked = byRole(candidates({ registry, date, prefs, region }));
  }
  const { bases, occasions } = picked;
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
